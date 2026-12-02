/**
 * Amazon Prime Video Platform Adapter
 */
class PrimeAdapter extends BaseAdapter {
  constructor() {
    super();
    this.name = 'Prime Video';
  }

  isMatch() {
    return window.location.host.includes('primevideo.com');
  }

  getSubtitleContainer() {
    return document.querySelector('.atvwebplayersdk-captions-text') ||
           document.querySelector('.atvwebplayersdk-captions-overlay') ||
           document.querySelector('[class*="captions-overlay"]') ||
           document.querySelector('.persistentPanel');
  }

  getVideoContainer() {
    const video = findElementRecursive(document.body, 'video');
    return video ? (video.closest('.webPlayerSDKContainer') || video.closest('.scalingVideoContainer') || video.parentElement) : null;
  }
}
