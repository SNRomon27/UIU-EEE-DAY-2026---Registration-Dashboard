/**
 * UIU EEE Day 2026 - registration statistics endpoint (Google Apps Script)
 * ------------------------------------------------------------------------
 * Reads the registration Google Sheets *on the server* and publishes ONLY
 * aggregate counts as JSON. Names, IDs, e-mails and phone numbers never leave
 * Google: the sheets themselves stay private (do NOT "publish to web" or share
 * them publicly - this script is what makes that unnecessary).
 *
 * Output (GET /exec):
 *   { ok: true, version: 1, updatedAt: "<ISO time>",
 *     total: 123,                              // TOTAL_CELL if set, else the sum of the competition counts
 *     trimesters: [n1, n2, ... n12] | null,    // students per trimester (1st..12th), from TRIMESTER_TABLE if set,
 *                                              // else counted from SOURCES; null = not connected yet
 *     competitions: { "soccer-bot": 12, ... } }// teams or people per competition, from COMPETITION_TABLE if set,
 *                                              // else counted from SOURCES; null = not connected yet
 *
 * Setup: see docs/SETUP.md. Edit CONFIG below, run debugRun() once to authorise
 * and check the column matching, then deploy as a Web app
 * (Execute as: Me, Who has access: Anyone).
 */

/* ===================================================================== *
 *  1. CONFIGURATION - edit this part
 * ===================================================================== */

var CONFIG = {
  /** Server-side cache. Every visitor within this window shares one sheet read. */
  CACHE_SECONDS: 20,

  /**
   * OPTIONAL - the headline "Total registrations" number on the website.
   * Point it at ONE cell that holds the event's total (e.g. a COUNTA or SUM formula); only that
   * cell is read. It must contain a whole number. Leave spreadsheetId as the placeholder to show
   * the sum of the competition counts instead.
   *   spreadsheetId  The long ID in the sheet URL: /spreadsheets/d/<ID>/edit
   *   sheetName      The tab's name, exactly as written on the tab
   *   cell           The cell's address, e.g. 'I8'
   */
  TOTAL_CELL: {
    spreadsheetId: 'PASTE_SPREADSHEET_ID_HERE',
    sheetName: 'Final Registration',
    cell: 'I8'
  },

  /**
   * OPTIONAL - the "Registrations by trimester" chart on the website.
   * Point it at a small summary table: a header cell reading "Trimester", the counts in the
   * column to its right, then twelve rows 1st ... 12th, in order:
   *     Trimester | Count
   *     1st       | 0
   *     2nd       | 3
   *     ...       | ...
   *     12th      | 0
   * The "Trimester" header is searched for anywhere inside `range`, so the table may move up or
   * down. Only the 12 counts are published. An empty count is read as 0. If the table can't be
   * read, the chart says "Not reported yet" (debugRun prints why) and the total is unaffected.
   * When set, it replaces any trimester counting from SOURCES. Leave spreadsheetId as the
   * placeholder to skip it.
   *   spreadsheetId  The long ID in the sheet URL (the same as TOTAL_CELL when it is the same file)
   *   sheetName      The tab's name, exactly as written on the tab
   *   range          The columns (or block) that contain the table, e.g. 'L:M' or 'L1:M40'
   */
  TRIMESTER_TABLE: {
    spreadsheetId: 'PASTE_SPREADSHEET_ID_HERE',
    sheetName: 'Final Registration',
    range: 'L:M'
  },

  /**
   * OPTIONAL - the seven segment (competition) cards on the website.
   * Point it at a small summary table: a header cell reading "Segment" (or "Competition"), the
   * counts in the column to its right, then one row per segment, in any order:
   *     Segment             | Count
   *     Rob Kicks           | 5
   *     Line Follower Robot | 3
   *     ...                 | ...
   * Rows are recognised by name: the official title or the category both work ("Rob Kicks" or
   * "Soccer Bot", "Circuit Master" or "Circuit Solving", ...). The table ends at the first empty
   * row or a "Total" row. A segment left out shows "Not reported yet"; an empty count is read as 0.
   * The "Segment" header is searched for anywhere inside `range`. Only the counts are published.
   * If the table can't be read, the cards say "Not reported yet" (debugRun prints why) and the
   * total is unaffected. When set, it replaces SOURCES for the segments it lists.
   *   spreadsheetId  The long ID in the sheet URL (the same as TOTAL_CELL when it is the same file)
   *   sheetName      The tab's name, exactly as written on the tab
   *   range          The columns (or block) that contain the table, e.g. 'I:J' or 'I1:J40'
   */
  COMPETITION_TABLE: {
    spreadsheetId: 'PASTE_SPREADSHEET_ID_HERE',
    sheetName: 'Final Registration',
    range: 'I:J'
  },

  /**
   * One entry per registration sheet (tab). Two layouts are supported:
   *
   *  A) One sheet per competition  ->  set `competition: '<id>'`
   *  B) One sheet for everything    ->  set `competitionColumn` (header regex) and
   *     `competitionMatchers` ({ '<id>': 'regex' }) - a cell that matches several
   *     competitions (e.g. a multi-select checkbox question) counts for each of them.
   *
   * Other fields (all header names are matched as case-insensitive regexes
   * against row 1 of the sheet):
   *   spreadsheetId    The long ID in the sheet URL: /spreadsheets/d/<ID>/edit
   *                    Left as the placeholder, the source is "not connected yet": it is skipped and
   *                    its competition shows "Not reported yet" on the website (not a misleading 0).
   *   sheetName        Tab name; leave '' for the first tab
   *   trimesterColumns Header regexes of the column(s) holding a trimester. A team form
   *                    with "Member 1 Trimester", "Member 2 Trimester"... is matched by
   *                    ['trimester'] and every member is counted as one student.
   *                    Accepts "7", "7th", "Trimester 7", "seventh" ... (1-12).
   *   idColumns        OPTIONAL. Header regexes of the student-ID column(s), in the same
   *                    order as the trimester columns. When given, a student who registers
   *                    for several competitions is counted ONCE in the trimester chart.
   *   requiredColumn   OPTIONAL. Header regex; rows where this cell is empty are ignored
   *                    (useful when the sheet has helper rows or formulas).
   */
  SOURCES: [
    {
      name: 'Rob Kicks (Soccer Bot)',
      spreadsheetId: 'PASTE_SPREADSHEET_ID_HERE',
      sheetName: '',
      competition: 'soccer-bot',
      trimesterColumns: ['trimester'],
      idColumns: [],
      requiredColumn: ''
    },
    {
      name: 'Line Follower Robot (Line Following Race)',
      spreadsheetId: 'PASTE_SPREADSHEET_ID_HERE',
      sheetName: '',
      competition: 'line-following',
      trimesterColumns: ['trimester'],
      idColumns: [],
      requiredColumn: ''
    },
    {
      name: 'MATLAB: Simulate & Innovate',
      spreadsheetId: 'PASTE_SPREADSHEET_ID_HERE',
      sheetName: '',
      competition: 'matlab',
      trimesterColumns: ['trimester'],
      idColumns: [],
      requiredColumn: ''
    },
    {
      name: 'VLSI Champs (VLSI Design)',
      spreadsheetId: 'PASTE_SPREADSHEET_ID_HERE',
      sheetName: '',
      competition: 'vlsi',
      trimesterColumns: ['trimester'],
      idColumns: [],
      requiredColumn: ''
    },
    {
      name: 'Nano Bot Warzone (Nano Battlebot)',
      spreadsheetId: 'PASTE_SPREADSHEET_ID_HERE',
      sheetName: '',
      competition: 'nano-battlebot',
      trimesterColumns: ['trimester'],
      idColumns: [],
      requiredColumn: ''
    },
    {
      name: 'Frame & Focus (Mobile Photography)',
      spreadsheetId: 'PASTE_SPREADSHEET_ID_HERE',
      sheetName: '',
      competition: 'mobile-photography',
      trimesterColumns: ['trimester'],
      idColumns: [],
      requiredColumn: ''
    },
    {
      name: 'Circuit Master (Circuit Solving)',
      spreadsheetId: 'PASTE_SPREADSHEET_ID_HERE',
      sheetName: '',
      competition: 'circuit-design',
      trimesterColumns: ['trimester'],
      idColumns: [],
      requiredColumn: ''
    }

    /* Layout B - a single combined sheet instead of the seven entries above:
    {
      name: 'All registrations',
      spreadsheetId: 'PASTE_SPREADSHEET_ID_HERE',
      sheetName: 'Form Responses 1',
      competitionColumn: 'competition',
      competitionMatchers: {
        'soccer-bot': 'soccer|rob ?kicks',
        'line-following': 'line',
        'nano-battlebot': 'nano|battle|warzone',
        'vlsi': 'vlsi',
        'matlab': 'matlab',
        'circuit-design': 'circuit',
        'mobile-photography': 'photo|frame ?& ?focus'
      },
      trimesterColumns: ['trimester'],
      idColumns: ['student id']
    }
    */
  ]
};

/**
 * Competition IDs (internal keys). MUST match the ids in js/config.js (`npm test` checks this).
 * Official titles live in js/config.js; 'circuit-design' is the Circuit Solving competition.
 */
var COMPETITION_IDS = [
  'soccer-bot',
  'line-following',
  'matlab',
  'vlsi',
  'nano-battlebot',
  'mobile-photography',
  'circuit-design'
];

var TRIMESTER_COUNT = 12;

/** How COMPETITION_TABLE rows are recognised: each segment's official title or category name. */
var SEGMENT_NAME_PATTERNS = {
  'soccer-bot': /rob ?kicks|soccer/i,
  'line-following': /line ?follow/i,
  'nano-battlebot': /nano|battle ?bot|warzone/i,
  'vlsi': /vlsi/i,
  'matlab': /matlab|simulate/i,
  'circuit-design': /circuit/i,
  'mobile-photography': /photo|frame ?(&|and) ?focus/i
};
var CACHE_KEY = 'eee-day-stats-v1';
/** A "total" above this is almost certainly the wrong cell (a phone number or student ID), so it is refused. */
var MAX_TOTAL = 100000;

/* ===================================================================== *
 *  2. WEB APP ENTRY POINT
 * ===================================================================== */

function doGet() {
  var cache = CacheService.getScriptCache();
  var hit = cache.get(CACHE_KEY);
  if (hit) return jsonOutput_(hit);

  // Serialise recomputation so a burst of visitors at cache expiry reads the sheets once.
  var lock = LockService.getScriptLock();
  var locked = lock.tryLock(10000);
  try {
    hit = cache.get(CACHE_KEY);
    if (hit) return jsonOutput_(hit);

    var body = JSON.stringify(computeStats_());
    cache.put(CACHE_KEY, body, CONFIG.CACHE_SECONDS);
    return jsonOutput_(body);
  } catch (err) {
    // Log the reason for the owner; tell the public nothing beyond "unavailable".
    console.error('Stats failed: ' + (err && err.message ? err.message : err));
    return jsonOutput_(JSON.stringify({ ok: false, error: 'unavailable' }));
  } finally {
    if (locked) lock.releaseLock();
  }
}

function jsonOutput_(text) {
  return ContentService.createTextOutput(text).setMimeType(ContentService.MimeType.JSON);
}

function computeStats_() {
  return toPublicPayload(collectStats_(function (msg) { console.warn(msg); }), new Date());
}

/** True once a real spreadsheet ID has replaced the placeholder. */
function isConnected_(spreadsheetId) {
  return typeof spreadsheetId === 'string' && spreadsheetId.trim() !== '' && !/^PASTE_/i.test(spreadsheetId.trim());
}

/**
 * Reads every connected source (+ the TOTAL_CELL, TRIMESTER_TABLE and COMPETITION_TABLE, if set).
 * Sources still holding the placeholder ID are skipped and reported as "not connected yet" (null), never as 0.
 */
function collectStats_(warn, info) {
  info = info || function () {};
  var all = CONFIG.SOURCES || [];
  var sources = all.filter(function (s) { return isConnected_(s.spreadsheetId); });
  all.forEach(function (s) {
    if (!isConnected_(s.spreadsheetId)) info('Source "' + s.name + '": not connected yet (spreadsheetId not set) - shown as "Not reported yet".');
  });
  var cell = CONFIG.TOTAL_CELL;
  var useCell = !!(cell && isConnected_(cell.spreadsheetId));
  var table = CONFIG.TRIMESTER_TABLE;
  var useTable = !!(table && isConnected_(table.spreadsheetId));
  var comps = CONFIG.COMPETITION_TABLE;
  var useComps = !!(comps && isConnected_(comps.spreadsheetId));
  if (!sources.length && !useCell && !useTable && !useComps) {
    throw new Error('Nothing is connected yet: set the spreadsheetId of TOTAL_CELL, TRIMESTER_TABLE, COMPETITION_TABLE and/or a source.');
  }
  var stats = buildStats(sources, readSheetRows_, warn, info);
  if (useCell) {
    stats.total = readTotalCell_(cell);
    info('Total registrations read from ' + cellLabel_(cell) + ': ' + stats.total);
  }

  // A broken summary table only costs its own section ("Not reported yet"); the headline total stays
  // online. Only when nothing at all could be read does the endpoint fail (never a bare 0).
  var failed = [], readOk = sources.length > 0 || useCell;
  if (useTable) {
    try {
      stats.trimesters = readTrimesterTable_(table);
      readOk = true;
      info('Trimester counts (1st..12th) read from ' + tableLabel_(table) + ': ' + stats.trimesters.join(', '));
    } catch (err) { failed.push([err, 'the trimester chart is']); }
  }
  if (useComps) {
    try {
      var counts = readCompetitionTable_(comps);
      Object.keys(counts).forEach(function (id) { stats.competitions[id] = counts[id]; });
      if (!useCell) stats.total = null; // no TOTAL_CELL: the total becomes the sum of all segment counts
      readOk = true;
      info('Segment counts read from ' + tableLabel_(comps) + ': ' + JSON.stringify(counts));
    } catch (err) { failed.push([err, 'the segment counts are']); }
  }
  if (failed.length && !readOk) throw failed[0][0];
  failed.forEach(function (f) {
    warn((f[0] && f[0].message ? f[0].message : String(f[0])) + ' - ' + f[1] + ' not published until this is fixed.');
  });
  return stats;
}

function cellLabel_(cell) {
  return "'" + (cell.sheetName || '(first tab)') + "'!" + String(cell.cell || '').trim();
}

function tableLabel_(table) {
  return "'" + (table.sheetName || '(first tab)') + "'!" + String(table.range || '').trim();
}

function openTab_(spreadsheetId, sheetName, where) {
  var ss = SpreadsheetApp.openById(String(spreadsheetId).trim());
  var sheet = sheetName ? ss.getSheetByName(sheetName) : ss.getSheets()[0];
  if (!sheet) throw new Error(where + ': no tab with that name.');
  return sheet;
}

/** Reads the TRIMESTER_TABLE area and returns its 12 counts (1st..12th). */
function readTrimesterTable_(table) {
  var where = 'TRIMESTER_TABLE ' + tableLabel_(table);
  var address = String(table.range || '').trim();
  if (!/^[A-Z]{1,3}([1-9][0-9]*)?:[A-Z]{1,3}([1-9][0-9]*)?$/i.test(address)) {
    throw new Error(where + ': `range` must look like L:M or L1:M40.');
  }
  var sheet = openTab_(table.spreadsheetId, table.sheetName, where);
  return parseTrimesterTable(sheet.getRange(address).getValues(), where);
}

/**
 * The values of the TRIMESTER_TABLE area -> [count of 1st, ..., count of 12th].
 * Finds the first cell reading "Trimester" that has a column to its right; the 12 rows below it
 * must be the 1st to 12th trimester, in order, each with a whole-number count (empty = 0).
 * Anything else in the area is ignored. Error messages never repeat a cell's content.
 */
function parseTrimesterTable(rows, where) {
  where = where || 'TRIMESTER_TABLE';
  rows = Array.isArray(rows) ? rows : [];
  var hr = -1, hc = -1;
  for (var r = 0; r < rows.length && hr < 0; r++) {
    var row = Array.isArray(rows[r]) ? rows[r] : [];
    for (var c = 0; c + 1 < row.length; c++) {
      if (/^trimesters?$/i.test(String(row[c]).trim())) { hr = r; hc = c; break; }
    }
  }
  if (hr < 0) throw new Error(where + ': no "Trimester" header cell (with the counts in the column to its right) was found.');

  var counts = [];
  for (var i = 0; i < TRIMESTER_COUNT; i++) {
    var line = rows[hr + 1 + i], name = ordinal_(i + 1);
    if (!Array.isArray(line) || parseTrimester(line[hc]) !== i + 1) {
      throw new Error(where + ': row ' + (i + 1) + ' under the "Trimester" header must be the ' + name +
        ' trimester (the table needs 1st to 12th, in order).');
    }
    var value = line[hc + 1];
    counts.push(isEmpty_(value) ? 0 : parseTotalCell(value, where + ', ' + name + ' trimester count'));
  }
  return counts;
}

/** Reads the COMPETITION_TABLE area and returns { competitionId: count } for the segments it lists. */
function readCompetitionTable_(table) {
  var where = 'COMPETITION_TABLE ' + tableLabel_(table);
  var address = String(table.range || '').trim();
  if (!/^[A-Z]{1,3}([1-9][0-9]*)?:[A-Z]{1,3}([1-9][0-9]*)?$/i.test(address)) {
    throw new Error(where + ': `range` must look like I:J or I1:J40.');
  }
  var sheet = openTab_(table.spreadsheetId, table.sheetName, where);
  return parseCompetitionTable(sheet.getRange(address).getValues(), where);
}

/**
 * The values of the COMPETITION_TABLE area -> { competitionId: count }.
 * Finds the first cell reading "Segment" (or "Competition") that has a column to its right; every
 * row below it, up to the first empty row or a "Total" row, must name exactly one of the seven
 * segments (each at most once) and hold a whole-number count (empty = 0).
 * Error messages never repeat a cell's content.
 */
function parseCompetitionTable(rows, where) {
  where = where || 'COMPETITION_TABLE';
  rows = Array.isArray(rows) ? rows : [];
  var hr = -1, hc = -1;
  for (var r = 0; r < rows.length && hr < 0; r++) {
    var row = Array.isArray(rows[r]) ? rows[r] : [];
    for (var c = 0; c + 1 < row.length; c++) {
      if (/^(segments?|competitions?)$/i.test(String(row[c]).trim())) { hr = r; hc = c; break; }
    }
  }
  if (hr < 0) throw new Error(where + ': no "Segment" header cell (with the counts in the column to its right) was found.');

  var counts = {}, n = 0;
  for (var i = hr + 1; i < rows.length; i++) {
    var line = Array.isArray(rows[i]) ? rows[i] : [];
    var label = isEmpty_(line[hc]) ? '' : String(line[hc]).trim();
    if (!label || /^(grand )?totals?$/i.test(label)) break;
    n++;
    var ids = COMPETITION_IDS.filter(function (id) { return SEGMENT_NAME_PATTERNS[id].test(label); });
    if (ids.length !== 1) {
      throw new Error(where + ': row ' + n + ' under the "Segment" header ' +
        (ids.length ? 'matches more than one segment' : 'is not one of the seven segment names') + '.');
    }
    if (Object.prototype.hasOwnProperty.call(counts, ids[0])) {
      throw new Error(where + ': row ' + n + ' under the "Segment" header repeats a segment that is already listed.');
    }
    var value = line[hc + 1];
    counts[ids[0]] = isEmpty_(value) ? 0 : parseTotalCell(value, where + ', count in row ' + n);
  }
  if (!n) throw new Error(where + ': there are no rows under the "Segment" header.');
  return counts;
}

function ordinal_(n) {
  var s = ['th', 'st', 'nd', 'rd'], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

/** Reads the single TOTAL_CELL and returns it as a whole number. */
function readTotalCell_(cell) {
  var where = 'TOTAL_CELL ' + cellLabel_(cell);
  var address = String(cell.cell || '').trim();
  if (!/^[A-Z]{1,3}[1-9][0-9]*$/i.test(address)) throw new Error(where + ': `cell` must be one cell address, like I8.');
  var sheet = openTab_(cell.spreadsheetId, cell.sheetName, where);
  return parseTotalCell(sheet.getRange(address).getValue(), where);
}

/**
 * The total cell's value -> a whole number from 0 to MAX_TOTAL. Anything else is an error whose
 * message never repeats the cell's content (it could be personal data if the wrong cell is set).
 */
function parseTotalCell(value, where) {
  where = where || 'TOTAL_CELL';
  var n = null;
  if (typeof value === 'number') n = value;
  else if (typeof value === 'string' && /^\s*\d{1,3}(,?\d{3})*\s*$/.test(value)) n = parseInt(value.replace(/[\s,]/g, ''), 10);
  if (value === '' || value === null || value === undefined) throw new Error(where + ' is empty.');
  if (n === null || !isFinite(n) || n < 0 || n % 1 !== 0) throw new Error(where + ' does not contain a whole number.');
  if (n > MAX_TOTAL) throw new Error(where + ' holds a number above ' + MAX_TOTAL + ' - is it the right cell?');
  return n;
}

function readSheetRows_(source) {
  if (!isConnected_(source.spreadsheetId)) {
    throw new Error('Source "' + source.name + '": spreadsheetId is not set.');
  }
  var ss = SpreadsheetApp.openById(source.spreadsheetId);
  var sheet = source.sheetName ? ss.getSheetByName(source.sheetName) : ss.getSheets()[0];
  if (!sheet) throw new Error('Source "' + source.name + '": tab "' + source.sheetName + '" not found.');
  return sheet.getDataRange().getValues();
}

/**
 * Run this from the Apps Script editor (select debugRun -> Run). The first run asks you
 * to authorise spreadsheet access (the script only ever reads). It logs - without any personal data -
 * which columns each source matched and the resulting totals, so you can verify the setup.
 */
function debugRun() {
  var stats = collectStats_(function (msg) {
    Logger.log('WARNING: ' + msg);
  }, function (msg) {
    Logger.log(msg);
  });
  Logger.log('The website will receive:\n' + JSON.stringify(toPublicPayload(stats, new Date()), null, 2));
}

/**
 * SECURITY BOUNDARY - the only object that ever leaves this script.
 * It is rebuilt field by field from whole numbers, so even if buildStats() is edited later
 * and accidentally carries sheet text, nothing but these counts can reach the public.
 */
function toPublicPayload(stats, now) {
  stats = stats || {};
  var competitions = {}, sum = 0;
  COMPETITION_IDS.forEach(function (id) {
    var v = toCountOrNull_(stats.competitions && stats.competitions[id]); // null = not connected yet
    competitions[id] = v;
    if (v !== null) sum += v;
  });
  var trimesters = null; // null = no trimester column connected yet
  if (Array.isArray(stats.trimesters)) {
    trimesters = [];
    for (var i = 0; i < TRIMESTER_COUNT; i++) trimesters.push(toCount_(stats.trimesters[i]));
  }
  var total = toCountOrNull_(stats.total);
  if (total === null || total > MAX_TOTAL) total = sum;
  return {
    ok: true,
    version: 1,
    total: total,
    trimesters: trimesters,
    competitions: competitions,
    updatedAt: (now instanceof Date ? now : new Date()).toISOString()
  };
}

function toCount_(v) {
  return typeof v === 'number' && isFinite(v) && v >= 0 ? Math.floor(v) : 0;
}

function toCountOrNull_(v) {
  return typeof v === 'number' && isFinite(v) && v >= 0 ? Math.floor(v) : null;
}

/* ===================================================================== *
 *  3. AGGREGATION - pure functions (unit-tested in tests/aggregate.test.js)
 * ===================================================================== */

var ORDINAL_WORDS = {
  first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6,
  seventh: 7, eighth: 8, ninth: 9, tenth: 10, eleventh: 11, twelfth: 12,
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6,
  seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12
};

/** "7", 7, "7th", "Trimester 7", "seventh" -> 7. Anything else (or out of 1-12) -> null. */
function parseTrimester(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') {
    return value % 1 === 0 && value >= 1 && value <= TRIMESTER_COUNT ? value : null;
  }
  if (typeof value !== 'string') return null; // Dates etc. (Sheets auto-converted "1/2")
  var s = value.trim().toLowerCase();
  var digits = s.match(/\d+/);
  if (digits) {
    var n = parseInt(digits[0], 10);
    return n >= 1 && n <= TRIMESTER_COUNT ? n : null;
  }
  var words = s.match(/[a-z]+/g) || [];
  for (var i = 0; i < words.length; i++) {
    if (Object.prototype.hasOwnProperty.call(ORDINAL_WORDS, words[i])) return ORDINAL_WORDS[words[i]];
  }
  return null;
}

function isEmpty_(cell) {
  return cell === null || cell === undefined || String(cell).trim() === '';
}

function toRegExp_(pattern, sourceName) {
  try {
    return new RegExp(pattern, 'i');
  } catch (e) {
    throw new Error('Source "' + sourceName + '": invalid regex "' + pattern + '".');
  }
}

/** Indices (ascending) of every header matching any of the patterns. */
function findColumns(headers, patterns, sourceName) {
  var found = {};
  (patterns || []).forEach(function (p) {
    var re = toRegExp_(p, sourceName);
    headers.forEach(function (h, idx) {
      if (re.test(String(h).trim())) found[idx] = true;
    });
  });
  return Object.keys(found).map(Number).sort(function (a, b) { return a - b; });
}

function normaliseId_(cell) {
  return String(cell).toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Turns raw sheet rows into the public statistics object.
 *
 * @param {Array<Object>} sources  CONFIG.SOURCES
 * @param {function(Object): Array<Array>} readRows  returns [headerRow, ...dataRows] for a source
 * @param {function(string)=} warn  receives configuration warnings (never row data)
 * @param {function(string)=} info  receives per-source diagnostics (header names + counts only)
 */
function buildStats(sources, readRows, warn, info) {
  warn = warn || function () {};
  info = info || function () {};

  var competitions = {};
  COMPETITION_IDS.forEach(function (id) { competitions[id] = 0; });
  var trimesters = [];
  for (var t = 0; t < TRIMESTER_COUNT; t++) trimesters.push(0);
  var seenStudents = {}; // normalised student ID -> true, shared across all sources
  var covered = {}; // competition id -> true once a connected source reports it
  var anyTrimesterColumn = false;

  (sources || []).forEach(function (source) {
    var name = source.name || source.competition || 'unnamed source';

    if (source.competition && COMPETITION_IDS.indexOf(source.competition) === -1) {
      throw new Error('Source "' + name + '": unknown competition id "' + source.competition + '".');
    }
    var matchers = null;
    if (source.competitionMatchers) {
      matchers = Object.keys(source.competitionMatchers).map(function (id) {
        if (COMPETITION_IDS.indexOf(id) === -1) {
          throw new Error('Source "' + name + '": unknown competition id "' + id + '".');
        }
        return { id: id, re: toRegExp_(source.competitionMatchers[id], name) };
      });
    }
    if (!source.competition && !(matchers && source.competitionColumn)) {
      throw new Error('Source "' + name + '": set `competition`, or `competitionColumn` + `competitionMatchers`.');
    }
    // A connected source reports its competition(s), even with no rows yet (a true 0).
    if (source.competition) covered[source.competition] = true;
    else matchers.forEach(function (m) { covered[m.id] = true; });

    var rows = readRows(source) || [];
    if (rows.length < 1) {
      warn('Source "' + name + '": sheet is empty.');
      return;
    }
    var headers = rows[0].map(function (h) { return String(h).trim(); });

    var trimCols = findColumns(headers, source.trimesterColumns, name);
    var idCols = findColumns(headers, source.idColumns, name);
    var useIds = idCols.length > 0 && idCols.length === trimCols.length;
    var compCol = -1;
    if (source.competitionColumn) {
      var cc = findColumns(headers, [source.competitionColumn], name);
      if (cc.length === 0) throw new Error('Source "' + name + '": competition column not found.');
      compCol = cc[0];
    }
    var reqCol = -1;
    if (source.requiredColumn) {
      var rc = findColumns(headers, [source.requiredColumn], name);
      if (rc.length === 0) warn('Source "' + name + '": requiredColumn matched no header.');
      else reqCol = rc[0];
    }

    if (trimCols.length > 0) anyTrimesterColumn = true;
    if (trimCols.length === 0) warn('Source "' + name + '": no trimester column matched - trimester chart will miss these students.');
    if (idCols.length > 0 && !useIds) {
      warn('Source "' + name + '": ' + idCols.length + ' ID columns vs ' + trimCols.length + ' trimester columns - ID de-duplication is OFF for this source.');
    }

    var registrations = 0;
    var students = 0;

    for (var r = 1; r < rows.length; r++) {
      var row = rows[r];
      if (!row || row.every(isEmpty_)) continue;
      if (reqCol >= 0 && isEmpty_(row[reqCol])) continue;

      var ids;
      if (source.competition) {
        ids = [source.competition];
      } else {
        var cell = String(row[compCol] === undefined ? '' : row[compCol]);
        ids = matchers.filter(function (m) { return m.re.test(cell); }).map(function (m) { return m.id; });
      }
      if (ids.length === 0) continue;

      ids.forEach(function (id) { competitions[id]++; });
      registrations += ids.length;

      // Students on this row (one per trimester column), counted once however many
      // competitions the row covers.
      for (var i = 0; i < trimCols.length; i++) {
        var tri = parseTrimester(row[trimCols[i]]);
        if (tri === null) continue;
        if (useIds) {
          var rawId = row[idCols[i]];
          if (!isEmpty_(rawId)) {
            var key = normaliseId_(rawId);
            if (key) {
              if (seenStudents[key]) continue;
              seenStudents[key] = true;
            }
          }
        }
        trimesters[tri - 1]++;
        students++;
      }
    }
    info('Source "' + name + '": matched trimester columns [' + trimCols.map(function (i) { return headers[i]; }).join(' | ') +
      ']; ' + registrations + ' registrations, ' + students + ' students counted.');
  });

  // Competitions no connected source reports are null ("not reported yet"), never a misleading 0;
  // likewise the trimester chart when no source has a trimester column.
  var total = 0;
  COMPETITION_IDS.forEach(function (id) {
    if (covered[id]) total += competitions[id];
    else competitions[id] = null;
  });

  return { ok: true, version: 1, total: total, trimesters: anyTrimesterColumn ? trimesters : null, competitions: competitions };
}

// Lets the unit tests `require` this file. Apps Script's V8 runtime has no `module`, so this is a no-op there.
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    CONFIG: CONFIG,
    COMPETITION_IDS: COMPETITION_IDS,
    parseTrimester: parseTrimester,
    findColumns: findColumns,
    buildStats: buildStats,
    parseTotalCell: parseTotalCell,
    parseTrimesterTable: parseTrimesterTable,
    parseCompetitionTable: parseCompetitionTable,
    toPublicPayload: toPublicPayload
  };
}
