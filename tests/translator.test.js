const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const dictionaryData = JSON.parse(fs.readFileSync(path.join(ROOT, 'dictionary.json'), 'utf8'));

function loadTranslatorClass() {
  const source = fs.readFileSync(path.join(ROOT, 'content.js'), 'utf8')
    .replace(/new SubtitleTranslator\(\);\s*$/, '');

  const sandbox = {
    console: { log: () => {}, error: () => {} },
    Node: { TEXT_NODE: 3, ELEMENT_NODE: 1 },
    NodeFilter: { SHOW_TEXT: 4 },
    chrome: {
      storage: {
        local: { get: async () => ({}) },
        onChanged: { addListener: () => {} }
      },
      runtime: { getURL: (p) => p }
    },
    window: {
      location: { href: 'https://www.netflix.com/watch/1', host: 'www.netflix.com' },
      addEventListener: () => {},
      innerHeight: 1080
    },
    document: {
      addEventListener: () => {},
      getElementById: () => null,
      createTreeWalker: () => ({ nextNode: () => null })
    },
    setInterval: () => 1,
    clearInterval: () => {},
    setTimeout: () => 1,
    requestAnimationFrame: (cb) => cb(),
    cancelAnimationFrame: () => {},
    findElementRecursive: () => null,
    BaseAdapter: class { constructor() { this.name = 'Base'; } isMatch() { return false; } },
    NetflixAdapter: class { constructor() { this.name = 'Netflix'; } isMatch() { return false; } },
    YouTubeAdapter: class { constructor() { this.name = 'YouTube'; } isMatch() { return false; } },
    DisneyAdapter: class { constructor() { this.name = 'Disney+'; } isMatch() { return false; } },
    PrimeAdapter: class { constructor() { this.name = 'Prime Video'; } isMatch() { return false; } },
    AppleAdapter: class { constructor() { this.name = 'Apple TV+'; } isMatch() { return false; } },
  };

  vm.createContext(sandbox);
  vm.runInContext(source + '\nthis.__SubtitleTranslator = SubtitleTranslator;', sandbox);
  return sandbox.__SubtitleTranslator;
}

test('dictionary.json has valid schema and no lowercase collisions', () => {
  const validLevels = new Set(['A1', 'A2', 'B1', 'B2', 'C1', 'C2']);
  const seen = new Set();
  const keys = Object.keys(dictionaryData);
  assert.ok(keys.length >= 3000, `Expected >= 3000 entries, got ${keys.length}`);

  for (const key of keys) {
    const entry = dictionaryData[key];
    assert.equal(typeof entry.translation, 'string', `Missing translation for "${key}"`);
    assert.ok(entry.translation.trim().length > 0, `Empty translation for "${key}"`);
    assert.ok(validLevels.has(entry.level), `Invalid level "${entry.level}" for "${key}"`);

    const normalized = key.toLowerCase().replace(/[\u2018\u2019]/g, "'");
    assert.ok(!seen.has(normalized), `Lowercase collision for "${key}"`);
    seen.add(normalized);
  }
});

test('processDictionary normalizes uppercase keys and apostrophes', () => {
  const SubtitleTranslator = loadTranslatorClass();
  const instance = Object.create(SubtitleTranslator.prototype);
  instance.processDictionary(dictionaryData);

  assert.equal(instance.isDictionaryLoaded, true);
  assert.ok(instance.lookupWord('i can handle it'));
  assert.ok(instance.lookupWord("i don't know"));
});

test('lookupWord supports morphological fallbacks (-s, -es, -ies, -ed, -ing, -ly)', () => {
  const SubtitleTranslator = loadTranslatorClass();
  const instance = Object.create(SubtitleTranslator.prototype);
  instance.processDictionary({
    apple: { translation: 'manzana', level: 'A1' },
    watch: { translation: 'mirar', level: 'A1' },
    try: { translation: 'intentar', level: 'A1' },
    stop: { translation: 'parar', level: 'A1' },
    make: { translation: 'hacer', level: 'A1' },
    quick: { translation: 'rápido', level: 'A1' },
  });

  assert.equal(instance.lookupWord('apples')?.translation, 'manzana');
  assert.equal(instance.lookupWord('watches')?.translation, 'mirar');
  assert.equal(instance.lookupWord('tries')?.translation, 'intentar');
  assert.equal(instance.lookupWord('tried')?.translation, 'intentar');
  assert.equal(instance.lookupWord('stopped')?.translation, 'parar');
  assert.equal(instance.lookupWord('making')?.translation, 'hacer');
  assert.equal(instance.lookupWord('quickly')?.translation, 'rápido');
});

test('resolveTranslation respects question, start, and end contexts', () => {
  const SubtitleTranslator = loadTranslatorClass();
  const instance = Object.create(SubtitleTranslator.prototype);
  const entry = {
    translation: 'base',
    translation_question: 'pregunta',
    translation_start: 'inicio',
    translation_end: 'fin',
  };

  assert.equal(instance.resolveTranslation(entry, true, 0.5), 'pregunta');
  assert.equal(instance.resolveTranslation(entry, false, 0.1), 'inicio');
  assert.equal(instance.resolveTranslation(entry, false, 0.9), 'fin');
  assert.equal(instance.resolveTranslation(entry, false, 0.5), 'base');
});

test('checkAndTranslateText prioritizes longest phrase, respects CEFR, connectors, and curly apostrophes', () => {
  const SubtitleTranslator = loadTranslatorClass();
  const instance = Object.create(SubtitleTranslator.prototype);
  instance.selectedLevelValue = 2; // A2+
  instance.showConnectors = false;
  instance.processDictionary({
    "I don't know": { translation: 'no sé', level: 'A2' },
    know: { translation: 'saber', level: 'A1' },
    however: { translation: 'sin embargo', level: 'B1', tags: ['connector'] },
    stranger: { translation: 'extraño', level: 'B1' },
  });

  const injected = [];
  instance.injectTranslation = (_node, start, end, translation, isStructural) => {
    injected.push({ start, end, translation, isStructural });
  };

  instance.checkAndTranslateText({ textContent: 'I don\u2019t know, however, stranger' }, false);
  assert.deepEqual(injected.map(i => i.translation), ['no sé', 'extraño']);
});

test('resolveLabelPosition prevents horizontal overlap and clamps to edges', () => {
  const SubtitleTranslator = loadTranslatorClass();
  const instance = Object.create(SubtitleTranslator.prototype);
  const placed = [];

  const r1 = instance.resolveLabelPosition(200, 400, 80, 20, 1280, false, placed);
  placed.push(r1.box);
  assert.equal(r1.centerX, 200);

  // Small overlap -> nudges right
  const r2 = instance.resolveLabelPosition(255, 400, 60, 20, 1280, false, placed);
  placed.push(r2.box);
  assert.equal(r2.centerX, 276);
  assert.equal(r2.top, 400);

  // Heavy overlap -> staggers vertically upward on line 1
  const r3 = instance.resolveLabelPosition(205, 400, 80, 20, 1280, false, placed);
  assert.equal(r3.centerX, 205);
  assert.equal(r3.top, 377);

  // Left edge clamping
  const r4 = instance.resolveLabelPosition(2, 400, 80, 20, 1280, false, []);
  assert.equal(r4.centerX, 44);
});

test('lookupWord resolves irregular verbs and plurals via IRREGULAR_FORMS', () => {
  const SubtitleTranslator = loadTranslatorClass();
  const instance = Object.create(SubtitleTranslator.prototype);
  instance.processDictionary({
    go: { translation: 'ir', level: 'A1' },
    catch: { translation: 'atrapar', level: 'A2' },
    child: { translation: 'niño', level: 'A1' },
  });

  assert.equal(instance.lookupWord('went')?.translation, 'ir');
  assert.equal(instance.lookupWord('caught')?.translation, 'atrapar');
  assert.equal(instance.lookupWord('children')?.translation, 'niño');
});

test('checkAndTranslateText uses on-device translator fallback when available', async () => {
  const SubtitleTranslator = loadTranslatorClass();
  const instance = Object.create(SubtitleTranslator.prototype);
  instance.selectedLevelValue = 1;
  instance.showConnectors = true;
  instance.onDeviceCache = new Map();
  instance.onDevicePending = new Set();
  instance.onDeviceTranslator = {
    translate: async (w) => (w === 'serendipity' ? 'serendipia' : w)
  };
  instance.processDictionary({});

  const injected = [];
  instance.injectTranslation = (_node, start, end, translation) => {
    injected.push({ start, end, translation });
  };

  const node = { textContent: 'Pure serendipity', isConnected: true };
  instance.checkAndTranslateText(node, false);
  await new Promise((r) => setTimeout(r, 10));

  assert.deepEqual(injected.map(i => i.translation), ['serendipia']);
  assert.equal(instance.onDeviceCache.get('serendipity'), 'serendipia');
});

test('checkAndTranslateText matches contracted and expanded phrases bidirectionally', () => {
  const SubtitleTranslator = loadTranslatorClass();
  const instance = Object.create(SubtitleTranslator.prototype);
  instance.selectedLevelValue = 1;
  instance.showConnectors = true;
  instance.processDictionary({
    'do not worry': { translation: 'no te preocupes', level: 'A1' },
    "i can't stand it": { translation: 'no lo soporto', level: 'A2' },
    'going to': { translation: 'ir a', level: 'A1' },
  });

  const injected = [];
  instance.injectTranslation = (_node, start, end, translation) => {
    injected.push(translation);
  };

  instance.checkAndTranslateText({ textContent: "Don't worry, I cannot stand it" }, false);
  assert.deepEqual(injected, ['no te preocupes', 'no lo soporto']);

  injected.length = 0;
  instance.checkAndTranslateText({ textContent: 'gonna' }, false);
  assert.deepEqual(injected, ['ir a']);
});

test('checkAndTranslateText skips ignoredWords for both words and phrases', () => {
  const SubtitleTranslator = loadTranslatorClass();
  const instance = Object.create(SubtitleTranslator.prototype);
  instance.selectedLevelValue = 1;
  instance.showConnectors = true;
  instance.processDictionary({
    'i guess': { translation: 'supongo', level: 'A2' },
    stranger: { translation: 'extraño', level: 'B1' },
    danger: { translation: 'peligro', level: 'A2' },
  });
  instance.setIgnoredWords(['I guess', 'STRANGER']);

  const injected = [];
  instance.injectTranslation = (_node, start, end, translation) => {
    injected.push(translation);
  };

  instance.checkAndTranslateText({ textContent: 'I guess stranger danger' }, false);
  assert.deepEqual(injected, ['peligro']);
});



