/**
 * Subtitle Translator Background Service Worker
 */

const DICTIONARY_RAW_URL = 'https://gist.githubusercontent.com/Mauro124/23ca958cbc1b30b4e57c1f27009c49ca/raw/subtitle_translator_dataset.json';
const SYNC_ALARM_NAME = 'sync-dictionary-alarm';

// Initialize default settings and sync
chrome.runtime.onInstalled.addListener(async () => {
  // Set default settings
  const settings = await chrome.storage.local.get(['isEnabled']);
  if (settings.isEnabled === undefined) {
    await chrome.storage.local.set({ isEnabled: true });
    console.log('ST: Extension initialized with isEnabled: true');
  }

  // Initial sync
  await syncDictionary();

  // Create daily sync alarm
  chrome.alarms.create(SYNC_ALARM_NAME, {
    periodInMinutes: 24 * 60 // Daily
  });

  // Phase 4: Contextual Activation via declarativeContent
  chrome.declarativeContent.onPageChanged.removeRules(undefined, () => {
    chrome.declarativeContent.onPageChanged.addRules([
      {
        conditions: [
          new chrome.declarativeContent.PageStateMatcher({
            pageUrl: { hostSuffix: '.netflix.com' },
          }),
          new chrome.declarativeContent.PageStateMatcher({
            pageUrl: { hostSuffix: '.youtube.com' },
          }),
          new chrome.declarativeContent.PageStateMatcher({
            pageUrl: { hostSuffix: '.primevideo.com' },
          }),
          new chrome.declarativeContent.PageStateMatcher({
            pageUrl: { hostSuffix: '.disneyplus.com' },
          }),
          new chrome.declarativeContent.PageStateMatcher({
            pageUrl: { hostSuffix: 'apple.com' },
          })
        ],
        actions: [new chrome.declarativeContent.ShowAction()]
      }
    ]);
  });
});

// Handle alarms
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === SYNC_ALARM_NAME) {
    console.log('ST: Starting scheduled dictionary sync...');
    syncDictionary();
  }
});

/**
 * Synchronize dictionary directly from GitHub Gist raw URL with ETag caching.
 */
async function syncDictionary() {
  try {
    console.log('ST: Syncing dictionary from Gist...');
    const { dictionaryEtag } = await chrome.storage.local.get(['dictionaryEtag']);

    const headers = {};
    if (dictionaryEtag) {
      headers['If-None-Match'] = dictionaryEtag;
    }

    const rawResponse = await fetch(DICTIONARY_RAW_URL, { headers });

    if (rawResponse.status === 304) {
      await chrome.storage.local.set({ lastSyncTimestamp: Date.now() });
      console.log('ST: Dictionary already up to date (304 Not Modified)');
      return;
    }

    if (!rawResponse.ok) throw new Error(`Raw fetch failed: ${rawResponse.status}`);

    const dictionaryJson = await rawResponse.json();
    if (!dictionaryJson || typeof dictionaryJson !== 'object' || Array.isArray(dictionaryJson)) {
      throw new Error('Invalid dictionary payload');
    }

    const newEtag = rawResponse.headers.get('etag') || null;

    await chrome.storage.local.set({
      syncedDictionary: dictionaryJson,
      dictionaryEtag: newEtag,
      lastSyncTimestamp: Date.now()
    });

    console.log('ST: Dictionary synced successfully', {
      wordCount: Object.keys(dictionaryJson).length,
      timestamp: new Date().toISOString()
    });
  } catch (error) {
    console.error('ST: Failed to sync dictionary', error);
  }
}

// Sync on startup too
chrome.runtime.onStartup.addListener(() => {
  syncDictionary();
});
