/**
 * Dashboard settings - the only file you normally need to edit on the website side.
 * (Everything here is public: never put secrets in this file.)
 */
window.DASHBOARD_CONFIG = {
  /**
   * URL of the deployed Google Apps Script web app (ends in /exec).
   * See docs/SETUP.md. While this is empty the page shows clearly-labelled PREVIEW data.
   * Must be a script.google.com address: the page's security policy (index.html) blocks any other host.
   */
  DATA_URL: 'https://script.google.com/macros/s/AKfycbwndn7DSJddcWOKqav0_JKrSss-NGwSwS8oA00d8sl9d-YCo5MTOrGmukRtYo-kuLBD/exec',

  /** How often the page re-checks the sheets while the tab is visible. */
  REFRESH_SECONDS: 30,

  EVENT: {
    name: 'UIU EEE Day 2026',
    // Countdown target. The +06:00 offset pins it to Bangladesh time for every visitor.
    start: '2026-12-26T00:00:00+06:00',
    end: '2026-12-27T00:00:00+06:00', // from `start` to here the page says "EEE Day is here"; after it, "thank you"
    timeZone: 'Asia/Dhaka'
  },

  /** Shown in the overview next to the total. Leave '' to hide the prize card. */
  PRIZE_POOL: 'BDT 55K',

  /** The number of competitions shown under the total and on the prize card ("Across 6 competitions"). */
  COMPETITION_COUNT: 6,

  /** The information site (rule books and registration forms). Leave '' to hide its buttons. */
  INFO_URL: 'https://snromon27.github.io/UIU-EEE-DAY-2026---Informations/',

  /**
   * The poster itself is assets/poster.jpg (+ assets/poster-1200.jpg for phones), referenced in
   * index.html. This image is only used if the poster fails to load.
   */
  POSTER_FALLBACK: 'assets/poster-placeholder.svg',

  /**
   * The competitions, in display order (as on the poster).
   *   id     internal key - must match the ids in apps-script/Code.gs (`npm test` checks this).
   *          Changing an id breaks the link to the sheets, so rename `title`/`name` instead.
   *   title  official event title, shown large in gold
   *   name   competition category, shown in the teal header band
   *   unit   what a count means: 'teams' or 'participants' (individual entries)
   *   icon   small fallback icon, shown with the title only if the logo can't load
   *   logo   the segment's logo (assets/logos/...), shown in place of the icon and title
   */
  COMPETITIONS: [
    { id: 'soccer-bot', title: 'Rob Kicks', name: 'Soccer Bot Competition', unit: 'teams', icon: 'soccer', logo: 'assets/logos/rob-kicks.webp' },
    { id: 'line-following', title: 'Line Follower Robot', name: 'Line Following Race', unit: 'teams', icon: 'route', logo: 'assets/logos/line-follower.webp' },
    { id: 'nano-battlebot', title: 'Nano Bot Warzone', name: 'Nano Battlebot Competition', unit: 'teams', icon: 'bot', logo: 'assets/logos/nano-bot-warzone.webp' },
    { id: 'vlsi', title: 'VLSI Champs', name: 'VLSI Design Competition', unit: 'teams', icon: 'chip', logo: 'assets/logos/vlsi-champs.webp' },
    { id: 'matlab', title: 'MATLAB: Simulate & Innovate', name: 'MATLAB Competition', unit: 'teams', icon: 'matrix', logo: 'assets/logos/matlab.webp' },
    { id: 'circuit-design', title: 'Circuit Master', name: 'Circuit Solving Competition', unit: 'participants', icon: 'circuit', logo: 'assets/logos/circuit-master.webp' },
    { id: 'mobile-photography', title: 'Frame & Focus', name: 'Mobile Photography Competition', unit: 'participants', icon: 'phone', logo: 'assets/logos/frame-and-focus.webp' }
  ]
};
