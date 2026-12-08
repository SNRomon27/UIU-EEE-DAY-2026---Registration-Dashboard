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
 *     total: 123,                              // sum of all competition counts
 *     trimesters: [n1, n2, ... n12],           // students per trimester (1st..12th)
 *     competitions: { "soccer-bot": 12, ... } }// registrations (teams or people) per competition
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
var CACHE_KEY = 'eee-day-stats-v1';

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
  var stats = buildStats(CONFIG.SOURCES, readSheetRows_, function (msg) {
    console.warn(msg);
  });
  return toPublicPayload(stats, new Date());
}

function readSheetRows_(source) {
  if (!source.spreadsheetId || /^PASTE_/i.test(source.spreadsheetId)) {
    throw new Error('Source "' + source.name + '": spreadsheetId is not set.');
  }
  var ss = SpreadsheetApp.openById(source.spreadsheetId);
  var sheet = source.sheetName ? ss.getSheetByName(source.sheetName) : ss.getSheets()[0];
  if (!sheet) throw new Error('Source "' + source.name + '": tab "' + source.sheetName + '" not found.');
  return sheet.getDataRange().getValues();
}

/**
 * Run this from the Apps Script editor (select debugRun -> Run). The first run asks you
 * to authorise read-only access to your spreadsheets. It logs - without any personal data -
 * which columns each source matched and the resulting totals, so you can verify the setup.
 */
function debugRun() {
  var stats = buildStats(CONFIG.SOURCES, readSheetRows_, function (msg) {
    Logger.log('WARNING: ' + msg);
  }, function (msg) {
    Logger.log(msg);
  });
  Logger.log(JSON.stringify(stats, null, 2));
}

/**
 * SECURITY BOUNDARY - the only object that ever leaves this script.
 * It is rebuilt field by field from whole numbers, so even if buildStats() is edited later
 * and accidentally carries sheet text, nothing but these counts can reach the public.
 */
function toPublicPayload(stats, now) {
  stats = stats || {};
  var competitions = {};
  COMPETITION_IDS.forEach(function (id) {
    competitions[id] = toCount_(stats.competitions && stats.competitions[id]);
  });
  var trimesters = [];
  for (var i = 0; i < TRIMESTER_COUNT; i++) {
    trimesters.push(toCount_(stats.trimesters && stats.trimesters[i]));
  }
  var total = 0;
  COMPETITION_IDS.forEach(function (id) { total += competitions[id]; });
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

  var total = 0;
  COMPETITION_IDS.forEach(function (id) { total += competitions[id]; });

  return { ok: true, version: 1, total: total, trimesters: trimesters, competitions: competitions };
}

// Lets the unit tests `require` this file. Apps Script's V8 runtime has no `module`, so this is a no-op there.
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    CONFIG: CONFIG,
    COMPETITION_IDS: COMPETITION_IDS,
    parseTrimester: parseTrimester,
    findColumns: findColumns,
    buildStats: buildStats,
    toPublicPayload: toPublicPayload
  };
}
