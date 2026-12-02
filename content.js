/**
 * Multi-Platform Subtitle Translator Content Script
 */
console.log('ST: Content script loaded');

let DICTIONARY = new Map();
const LEVEL_MAP = { 'A1': 1, 'A2': 2, 'B1': 3, 'B2': 4, 'C1': 5, 'C2': 6 };

const IRREGULAR_FORMS = {
  went: 'go', gone: 'go', took: 'take', taken: 'take', saw: 'see', seen: 'see',
  came: 'come', knew: 'know', known: 'know', thought: 'think', told: 'tell',
  found: 'find', gave: 'give', given: 'give', felt: 'feel', left: 'leave',
  kept: 'keep', brought: 'bring', bought: 'buy', caught: 'catch', taught: 'teach',
  fought: 'fight', meant: 'mean', met: 'meet', paid: 'pay', said: 'say',
  sent: 'send', spent: 'spend', lost: 'lose', won: 'win', broke: 'break',
  broken: 'break', spoke: 'speak', spoken: 'speak', chose: 'choose', chosen: 'choose',
  wrote: 'write', written: 'write', drove: 'drive', driven: 'drive', fell: 'fall',
  fallen: 'fall', ran: 'run', sat: 'sit', stood: 'stand', understood: 'understand',
  heard: 'hear', held: 'hold', built: 'build', led: 'lead', slept: 'sleep',
  wore: 'wear', worn: 'wear', tore: 'tear', torn: 'tear', stole: 'steal',
  stolen: 'steal', threw: 'throw', thrown: 'throw', grew: 'grow', grown: 'grow',
  flew: 'fly', flown: 'fly', drew: 'draw', drawn: 'draw', forgot: 'forget',
  forgotten: 'forget', forgave: 'forgive', forgiven: 'forgive', hid: 'hide',
  hidden: 'hide', bit: 'bite', bitten: 'bite', blew: 'blow', blown: 'blow',
  children: 'child', men: 'man', women: 'woman', people: 'person', teeth: 'tooth',
  feet: 'foot', mice: 'mouse', better: 'good', best: 'good', worse: 'bad', worst: 'bad'
};

const CONTRACTION_MAP = {
  "i'm": 'i am', "you're": 'you are', "we're": 'we are', "they're": 'they are',
  "he's": 'he is', "she's": 'she is', "it's": 'it is', "that's": 'that is',
  "there's": 'there is', "here's": 'here is', "what's": 'what is', "who's": 'who is',
  "where's": 'where is', "how's": 'how is', "let's": 'let us',
  "i've": 'i have', "you've": 'you have', "we've": 'we have', "they've": 'they have',
  "would've": 'would have', "could've": 'could have', "should've": 'should have',
  "i'll": 'i will', "you'll": 'you will', "he'll": 'he will', "she'll": 'she will',
  "it'll": 'it will', "we'll": 'we will', "they'll": 'they will',
  "i'd": 'i would', "you'd": 'you would', "he'd": 'he would', "she'd": 'she would',
  "we'd": 'we would', "they'd": 'they would',
  "don't": 'do not', "doesn't": 'does not', "didn't": 'did not',
  "can't": 'cannot', "couldn't": 'could not', "won't": 'will not',
  "wouldn't": 'would not', "shouldn't": 'should not', "mustn't": 'must not',
  "isn't": 'is not', "aren't": 'are not', "wasn't": 'was not', "weren't": 'were not',
  "haven't": 'have not', "hasn't": 'has not', "hadn't": 'had not',
  gonna: 'going to', wanna: 'want to', gotta: 'got to'
};

const CONTRACTION_RE = new RegExp(`\\b(${Object.keys(CONTRACTION_MAP).join('|')})\\b`, 'g');

function expandContractions(text) {
  return text.replace(CONTRACTION_RE, (m) => CONTRACTION_MAP[m] || m);
}

class SubtitleTranslator {
  constructor() {
    this.overlay = null;
    this.observer = null;
    this.observedNode = null;
    this.isDictionaryLoaded = false;
    this.selectedLevelValue = 1;
    this.isEnabled = true;
    this.showConnectors = true;
    this.checkReadyInterval = null;
    this.sentinelInterval = null;
    this.placedLabels = [];
    this.onDeviceTranslator = null;
    this.onDeviceCache = new Map();
    this.onDevicePending = new Set();
    this.pendingWordsCount = 0;
    this.statsFlushTimeout = null;
    this.ignoredWords = new Set();
    
    // Appearance defaults
    this.labelColor      = '#00ff00';
    this.labelFontSize   = 13;
    this.labelFontFamily = "'Netflix Sans', Arial, sans-serif";
    this.connectorColor  = '#90b8d0';

    // Platform handling
    this.adapters = [
      new NetflixAdapter(),
      new YouTubeAdapter(),
      new DisneyAdapter(),
      new PrimeAdapter(),
      new AppleAdapter(),
      new BaseAdapter() // Generic fallback
    ];
    this.activeAdapter = null;

    this.init();
  }

  /**
   * Initialize dictionary, settings, and start the platform engine.
   */
  async init() {
    try {
      const settings = await chrome.storage.local.get([
        'isEnabled', 
        'selectedLevel', 
        'labelColor', 
        'labelFontSize', 
        'labelFontFamily', 
        'connectorColor',
        'showConnectors',
        'syncedDictionary',
        'ignoredWords'
      ]);

      let data;
      if (settings.syncedDictionary) {
        console.log('ST: Using synced dictionary from storage');
        data = settings.syncedDictionary;
      } else {
        console.log('ST: Synced dictionary not found, fetching local dictionary.json');
        const dictResponse = await fetch(chrome.runtime.getURL('dictionary.json'));
        if (!dictResponse.ok) throw new Error(`HTTP status ${dictResponse.status}`);
        data = await dictResponse.json();
      }

      this.processDictionary(data);
      this.setIgnoredWords(settings.ignoredWords);

      this.isEnabled = settings.isEnabled !== false;
      this.showConnectors = settings.showConnectors !== false;
      if (settings.selectedLevel)  this.selectedLevelValue = LEVEL_MAP[settings.selectedLevel] || 1;
      if (settings.labelColor)     this.labelColor      = settings.labelColor;
      if (settings.labelFontSize)  this.labelFontSize   = settings.labelFontSize;
      if (settings.labelFontFamily) this.labelFontFamily = settings.labelFontFamily;
      if (settings.connectorColor) this.connectorColor  = settings.connectorColor;

      chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local') return;
        
        if (changes.syncedDictionary) {
          console.log('ST: Synced dictionary updated in storage');
          this.processDictionary(changes.syncedDictionary.newValue);
          this.clearOverlay();
        }

        if (changes.ignoredWords) {
          this.setIgnoredWords(changes.ignoredWords.newValue);
          this.clearOverlay();
        }

        if (changes.isEnabled) {
          this.isEnabled = changes.isEnabled.newValue;
          if (this.isEnabled) {
            this.startEngine();
          } else {
            this.stopEngine();
          }
        }

        if (changes.showConnectors) {
          this.showConnectors = changes.showConnectors.newValue;
          this.clearOverlay();
        }

        if (changes.selectedLevel)  {
          this.selectedLevelValue = LEVEL_MAP[changes.selectedLevel.newValue] || 1;
          this.clearOverlay();
        }
        if (changes.labelColor)     this.labelColor      = changes.labelColor.newValue;
        if (changes.labelFontSize)  this.labelFontSize   = changes.labelFontSize.newValue;
        if (changes.labelFontFamily) this.labelFontFamily = changes.labelFontFamily.newValue;
        if (changes.connectorColor) this.connectorColor  = changes.connectorColor.newValue;
        this.applyAppearanceVars();
      });

      this.detectPlatform();
      
      if (this.isEnabled) {
        this.startEngine();
      }
      
      this.setupObservers();
      this.initOnDeviceTranslator();

    } catch (e) {
      console.error("ST: Failed to initialize", e);
    }
  }

  /**
   * Initialize Chrome Built-in Translator API (on-device, zero-cost fallback) if supported.
   */
  async initOnDeviceTranslator() {
    try {
      if (!('Translator' in globalThis) || typeof globalThis.Translator.create !== 'function') {
        return;
      }
      if (typeof globalThis.Translator.availability === 'function') {
        const status = await globalThis.Translator.availability({
          sourceLanguage: 'en',
          targetLanguage: 'es'
        });
        if (status === 'unavailable') return;
      }
      this.onDeviceTranslator = await globalThis.Translator.create({
        sourceLanguage: 'en',
        targetLanguage: 'es'
      });
      console.log('ST: Chrome Built-in Translator ready (on-device fallback)');
    } catch (e) {
      // Gracefully ignore when browser does not support on-device translation
      this.onDeviceTranslator = null;
    }
  }

  /**
   * Process dictionary data into internal Map and search structures
   * @param {Object} data 
   */
  processDictionary(data) {
    DICTIONARY = new Map();
    for (const [key, value] of Object.entries(data)) {
      const normalizedKey = key.toLowerCase().replace(/[\u2018\u2019]/g, "'");
      if (!DICTIONARY.has(normalizedKey)) {
        DICTIONARY.set(normalizedKey, value);
      }
    }

    // Index expanded contraction forms for multi-word phrases without overwriting exact keys
    for (const [key, value] of Array.from(DICTIONARY.entries())) {
      const expanded = expandContractions(key);
      if (expanded !== key && !DICTIONARY.has(expanded)) {
        DICTIONARY.set(expanded, value);
      }
    }

    this.isDictionaryLoaded = true;
  }

  setIgnoredWords(list) {
    this.ignoredWords = new Set();
    if (!Array.isArray(list)) return;
    for (const item of list) {
      const normalized = String(item || '').trim().toLowerCase().replace(/[\u2018\u2019]/g, "'");
      if (normalized) this.ignoredWords.add(normalized);
    }
  }

  /**
   * Detect the correct adapter for the current platform.
   */
  detectPlatform() {
    this.activeAdapter = this.adapters.find(a => a.isMatch()) || this.adapters[this.adapters.length - 1];
    console.log(`ST: Detected platform adapter: ${this.activeAdapter.name}`);
  }

  /**
   * Main engine loop to detect video and subtitles.
   */
  startEngine() {
    if (this.checkReadyInterval) return;
    
    console.log('ST: Starting engine...');
    this.checkReadyInterval = setInterval(() => {
      if (!this.isEnabled) {
        this.stopEngine();
        return;
      }

      const container = this.activeAdapter.getSubtitleContainer();
      const video = findElementRecursive(document.body, 'video'); // Use recursive helper
      
      if (container && video && this.isDictionaryLoaded) {
        clearInterval(this.checkReadyInterval);
        this.checkReadyInterval = null;
        this.setupOverlay(video);
        this.setupSubtitleObserver(container);
        this.processNode(container);
        this.startSentinel();
      }
    }, 1000);
  }

  /**
   * Stop engine logic, disconnect observer and clear overlay.
   */
  stopEngine() {
    console.log('ST: Stopping engine...');
    if (this.checkReadyInterval) {
      clearInterval(this.checkReadyInterval);
      this.checkReadyInterval = null;
    }
    if (this.sentinelInterval) {
      clearInterval(this.sentinelInterval);
      this.sentinelInterval = null;
    }
    if (this.observer) {
      this.observer.disconnect();
      this.observer = null;
    }
    this.clearOverlay();
    this.observedNode = null;
  }

  /**
   * Set up observers for navigation (SPA) and fullscreen.
   */
  setupObservers() {
    // 1. SPA Navigation Tracking (lightweight URL polling + navigation events)
    let lastUrl = window.location.href;
    const checkUrlChange = () => {
      if (window.location.href !== lastUrl) {
        lastUrl = window.location.href;
        console.log('ST: URL changed — re-detecting platform and engine.');
        this.reset();
      }
    };
    window.addEventListener('popstate', checkUrlChange);
    window.addEventListener('yt-navigate-finish', checkUrlChange);
    setInterval(checkUrlChange, 1000);

    // 2. Fullscreen Support
    document.addEventListener('fullscreenchange', () => {
      console.log('ST: Fullscreen changed — verifying overlay.');
      setTimeout(() => {
        const video = findElementRecursive(document.body, 'video');
        if (video) this.setupOverlay(video);
      }, 500);
    });

    // 3. Flush stats before tab hides/closes
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.pendingWordsCount > 0) {
        this.flushWordStats();
      }
    });
  }

  /**
   * Reset the engine state.
   */
  reset() {
    this.stopEngine();
    this.detectPlatform();
    if (this.isEnabled) {
      this.startEngine();
    }
  }

  /**
   * Create and attach the translation overlay inside an isolated Shadow DOM.
   */
  setupOverlay(video) {
    const targetContainer = this.activeAdapter.getVideoContainer() || video.parentElement;
    if (!targetContainer) return;

    const existingHost = document.getElementById('nwt-overlay-host');
    if (existingHost) {
      if (existingHost.parentElement !== targetContainer) {
        targetContainer.style.position = targetContainer.style.position || 'relative';
        targetContainer.appendChild(existingHost);
      }
      if (!this.overlay && existingHost.shadowRoot) {
        this.overlay = existingHost.shadowRoot.getElementById('nwt-overlay');
      }
      return;
    }

    const host = document.createElement('div');
    host.id = 'nwt-overlay-host';
    host.style.cssText = 'position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none;z-index:10000;overflow:hidden;';

    const shadow = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = `
      #nwt-overlay {
        position: relative;
        width: 100%;
        height: 100%;
        pointer-events: none;
        overflow: hidden;
      }
      .nwt-translation {
        position: absolute;
        background-color: rgba(0, 0, 0, 0.9);
        color: var(--nwt-color, #00ff00);
        font-size: var(--nwt-font-size, 13px);
        font-family: var(--nwt-font-family, 'Netflix Sans', Arial, sans-serif);
        padding: 1px 4px;
        border-radius: 3px;
        font-weight: bold;
        line-height: 1.25;
        white-space: nowrap;
        box-shadow: 0 1px 3px rgba(0, 0, 0, 0.5);
        pointer-events: none;
        z-index: 10001;
      }
      .nwt-translation.nwt-connector {
        color: var(--nwt-connector-color, #90b8d0);
        font-weight: normal;
        font-size: calc(var(--nwt-font-size, 13px) - 2px);
        background-color: rgba(0, 0, 0, 0.7);
      }
    `;

    this.overlay = document.createElement('div');
    this.overlay.id = 'nwt-overlay';
    shadow.appendChild(style);
    shadow.appendChild(this.overlay);

    targetContainer.style.position = targetContainer.style.position || 'relative';
    targetContainer.appendChild(host);
    this.applyAppearanceVars();
  }

  applyAppearanceVars() {
    if (!this.overlay) return;
    this.overlay.style.setProperty('--nwt-color',       this.labelColor);
    this.overlay.style.setProperty('--nwt-font-size',   `${this.labelFontSize}px`);
    this.overlay.style.setProperty('--nwt-font-family', this.labelFontFamily);
    this.overlay.style.setProperty('--nwt-connector-color', this.connectorColor);
  }

  setupSubtitleObserver(container) {
    this.observedNode = container;
    let updateTimeout = null;

    this.observer = new MutationObserver((mutations) => {
      const nodesToProcess = new Set();
      let shouldClear = false;

      mutations.forEach((mutation) => {
        // Guard: ignore mutations originating from our own overlay or Shadow DOM host
        if (
          mutation.target.id === 'nwt-overlay-host' ||
          mutation.target.id === 'nwt-overlay' ||
          (mutation.target.closest && mutation.target.closest('#nwt-overlay-host, #nwt-overlay'))
        ) return;
        if (
          mutation.type === 'childList' &&
          Array.from(mutation.addedNodes).some(
            n => n.id === 'nwt-overlay-host' || n.id === 'nwt-overlay' || (n.classList && n.classList.contains('nwt-translation'))
          )
        ) return;

        const nodes = this.activeAdapter.getNodesToProcess(mutation);
        nodes.forEach(n => nodesToProcess.add(n));
        
        if (this.activeAdapter.isCleared(container)) {
          shouldClear = true;
        }
      });

      if (nodesToProcess.size > 0 || shouldClear) {
        // Debounce: Cancel pending updates to only process the last one in the batch
        if (updateTimeout) cancelAnimationFrame(updateTimeout);
        
        updateTimeout = requestAnimationFrame(() => {
          this.clearOverlay();
          if (!shouldClear) {
            nodesToProcess.forEach(node => this.processNode(node));
          }
          updateTimeout = null;
        });
      }
    });

    this.observer.observe(container, {
      childList: true,
      subtree: true,
      characterData: true
    });
  }

  startSentinel() {
    if (this.sentinelInterval) clearInterval(this.sentinelInterval);
    
    this.sentinelInterval = setInterval(() => {
      // Use isConnected instead of document.contains()
      // isConnected works across Shadow DOM boundaries.
      if (this.observedNode && !this.observedNode.isConnected) {
        console.log('ST: Subtitle node detached — re-initializing.');
        this.reset();
      }
    }, 3000);
  }

  processNode(node) {
    if (!node) return;
    const nodeIsQuestion = (node.textContent || '').trim().endsWith('?');
    if (node.nodeType === Node.TEXT_NODE) {
      this.checkAndTranslateText(node, nodeIsQuestion);
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT, null, false);
      let textNode;
      while (textNode = walker.nextNode()) {
        this.checkAndTranslateText(textNode, nodeIsQuestion);
      }
    }
  }

  resolveTranslation(entry, isQuestion, posRatio) {
    if (isQuestion && entry.translation_question) return entry.translation_question;
    if (posRatio <= 0.20 && entry.translation_start) return entry.translation_start;
    if (posRatio >= 0.80 && entry.translation_end)   return entry.translation_end;
    return entry.translation;
  }

  lookupWord(word) {
    const exact = DICTIONARY.get(word);
    if (exact) return exact;

    const irregularBase = IRREGULAR_FORMS[word];
    if (irregularBase) {
      const baseEntry = DICTIONARY.get(irregularBase);
      if (baseEntry) return baseEntry;
    }

    const expanded = expandContractions(word);
    if (expanded !== word) {
      const expandedEntry = DICTIONARY.get(expanded);
      if (expandedEntry) return expandedEntry;
    }

    if (word.length <= 3) return undefined;

    const candidates = [];
    if (word.endsWith('ies') && word.length > 4) {
      candidates.push(word.slice(0, -3) + 'y');
    }
    if (word.endsWith('es') && word.length > 4) {
      candidates.push(word.slice(0, -2));
    }
    if (word.endsWith('s') && !word.endsWith('ss')) {
      candidates.push(word.slice(0, -1));
    }
    if (word.endsWith('ied') && word.length > 4) {
      candidates.push(word.slice(0, -3) + 'y');
    }
    if (word.endsWith('ed') && word.length > 4) {
      candidates.push(word.slice(0, -2));
      candidates.push(word.slice(0, -1));
      const stem = word.slice(0, -2);
      if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2]) {
        candidates.push(stem.slice(0, -1));
      }
    }
    if (word.endsWith('ing') && word.length > 5) {
      const stem = word.slice(0, -3);
      candidates.push(stem);
      candidates.push(stem + 'e');
      if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2]) {
        candidates.push(stem.slice(0, -1));
      }
    }
    if (word.endsWith('ly') && word.length > 4) {
      candidates.push(word.slice(0, -2));
    }

    for (const c of candidates) {
      const hit = DICTIONARY.get(c);
      if (hit) return hit;
    }
    return undefined;
  }

  async translateOnDevice(word, textNode, startOffset, endOffset, snapshotText) {
    if (!this.onDeviceTranslator || this.onDevicePending.has(word)) return;
    this.onDevicePending.add(word);
    try {
      const result = await this.onDeviceTranslator.translate(word);
      const translated = (result || '').trim().toLowerCase();
      if (translated && translated !== word) {
        this.onDeviceCache.set(word, translated);
        if (textNode.isConnected && textNode.textContent === snapshotText) {
          this.injectTranslation(textNode, startOffset, endOffset, translated, false);
        }
      }
    } catch (e) {
      // Ignore transient on-device errors
    } finally {
      this.onDevicePending.delete(word);
    }
  }

  checkAndTranslateText(textNode, nodeIsQuestion = false) {
    const originalText = textNode.textContent;
    if (!originalText || originalText.trim().length < 3) return;

    const isQuestion = nodeIsQuestion || originalText.trim().endsWith('?');
    const TOKEN_RE = /([a-zA-Z'\u2018\u2019]+)|([^a-zA-Z'\u2018\u2019]+)/g;
    const tokens = [];
    let m;
    while ((m = TOKEN_RE.exec(originalText)) !== null) {
      tokens.push({
        text: m[0],
        start: m.index,
        end: m.index + m[0].length,
        isWord: /[a-zA-Z]/.test(m[0])
      });
    }

    const wordTokens = tokens.filter(t => t.isWord);
    const totalWords = wordTokens.length;
    const covered = new Set();

    for (let wi = 0; wi < wordTokens.length; wi++) {
      if (covered.has(wi)) continue;

      const posRatio = totalWords <= 1 ? 0.5 : wi / (totalWords - 1);
      const maxLen = Math.min(8, wordTokens.length - wi);

      let matched = false;
      for (let len = maxLen; len >= 2; len--) {
        const firstToken = wordTokens[wi];
        const lastToken  = wordTokens[wi + len - 1];
        const candidate  = originalText.slice(firstToken.start, lastToken.end).toLowerCase()
          .replace(/[\u2018\u2019]/g, "'");

        const entry = DICTIONARY.get(candidate) || DICTIONARY.get(expandContractions(candidate));
        if (entry) {
          const isIgnored = this.ignoredWords && (
            this.ignoredWords.has(candidate) ||
            this.ignoredWords.has(expandContractions(candidate))
          );
          const lvl = LEVEL_MAP[entry.level] || 6;
          if (!isIgnored && lvl >= this.selectedLevelValue) {
            const translation = this.resolveTranslation(entry, isQuestion, posRatio);
            const isStructural = Array.isArray(entry.tags) &&
              (entry.tags.includes('connector') || entry.tags.includes('auxiliary'));
            if (!isStructural || this.showConnectors) {
              this.injectTranslation(textNode, firstToken.start, lastToken.end, translation, isStructural);
            }
          }
          for (let k = wi; k < wi + len; k++) covered.add(k);
          wi += len - 1;
          matched = true;
          break;
        }
      }

      if (matched) continue;

      const token = wordTokens[wi];
      const normalized = token.text.toLowerCase().replace(/[\u2018\u2019]/g, "'");
      if (this.ignoredWords && this.ignoredWords.has(normalized)) continue;

      const entry = this.lookupWord(normalized);
      if (entry) {
        const lvl = LEVEL_MAP[entry.level] || 6;
        if (lvl >= this.selectedLevelValue) {
          const translation = this.resolveTranslation(entry, isQuestion, posRatio);
          const isStructural = Array.isArray(entry.tags) &&
            (entry.tags.includes('connector') || entry.tags.includes('auxiliary'));
          if (!isStructural || this.showConnectors) {
            this.injectTranslation(textNode, token.start, token.end, translation, isStructural);
          }
        }
      } else if (this.onDeviceTranslator && normalized.length >= 4) {
        const cached = this.onDeviceCache.get(normalized);
        if (cached) {
          this.injectTranslation(textNode, token.start, token.end, cached, false);
        } else {
          this.translateOnDevice(normalized, textNode, token.start, token.end, originalText);
        }
      }
    }
  }

  resolveLabelPosition(centerX, baseTop, width, height, overlayWidth, isSecondLine, placedLabels) {
    const GAP = 6;
    const VGAP = 3;
    const EDGE_PAD = 4;
    const MAX_NUDGE = 28;

    const minX = width / 2 + EDGE_PAD;
    const maxX = Math.max(minX, overlayWidth - width / 2 - EDGE_PAD);
    const clampedX = Math.max(minX, Math.min(maxX, centerX));

    const makeBox = (cx, top) => ({
      left: cx - width / 2,
      right: cx + width / 2,
      top,
      bottom: top + height
    });

    const hasOverlap = (box) => placedLabels.some(p =>
      !(box.right + GAP <= p.left ||
        box.left >= p.right + GAP ||
        box.bottom + 2 <= p.top ||
        box.top >= p.bottom + 2)
    );

    const clampedBaseTop = Math.max(2, baseTop);
    let candidate = makeBox(clampedX, clampedBaseTop);

    // 1. Try initial position
    if (!hasOverlap(candidate)) {
      return { centerX: clampedX, top: clampedBaseTop, box: candidate };
    }

    // 2. Try a small horizontal nudge to the right of the colliding label
    const blocker = placedLabels.find(p =>
      !(candidate.right + GAP <= p.left ||
        candidate.left >= p.right + GAP ||
        candidate.bottom + 2 <= p.top ||
        candidate.top >= p.bottom + 2)
    );
    if (blocker) {
      const nudgedX = blocker.right + GAP + width / 2;
      if (nudgedX <= maxX && Math.abs(nudgedX - clampedX) <= MAX_NUDGE) {
        const nudgedBox = makeBox(nudgedX, clampedBaseTop);
        if (!hasOverlap(nudgedBox)) {
          return { centerX: nudgedX, top: clampedBaseTop, box: nudgedBox };
        }
      }
    }

    // 3. Fall back to vertical staggering (keep centered over the word)
    for (let tier = 1; tier <= 3; tier++) {
      const offset = tier * (height + VGAP);
      const tieredTop = Math.max(2, isSecondLine ? clampedBaseTop + offset : clampedBaseTop - offset);
      const tieredBox = makeBox(clampedX, tieredTop);
      if (!hasOverlap(tieredBox)) {
        return { centerX: clampedX, top: tieredTop, box: tieredBox };
      }
    }

    return { centerX: clampedX, top: clampedBaseTop, box: candidate };
  }

  recordWordTranslation() {
    this.pendingWordsCount += 1;
    if (!this.statsFlushTimeout) {
      this.statsFlushTimeout = setTimeout(() => {
        this.flushWordStats();
      }, 5000);
    }
  }

  async flushWordStats() {
    if (this.statsFlushTimeout) {
      clearTimeout(this.statsFlushTimeout);
      this.statsFlushTimeout = null;
    }
    const delta = this.pendingWordsCount;
    if (delta <= 0) return;
    this.pendingWordsCount = 0;

    try {
      if (!chrome?.storage?.local) return;
      const { wordsTranslated = 0 } = await chrome.storage.local.get(['wordsTranslated']);
      await chrome.storage.local.set({ wordsTranslated: wordsTranslated + delta });
    } catch (e) {}
  }

  injectTranslation(textNode, startOffset, endOffset, translation, isConnector = false) {
    if (!this.overlay) return;

    try {
      const range = document.createRange();
      range.setStart(textNode, startOffset);
      range.setEnd(textNode, endOffset);
      
      const rect = range.getBoundingClientRect();
      const overlayRect = this.overlay.getBoundingClientRect();

      if (overlayRect.width === 0 || overlayRect.height === 0) return;

      const left = rect.left - overlayRect.left + (rect.width / 2);
      const relativeTop = rect.top - overlayRect.top;
      
      // Generic line detection relative to the video overlay (works in fullscreen & windowed)
      const isSecondLine = relativeTop > overlayRect.height * 0.85;

      const label = document.createElement('span');
      label.className = isConnector ? 'nwt-translation nwt-connector' : 'nwt-translation';
      label.textContent = translation;
      label.style.left = `${left}px`;
      label.style.transform = 'translateX(-50%)';

      this.overlay.appendChild(label);
      this.recordWordTranslation();

      const lw = label.offsetWidth;
      const lh = label.offsetHeight;
      if (lw > 0 && lh > 0) {
        const baseTop = isSecondLine
          ? (rect.bottom - overlayRect.top + 3)
          : (relativeTop - lh - 4);
        const pos = this.resolveLabelPosition(
          left, baseTop, lw, lh, overlayRect.width, isSecondLine, this.placedLabels
        );
        label.style.left = `${pos.centerX}px`;
        label.style.top = `${pos.top}px`;
        this.placedLabels.push(pos.box);
      } else {
        label.style.top = isSecondLine
          ? `${rect.bottom - overlayRect.top + 3}px`
          : `${relativeTop}px`;
      }
    } catch (e) {}
  }

  clearOverlay() {
    this.placedLabels = [];
    if (this.overlay) {
      this.overlay.innerHTML = '';
    }
  }
}

new SubtitleTranslator();
