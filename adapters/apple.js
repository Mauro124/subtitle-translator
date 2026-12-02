/**
 * Apple TV+ Platform Adapter
 */
class AppleAdapter extends BaseAdapter {
  constructor() {
    super();
    this.name = 'Apple TV+';
  }

  isMatch() {
    return window.location.host.includes('apple.com');
  }

  getSubtitleContainer() {
    return findElementRecursive(document.body, '.video-subtitles') ||
           findElementRecursive(document.body, '[class*="subtitle"]') ||
           findElementRecursive(document.body, '[class*="caption"]');
  }

  getVideoContainer() {
    const video = findElementRecursive(document.body, 'video');
    return video ? (video.closest('.video-player') || video.parentElement) : null;
  }
}
