/**
 * Dashboard settings - the only file you normally need to edit on the website side.
 * (Everything here is public: never put secrets in this file.)
 */
window.DASHBOARD_CONFIG = {
  /**
   * URL of the deployed Google Apps Script web app (ends in /exec).
   * See docs/SETUP.md. While this is empty the page shows clearly-labelled PREVIEW data.
   */
  DATA_URL: '',

  /** How often the page re-checks the sheets while the tab is visible. */
  REFRESH_SECONDS: 30,

  EVENT: {
    name: 'UIU EEE Day 2026',
    // Countdown target. The +06:00 offset pins it to Bangladesh time for every visitor.
    start: '2026-12-26T00:00:00+06:00',
    end: '2026-12-27T00:00:00+06:00', // from `start` to here the page says "EEE Day is here"; after it, "thank you"
    timeZone: 'Asia/Dhaka'
  },

  /** Drop the real poster at this path (jpg/png/webp). Until then the placeholder is shown. */
  POSTER: 'assets/poster.jpg',
  POSTER_FALLBACK: 'assets/poster-placeholder.svg',

  /**
   * The competitions, in display order. `id` must match the ids in apps-script/Code.gs
   * (`npm test` checks this). `unit` is what a count means: 'teams' or 'participants'
   * (individual entries) - change it here if a competition is the other kind.
   */
  COMPETITIONS: [
    { id: 'soccer-bot', name: 'Soccer Bot Competition', unit: 'teams', icon: 'soccer' },
    { id: 'line-following', name: 'Line Following Race Competition', unit: 'teams', icon: 'route' },
    { id: 'matlab', name: 'MATLAB Competition', unit: 'participants', icon: 'matrix' },
    { id: 'vlsi', name: 'VLSI Design Competition', unit: 'teams', icon: 'chip' },
    { id: 'nano-battlebot', name: 'Nano Battlebot Competition', unit: 'teams', icon: 'bot' },
    { id: 'mobile-photography', name: 'Mobile Photography Competition', unit: 'participants', icon: 'phone' },
    { id: 'circuit-design', name: 'Circuit Design Competition', unit: 'teams', icon: 'circuit' }
  ]
};
