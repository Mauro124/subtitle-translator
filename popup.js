/**
 * Popup script — handles CEFR level selection and label appearance settings.
 * All preferences are persisted in chrome.storage.local and read by content.js.
 */

const DEFAULTS = {
  isEnabled:        true,
  selectedLevel:    'A1',
  labelColor:       '#00ff00',
  labelFontSize:    13,
  labelFontFamily:  "'Netflix Sans', Arial, sans-serif",
  connectorColor:   '#90b8d0',
  showConnectors:   true,
};

document.addEventListener('DOMContentLoaded', () => {
  // ── Element refs ──────────────────────────────────────────────────────────
  const masterToggle    = document.getElementById('master-toggle');
  const statusLabel     = document.getElementById('status-label');

  const levelSelector   = document.getElementById('level-selector');
  const levelBtns       = document.querySelectorAll('.level-btn');
  const currentLevelEl  = document.getElementById('current-level');

  const colorInput      = document.getElementById('label-color');
  const fontSizeSlider  = document.getElementById('font-size');
  const fontSizeVal     = document.getElementById('font-size-val');
  const fontFamilySel   = document.getElementById('font-family');
  const colorPresets    = document.querySelectorAll('.color-preset:not([data-target])');

  const connectorToggle = document.getElementById('connector-toggle');
  const connectorInput  = document.getElementById('connector-color');
  const connectorPresets = document.querySelectorAll('.color-preset[data-target="connector"]');

  const previewLabel     = document.getElementById('preview-label');
  const previewConnector = document.getElementById('preview-connector');
  const resetBtn         = document.getElementById('reset-btn');
  const reloadBtn        = document.getElementById('reload-btn');

  const wordsCountEl     = document.getElementById('words-count');
  const supportNudge     = document.getElementById('support-nudge');
  const nudgeWordsEl     = document.getElementById('nudge-words');
  const nudgeSnoozeBtn   = document.getElementById('nudge-snooze');
  const nudgeNeverBtn    = document.getElementById('nudge-never');
  const nudgeTitleEl     = document.getElementById('nudge-title');
  const nudgeDescEl      = document.getElementById('nudge-desc');
  const nudgePrimaryCta  = document.getElementById('nudge-primary-cta');
  const nudgeAltCta      = document.getElementById('nudge-alt-cta');
  const nudgeReviewBtn   = document.getElementById('nudge-review-btn');
  const footerPrimaryCta = document.getElementById('footer-primary-cta');
  const footerAltCta     = document.getElementById('footer-alt-cta');
  const footerReviewLink = document.getElementById('footer-review-link');

  const ignoreInput      = document.getElementById('ignore-input');
  const ignoreAddBtn     = document.getElementById('ignore-add-btn');
  const ignoreChipsEl    = document.getElementById('ignore-chips');
  const ignoredCountEl   = document.getElementById('ignored-count');

  let ignoredWordsList = [];

  const NUDGE_THRESHOLD = 100;
  const DAYS_FOR_NUDGE_MS = 7 * 24 * 60 * 60 * 1000;
  const SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;

  const CAFECITO_URL = 'https://cafecito.app/subtitle-translator';
  const BMC_URL = 'https://www.buymeacoffee.com/maurobeltrl';
  // Set your published Chrome Web Store ID here once published (or leave empty to auto-detect Store installs)
  const CHROME_STORE_ID = '';
  const manifest = chrome.runtime.getManifest ? chrome.runtime.getManifest() : {};
  const isStoreInstall = Boolean(CHROME_STORE_ID || manifest.update_url);
  const storeId = CHROME_STORE_ID || chrome.runtime.id;
  const REVIEW_URL = `https://chromewebstore.google.com/detail/${storeId}/reviews`;

  const lang = (navigator.language || 'en').toLowerCase();
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  const isSpanishOrAR = lang.startsWith('es') || tz.includes('Argentina') || tz.includes('Buenos_Aires');

  function applyRegionalSupportUI(wordCount, reviewClicked) {
    const showReview = isStoreInstall && !reviewClicked;
    if (nudgeReviewBtn) {
      nudgeReviewBtn.href = REVIEW_URL;
      nudgeReviewBtn.style.display = showReview ? 'inline' : 'none';
      nudgeReviewBtn.textContent = isSpanishOrAR ? '⭐ Dejar reseña 5★' : '⭐ Leave a 5★ review';
    }
    if (footerReviewLink) {
      footerReviewLink.href = REVIEW_URL;
      footerReviewLink.style.display = isStoreInstall ? 'inline' : 'none';
      if (footerReviewLink.nextElementSibling && footerReviewLink.nextElementSibling.classList.contains('footer-dot')) {
        footerReviewLink.nextElementSibling.style.display = isStoreInstall ? 'inline' : 'none';
      }
      footerReviewLink.textContent = isSpanishOrAR ? '⭐ Reseña 5★' : '⭐ Rate 5★';
    }

    if (isSpanishOrAR) {
      if (nudgeTitleEl) nudgeTitleEl.textContent = '☕ ¿Te sirve Subtitle Translator?';
      if (nudgeDescEl) {
        nudgeDescEl.innerHTML = `¡Ya tradujiste <strong>${wordCount.toLocaleString()}</strong> palabras! La extensión es 100% gratis y sin anuncios. Si te suma, invitame un cafecito.`;
      }
      if (nudgePrimaryCta) {
        nudgePrimaryCta.href = CAFECITO_URL;
        nudgePrimaryCta.textContent = '☕ Invitame un Cafecito';
        nudgePrimaryCta.className = 'nudge-cta cafecito';
      }
      if (nudgeAltCta) {
        nudgeAltCta.href = BMC_URL;
        nudgeAltCta.textContent = 'Buy Me a Coffee (USD)';
      }
      if (nudgeSnoozeBtn) nudgeSnoozeBtn.textContent = 'Más tarde';
      if (nudgeNeverBtn) nudgeNeverBtn.textContent = 'No volver a mostrar';
      if (footerPrimaryCta) {
        footerPrimaryCta.href = CAFECITO_URL;
        footerPrimaryCta.textContent = '☕ Invitame un Cafecito';
        footerPrimaryCta.classList.add('cafecito');
      }
      if (footerAltCta) {
        footerAltCta.href = BMC_URL;
        footerAltCta.textContent = '💛 Buy Me a Coffee';
      }
    } else {
      if (nudgePrimaryCta) {
        nudgePrimaryCta.href = BMC_URL;
        nudgePrimaryCta.textContent = '💛 Buy Me a Coffee';
        nudgePrimaryCta.className = 'nudge-cta bmc';
      }
      if (nudgeAltCta) {
        nudgeAltCta.href = CAFECITO_URL;
        nudgeAltCta.textContent = 'Cafecito (ARS)';
      }
      if (footerPrimaryCta) {
        footerPrimaryCta.href = BMC_URL;
        footerPrimaryCta.textContent = '💛 Buy Me a Coffee';
        footerPrimaryCta.classList.remove('cafecito');
      }
      if (footerAltCta) {
        footerAltCta.href = CAFECITO_URL;
        footerAltCta.textContent = '☕ Cafecito (ARS)';
      }
    }
  }

  // ── Load persisted settings & stats ───────────────────────────────────────
  chrome.storage.local.get([
    ...Object.keys(DEFAULTS),
    'wordsTranslated',
    'installedAt',
    'supportNudgeDismissed',
    'supportSnoozeUntil',
    'reviewClicked',
    'ignoredWords'
  ], (stored) => {
    const s = { ...DEFAULTS, ...stored };

    // Ensure installedAt is recorded for time-based nudge
    const installedAt = stored.installedAt || Date.now();
    if (!stored.installedAt) {
      chrome.storage.local.set({ installedAt });
    }

    // Master Toggle
    applyToggle(s.isEnabled);

    // Level
    applyLevel(s.selectedLevel);

    // Appearance
    colorInput.value     = s.labelColor;
    fontSizeSlider.value = s.labelFontSize;
    fontSizeVal.textContent = `${s.labelFontSize}px`;
    fontFamilySel.value  = s.labelFontFamily;
    connectorToggle.checked = s.showConnectors;
    connectorInput.value = s.connectorColor;

    markActivePreset(colorPresets,    s.labelColor);
    markActivePreset(connectorPresets, s.connectorColor);
    updatePreview(s.labelColor, s.labelFontSize, s.labelFontFamily, s.connectorColor, s.showConnectors);

    // Stats & Smart Support Nudge
    const count = stored.wordsTranslated || 0;
    const formatted = count.toLocaleString();
    if (wordsCountEl) wordsCountEl.textContent = formatted;
    if (nudgeWordsEl) nudgeWordsEl.textContent = formatted;

    applyRegionalSupportUI(count, Boolean(stored.reviewClicked));

    const snoozed = stored.supportSnoozeUntil && Date.now() < stored.supportSnoozeUntil;
    const hasEnoughUsage = count >= NUDGE_THRESHOLD || (Date.now() - installedAt >= DAYS_FOR_NUDGE_MS);
    if (supportNudge && hasEnoughUsage && !stored.supportNudgeDismissed && !snoozed) {
      supportNudge.hidden = false;
    }

    // Ignored words
    ignoredWordsList = Array.isArray(stored.ignoredWords) ? stored.ignoredWords : [];
    renderIgnoredChips();
  });

  if (nudgeReviewBtn) {
    nudgeReviewBtn.addEventListener('click', () => {
      chrome.storage.local.set({ reviewClicked: true });
      nudgeReviewBtn.style.display = 'none';
    });
  }

  function renderIgnoredChips() {
    if (!ignoreChipsEl) return;
    ignoreChipsEl.innerHTML = '';
    if (ignoredCountEl) ignoredCountEl.textContent = String(ignoredWordsList.length);
    for (const word of ignoredWordsList) {
      const chip = document.createElement('span');
      chip.className = 'ignore-chip';

      const text = document.createElement('span');
      text.textContent = word;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ignore-chip-remove';
      btn.textContent = '×';
      btn.title = `Remove "${word}"`;
      btn.addEventListener('click', () => {
        ignoredWordsList = ignoredWordsList.filter(w => w !== word);
        chrome.storage.local.set({ ignoredWords: ignoredWordsList });
        renderIgnoredChips();
      });

      chip.appendChild(text);
      chip.appendChild(btn);
      ignoreChipsEl.appendChild(chip);
    }
  }

  function addIgnoredWord() {
    if (!ignoreInput) return;
    const normalized = ignoreInput.value.trim().toLowerCase().replace(/[\u2018\u2019]/g, "'");
    if (!normalized) return;
    if (!ignoredWordsList.includes(normalized)) {
      ignoredWordsList = [...ignoredWordsList, normalized].sort();
      chrome.storage.local.set({ ignoredWords: ignoredWordsList });
      renderIgnoredChips();
    }
    ignoreInput.value = '';
  }

  if (ignoreAddBtn) ignoreAddBtn.addEventListener('click', addIgnoredWord);
  if (ignoreInput) {
    ignoreInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        addIgnoredWord();
      }
    });
  }

  if (nudgeSnoozeBtn) {
    nudgeSnoozeBtn.addEventListener('click', () => {
      if (supportNudge) supportNudge.hidden = true;
      chrome.storage.local.set({ supportSnoozeUntil: Date.now() + SNOOZE_MS });
    });
  }

  if (nudgeNeverBtn) {
    nudgeNeverBtn.addEventListener('click', () => {
      if (supportNudge) supportNudge.hidden = true;
      chrome.storage.local.set({ supportNudgeDismissed: true });
    });
  }

  // ── Master Toggle ─────────────────────────────────────────────────────────
  masterToggle.addEventListener('change', () => {
    const isEnabled = masterToggle.checked;
    applyToggle(isEnabled);
    chrome.storage.local.set({ isEnabled });
  });

  function applyToggle(isEnabled) {
    masterToggle.checked = isEnabled;
    statusLabel.textContent = isEnabled ? 'Enabled' : 'Disabled';
    statusLabel.style.color = isEnabled ? '#ffffff' : 'rgba(255,255,255,0.6)';
  }

  // ── Level selection ───────────────────────────────────────────────────────
  levelSelector.addEventListener('click', (e) => {
    const btn = e.target.closest('.level-btn');
    if (!btn) return;
    const level = btn.dataset.level;
    applyLevel(level);
    chrome.storage.local.set({ selectedLevel: level });
  });

  function applyLevel(level) {
    levelBtns.forEach(b => b.classList.toggle('active', b.dataset.level === level));
    currentLevelEl.textContent = level;
  }

  // ── Label color ───────────────────────────────────────────────────────────
  colorInput.addEventListener('input', () => {
    const color = colorInput.value;
    markActivePreset(colorPresets, color);
    updatePreview(color, +fontSizeSlider.value, fontFamilySel.value);
    chrome.storage.local.set({ labelColor: color });
  });

  colorPresets.forEach(btn => {
    btn.addEventListener('click', () => {
      const color = btn.dataset.color;
      colorInput.value = color;
      markActivePreset(colorPresets, color);
      updatePreview(color, +fontSizeSlider.value, fontFamilySel.value);
      chrome.storage.local.set({ labelColor: color });
    });
  });

  // ── Font size ─────────────────────────────────────────────────────────────
  fontSizeSlider.addEventListener('input', () => {
    const size = +fontSizeSlider.value;
    fontSizeVal.textContent = `${size}px`;
    updatePreview(colorInput.value, size, fontFamilySel.value);
    chrome.storage.local.set({ labelFontSize: size });
  });

  // ── Font family ───────────────────────────────────────────────────────────
  fontFamilySel.addEventListener('change', () => {
    const family = fontFamilySel.value;
    updatePreview(colorInput.value, +fontSizeSlider.value, family);
    chrome.storage.local.set({ labelFontFamily: family });
  });

  // ── Connector visibility & color ──────────────────────────────────────────
  connectorToggle.addEventListener('change', () => {
    chrome.storage.local.set({ showConnectors: connectorToggle.checked });
    updatePreview(colorInput.value, +fontSizeSlider.value, fontFamilySel.value, connectorInput.value, connectorToggle.checked);
  });

  connectorInput.addEventListener('input', () => {
    const color = connectorInput.value;
    markActivePreset(connectorPresets, color);
    chrome.storage.local.set({ connectorColor: color });
    updatePreview(colorInput.value, +fontSizeSlider.value, fontFamilySel.value, color, connectorToggle.checked);
  });

  connectorPresets.forEach(btn => {
    btn.addEventListener('click', () => {
      const color = btn.dataset.color;
      connectorInput.value = color;
      markActivePreset(connectorPresets, color);
      chrome.storage.local.set({ connectorColor: color });
      updatePreview(colorInput.value, +fontSizeSlider.value, fontFamilySel.value, color, connectorToggle.checked);
    });
  });

  // ── Reset ─────────────────────────────────────────────────────────────────
  resetBtn.addEventListener('click', () => {
    chrome.storage.local.set({ ...DEFAULTS }, () => {
      applyToggle(DEFAULTS.isEnabled);
      applyLevel(DEFAULTS.selectedLevel);
      colorInput.value      = DEFAULTS.labelColor;
      fontSizeSlider.value  = DEFAULTS.labelFontSize;
      fontSizeVal.textContent = `${DEFAULTS.labelFontSize}px`;
      fontFamilySel.value   = DEFAULTS.labelFontFamily;
      connectorToggle.checked = DEFAULTS.showConnectors;
      connectorInput.value  = DEFAULTS.connectorColor;
      markActivePreset(colorPresets,    DEFAULTS.labelColor);
      markActivePreset(connectorPresets, DEFAULTS.connectorColor);
      updatePreview(DEFAULTS.labelColor, DEFAULTS.labelFontSize, DEFAULTS.labelFontFamily, DEFAULTS.connectorColor, DEFAULTS.showConnectors);
    });
  });

  // ── Reload Page ──────────────────────────────────────────────────────────
  reloadBtn.addEventListener('click', () => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs[0]) {
        chrome.tabs.reload(tabs[0].id);
      }
    });
  });

  // ── Helpers ───────────────────────────────────────────────────────────────
  function updatePreview(color, size, family, connectorColor = connectorInput.value, showConnectors = connectorToggle.checked) {
    previewLabel.style.color      = color;
    previewLabel.style.fontSize   = `${size}px`;
    previewLabel.style.fontFamily = family;
    if (previewConnector) {
      previewConnector.style.color      = connectorColor;
      previewConnector.style.fontSize   = `${Math.max(10, size - 2)}px`;
      previewConnector.style.fontFamily = family;
      previewConnector.style.display    = showConnectors ? 'inline' : 'none';
    }
  }

  function markActivePreset(presets, activeColor) {
    presets.forEach(p => {
      p.classList.toggle('active', p.dataset.color === activeColor);
    });
  }
});
