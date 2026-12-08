/**
 * PREVIEW data - made-up numbers shown ONLY while js/config.js has no DATA_URL
 * (or when the page is opened with ?demo). The page labels it as a preview.
 * Real figures always come from the Google Sheets via the Apps Script endpoint.
 */
window.DEMO_DATA = {
  ok: true,
  version: 1,
  total: 216,
  trimesters: [6, 14, 28, 22, 37, 41, 34, 29, 19, 12, 7, 3],
  competitions: {
    'soccer-bot': 24,
    'line-following': 31,
    'matlab': 47,
    'vlsi': 18,
    'nano-battlebot': 15,
    'mobile-photography': 52,
    'circuit-design': 29
  }
};
