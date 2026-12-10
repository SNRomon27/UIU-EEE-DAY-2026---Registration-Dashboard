// Run with: npm test   (node --test tests/*.test.js)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
// Code.gs is plain JS; load it as a CommonJS module the way the tests expect.
const gs = require(path.join(root, 'apps-script', 'Code.gs'));
const { parseTrimester, findColumns, buildStats, toPublicPayload, parseTotalCell, parseTrimesterTable, parseCompetitionTable, COMPETITION_IDS } = gs;

const sheet = (name, rows) => ({ name, rows });
const reader = (map) => (source) => map[source.name];

test('parseTrimester understands the ways people type a trimester', () => {
  assert.equal(parseTrimester(7), 7);
  assert.equal(parseTrimester('7'), 7);
  assert.equal(parseTrimester('7th'), 7);
  assert.equal(parseTrimester('  Trimester 12 '), 12);
  assert.equal(parseTrimester('1st trimester'), 1);
  assert.equal(parseTrimester('Third'), 3);
  assert.equal(parseTrimester('eleventh'), 11);
});

test('parseTrimester rejects junk instead of guessing', () => {
  for (const v of ['', null, undefined, 0, 13, 2.5, '13', '0', 'Spring 2025', '011234567', 'n/a', new Date()]) {
    assert.equal(parseTrimester(v), null, `expected null for ${String(v)}`);
  }
});

test('findColumns matches case-insensitively and returns ascending indices', () => {
  const headers = ['Timestamp', 'Member 2 TRIMESTER', 'Name', 'Member 1 Trimester'];
  assert.deepEqual(findColumns(headers, ['trimester']), [1, 3]);
  assert.deepEqual(findColumns(headers, ['^name$']), [2]);
  assert.deepEqual(findColumns(headers, ['nope']), []);
});

test('one sheet per competition: counts teams and every member by trimester', () => {
  const sources = [
    { name: 'bot', competition: 'soccer-bot', trimesterColumns: ['trimester'] },
    { name: 'matlab', competition: 'matlab', trimesterColumns: ['trimester'] }
  ];
  const data = {
    bot: [
      ['Timestamp', 'Team', 'Member 1 Trimester', 'Member 2 Trimester', 'Member 3 Trimester'],
      ['t', 'A', '3rd', '3rd', '5'],
      ['t', 'B', '12', '12', ''], // team of two
      ['', '', '', '', ''] // blank row is ignored
    ],
    matlab: [
      ['Timestamp', 'Name', 'Trimester'],
      ['t', 'x', 'Trimester 1'],
      ['t', 'y', '1st'],
      ['t', 'z', 'bogus'] // registration counts, but no trimester to chart
    ]
  };
  const s = buildStats(sources, reader(data));
  assert.equal(s.competitions['soccer-bot'], 2);
  assert.equal(s.competitions.matlab, 3);
  assert.equal(s.total, 5);
  assert.equal(s.trimesters.length, 12);
  assert.equal(s.trimesters[0], 2); // 1st
  assert.equal(s.trimesters[2], 2); // 3rd
  assert.equal(s.trimesters[4], 1); // 5th
  assert.equal(s.trimesters[11], 2); // 12th
  assert.equal(s.trimesters.reduce((a, b) => a + b, 0), 7);
  assert.equal(s.competitions.vlsi, null); // no connected source: "not reported yet", never a misleading 0
});

test('every competition id is always present; unconnected ones are null, not 0', () => {
  const s = buildStats([], () => []);
  assert.deepEqual(Object.keys(s.competitions).sort(), [...COMPETITION_IDS].sort());
  assert.ok(Object.values(s.competitions).every((v) => v === null));
  assert.equal(s.total, 0);
  assert.equal(s.trimesters, null); // no trimester column connected
});

test('a connected sheet with no rows yet reports a true 0', () => {
  const s = buildStats([{ name: 'm', competition: 'matlab', trimesterColumns: ['trimester'] }], () => [['Name', 'Trimester']]);
  assert.equal(s.competitions.matlab, 0);
  assert.deepEqual(s.trimesters, new Array(12).fill(0));
});

test('student IDs de-duplicate people across competitions when configured', () => {
  const sources = [
    { name: 'a', competition: 'vlsi', trimesterColumns: ['trimester'], idColumns: ['student id'] },
    { name: 'b', competition: 'circuit-design', trimesterColumns: ['trimester'], idColumns: ['student id'] }
  ];
  const data = {
    a: [['Student ID', 'Trimester'], ['011-221-001', '4'], ['011221002', '6']],
    b: [['Student ID', 'Trimester'], ['011221001', '4'], ['011221003', '6']] // 001 repeats (different punctuation)
  };
  const s = buildStats(sources, reader(data));
  assert.equal(s.total, 4); // 4 registrations
  assert.equal(s.trimesters[3], 1); // student 001 counted once
  assert.equal(s.trimesters[5], 2);
});

test('mismatched ID/trimester column counts switch de-duplication off and warn', () => {
  const warnings = [];
  const sources = [{ name: 'a', competition: 'vlsi', trimesterColumns: ['trimester'], idColumns: ['student id'] }];
  const data = { a: [['Student ID', 'M1 Trimester', 'M2 Trimester'], ['1', '2', '2'], ['1', '2', '2']] };
  const s = buildStats(sources, reader(data), (m) => warnings.push(m));
  assert.equal(s.trimesters[1], 4);
  assert.equal(warnings.length, 1);
});

test('combined sheet: a multi-select cell counts once per competition, students once per row', () => {
  const sources = [{
    name: 'all',
    competitionColumn: 'competition',
    competitionMatchers: { matlab: 'matlab', vlsi: 'vlsi', 'mobile-photography': 'photo' },
    trimesterColumns: ['trimester']
  }];
  const data = {
    all: [
      ['Competition', 'Trimester'],
      ['MATLAB, VLSI Design', '5'],
      ['Mobile Photography', '5'],
      ['Chess', '9'] // matches nothing: ignored entirely
    ]
  };
  const s = buildStats(sources, reader(data));
  assert.equal(s.competitions.matlab, 1);
  assert.equal(s.competitions.vlsi, 1);
  assert.equal(s.competitions['mobile-photography'], 1);
  assert.equal(s.total, 3);
  assert.equal(s.trimesters[4], 2); // two rows -> two students, not three
  assert.equal(s.trimesters[8], 0);
});

test('requiredColumn skips rows that are only helper formulas', () => {
  const sources = [{ name: 'a', competition: 'matlab', trimesterColumns: ['trimester'], requiredColumn: '^name$' }];
  const data = { a: [['Name', 'Trimester', 'Helper'], ['Ann', '2', 1], ['', '', 1]] };
  assert.equal(buildStats(sources, reader(data)).competitions.matlab, 1);
});

test('misconfiguration fails loudly rather than reporting silent zeros', () => {
  assert.throws(() => buildStats([{ name: 'x', competition: 'chess' }], () => []), /unknown competition/);
  assert.throws(() => buildStats([{ name: 'x' }], () => []), /set `competition`/);
  assert.throws(
    () => buildStats([{ name: 'x', competition: 'matlab', trimesterColumns: ['('] }], () => [['a']]),
    /invalid regex/
  );
});

test('output never carries row data', () => {
  const sources = [{ name: 'a', competition: 'matlab', trimesterColumns: ['trimester'] }];
  const data = { a: [['Name', 'Email', 'Trimester'], ['Secret Person', 'secret@example.com', '4']] };
  const json = JSON.stringify(buildStats(sources, reader(data)));
  assert.ok(!/secret/i.test(json));
  assert.deepEqual(Object.keys(JSON.parse(json)).sort(), ['competitions', 'ok', 'total', 'trimesters', 'version']);
});

test('competition ids in js/config.js match apps-script/Code.gs', () => {
  const sandbox = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(root, 'js', 'config.js'), 'utf8'), sandbox);
  // config.js ran in a separate vm realm; Array.from copies into this realm so deepEqual's prototype check passes.
  const ids = Array.from(sandbox.window.DASHBOARD_CONFIG.COMPETITIONS, (c) => c.id);
  assert.deepEqual(ids.sort(), [...COMPETITION_IDS].sort());
  for (const c of sandbox.window.DASHBOARD_CONFIG.COMPETITIONS) {
    assert.ok(['teams', 'participants'].includes(c.unit), `${c.id}: unit`);
    assert.ok(c.title && c.name, `${c.id}: needs an official title and a category name`);
  }
  // Every source shipped in the template points at a real competition.
  for (const s of gs.CONFIG.SOURCES) assert.ok(COMPETITION_IDS.includes(s.competition), s.name);
});

// ---------------------------------------------------------------------------
// Web-app entry point (doGet), run against mocks of the Apps Script services.
// ---------------------------------------------------------------------------
function loadScript({ rows, cells = {}, tables = {}, cacheStore = {}, lockOk = true }) {
  const calls = { opens: 0, puts: [], released: 0, logs: [], warns: [], ranges: [], dataRanges: 0 };
  // `cells` maps "Tab!A1" -> value, for the TOTAL_CELL; `tables` maps "Tab!L:M" -> rows, for the TRIMESTER_TABLE.
  const sheetFor = (tab) => ({
    getDataRange: () => { calls.dataRanges++; return { getValues: () => rows }; },
    getRange: (a) => { calls.ranges.push(tab + '!' + a); return { getValue: () => cells[tab + '!' + a], getValues: () => tables[tab + '!' + a] }; }
  });
  const hasTab = (tab) => Object.keys(cells).concat(Object.keys(tables)).some((k) => k.startsWith(tab + '!'));
  const sandbox = {
    console: { error: (m) => calls.logs.push(String(m)), warn: (m) => calls.warns.push(String(m)), log: () => {} },
    CacheService: { getScriptCache: () => ({ get: (k) => cacheStore[k] || null, put: (k, v, ttl) => { cacheStore[k] = v; calls.puts.push([k, ttl]); } }) },
    LockService: { getScriptLock: () => ({ tryLock: () => lockOk, releaseLock: () => { calls.released++; } }) },
    ContentService: { MimeType: { JSON: 'JSON' }, createTextOutput: (t) => ({ text: t, setMimeType(m) { this.mime = m; return this; } }) },
    SpreadsheetApp: {
      openById: (id) => { calls.opens++; if (id === 'BOOM') throw new Error('No access to BOOM'); return { getSheets: () => [sheetFor('(first tab)')], getSheetByName: (n) => (hasTab(n) ? sheetFor(n) : null) }; }
    }
  };
  vm.createContext(sandbox);
  // `var`/function declarations in Code.gs become globals on the sandbox, like in Apps Script.
  vm.runInContext(fs.readFileSync(path.join(root, 'apps-script', 'Code.gs'), 'utf8'), sandbox);
  vm.runInContext("CONFIG.SOURCES = [{ name: 'm', spreadsheetId: 'REAL_ID', competition: 'matlab', trimesterColumns: ['trimester'] }];", sandbox);
  return { sandbox, calls };
}

test('doGet returns aggregate JSON only and caches it for CACHE_SECONDS', () => {
  const rows = [['Name', 'Email', 'Trimester'], ['Secret Person', 'secret@example.com', '4']];
  const { sandbox, calls } = loadScript({ rows });
  const out = sandbox.doGet();
  assert.equal(out.mime, 'JSON');
  const body = JSON.parse(out.text);
  assert.equal(body.ok, true);
  assert.equal(body.competitions.matlab, 1);
  assert.equal(body.trimesters[3], 1);
  assert.ok(!/secret|example\.com/i.test(out.text), 'no personal data in the public response');
  assert.match(body.updatedAt, /^\d{4}-\d\d-\d\dT/);
  assert.deepEqual(calls.puts[0], ['eee-day-stats-v1', 20]);
  assert.equal(calls.released, 1, 'lock released');

  sandbox.doGet(); // second visitor within the window
  assert.equal(calls.opens, 1, 'sheet is read once, then served from cache');
});

test('doGet hides internal errors from the public and does not cache failures', () => {
  const { sandbox, calls } = loadScript({ rows: [] });
  sandbox.CONFIG.SOURCES[0].spreadsheetId = 'BOOM';
  const out = sandbox.doGet();
  assert.deepEqual(JSON.parse(out.text), { ok: false, error: 'unavailable' });
  assert.ok(calls.logs.some((l) => l.includes('No access to BOOM')), 'reason is logged for the owner');
  assert.equal(calls.puts.length, 0, 'errors are not cached');
  assert.equal(calls.released, 1);
});

test('doGet refuses to run when nothing is connected (placeholder IDs everywhere)', () => {
  const { sandbox, calls } = loadScript({ rows: [] });
  sandbox.CONFIG.SOURCES[0].spreadsheetId = 'PASTE_SPREADSHEET_ID_HERE';
  assert.equal(JSON.parse(sandbox.doGet().text).ok, false);
  assert.equal(calls.opens, 0);
});

test('TOTAL_CELL alone: the total comes from that one cell; nothing else is read', () => {
  const { sandbox, calls } = loadScript({ rows: [['Secret Person', 'secret@example.com']], cells: { 'Final Registration!I8': 216 } });
  sandbox.CONFIG.SOURCES = [{ name: 'm', spreadsheetId: 'PASTE_SPREADSHEET_ID_HERE', competition: 'matlab', trimesterColumns: ['trimester'] }];
  sandbox.CONFIG.TOTAL_CELL = { spreadsheetId: 'SHEET_WITH_TOTAL', sheetName: 'Final Registration', cell: 'I8' };
  const out = sandbox.doGet();
  const body = JSON.parse(out.text);
  assert.equal(body.ok, true);
  assert.equal(body.total, 216);
  assert.equal(body.trimesters, null);
  assert.ok(Object.values(body.competitions).every((v) => v === null), 'unconnected competitions are null');
  assert.deepEqual(calls.ranges, ['Final Registration!I8']);
  assert.equal(calls.dataRanges, 0, 'no whole-sheet read');
  assert.ok(!/secret/i.test(out.text));
});

test('TOTAL_CELL overrides the summed total; connected competitions still count', () => {
  const rows = [['Name', 'Trimester'], ['a', '4'], ['b', '5']];
  const { sandbox } = loadScript({ rows, cells: { 'Final Registration!I8': '1,204' } });
  sandbox.CONFIG.TOTAL_CELL = { spreadsheetId: 'SHEET_WITH_TOTAL', sheetName: 'Final Registration', cell: ' I8 ' };
  const body = JSON.parse(sandbox.doGet().text);
  assert.equal(body.total, 1204);
  assert.equal(body.competitions.matlab, 2);
  assert.equal(body.competitions.vlsi, null);
  assert.equal(body.trimesters[3], 1);
});

test('a TOTAL_CELL that is not a count fails loudly without echoing the cell', () => {
  const { sandbox, calls } = loadScript({ rows: [], cells: { 'Final Registration!I8': 'Secret Person' } });
  sandbox.CONFIG.SOURCES = [];
  sandbox.CONFIG.TOTAL_CELL = { spreadsheetId: 'SHEET_WITH_TOTAL', sheetName: 'Final Registration', cell: 'I8' };
  assert.deepEqual(JSON.parse(sandbox.doGet().text), { ok: false, error: 'unavailable' });
  assert.ok(calls.logs.some((l) => /I8 does not contain a whole number/.test(l)), calls.logs.join('\n'));
  assert.ok(!calls.logs.some((l) => /secret/i.test(l)), 'cell content is never logged');
  assert.equal(calls.puts.length, 0);

  sandbox.CONFIG.TOTAL_CELL.sheetName = 'Wrong tab';
  sandbox.doGet();
  assert.ok(calls.logs.some((l) => /Wrong tab'!I8: no tab with that name/.test(l)));
  sandbox.CONFIG.TOTAL_CELL.cell = 'I8:I20';
  sandbox.doGet();
  assert.ok(calls.logs.some((l) => /must be one cell address/.test(l)));
});

test('parseTotalCell accepts whole-number counts only', () => {
  assert.equal(parseTotalCell(216), 216);
  assert.equal(parseTotalCell(0), 0);
  assert.equal(parseTotalCell(' 87 '), 87);
  assert.equal(parseTotalCell('1,234'), 1234);
  assert.throws(() => parseTotalCell(''), /is empty/);
  assert.throws(() => parseTotalCell(null), /is empty/);
  for (const bad of [12.5, -3, NaN, 'Secret Person', '12 teams', new Date(), true]) {
    assert.throws(() => parseTotalCell(bad), (e) => /whole number/.test(e.message) && !/secret|teams/i.test(e.message), String(bad));
  }
  // a phone number or student ID in the wrong cell is refused, not published
  assert.throws(() => parseTotalCell(1712345678), /above 100000/);
  assert.throws(() => parseTotalCell('011221001'), /above 100000/);
});

test('doGet still works if the lock times out (does not release a lock it never held)', () => {
  const { sandbox, calls } = loadScript({ rows: [['Trimester'], ['2']], lockOk: false });
  assert.equal(JSON.parse(sandbox.doGet().text).ok, true);
  assert.equal(calls.released, 0);
});

test('toPublicPayload is an allowlist: only whole-number counts (or null) can leave the script', () => {
  const leaky = {
    ok: true,
    total: 999, // e.g. from TOTAL_CELL: kept
    trimesters: [1, 2.9, -4, 'Secret Person', null, 6, 7, 8, 9, 10, 11, 12, 13 /* 13th entry dropped */],
    competitions: { matlab: 3, vlsi: '017XXXXXXXX', 'soccer-bot': NaN, chess: 50 },
    rows: [['Secret Person', 'secret@example.com']],
    debug: 'secret@example.com'
  };
  const out = toPublicPayload(leaky, new Date('2026-12-08T12:00:00Z'));
  const json = JSON.stringify(out);
  assert.ok(!/secret|017X|chess/i.test(json), json);
  assert.deepEqual(Object.keys(out).sort(), ['competitions', 'ok', 'total', 'trimesters', 'updatedAt', 'version']);
  assert.deepEqual(Object.keys(out.competitions).sort(), [...COMPETITION_IDS].sort());
  assert.deepEqual(out.trimesters, [1, 2, 0, 0, 0, 6, 7, 8, 9, 10, 11, 12]);
  assert.equal(out.competitions.vlsi, null);
  assert.equal(out.competitions['soccer-bot'], null);
  assert.equal(out.competitions['line-following'], null);
  assert.equal(out.total, 999);
  assert.equal(out.updatedAt, '2026-12-08T12:00:00.000Z');

  // A non-count or absurd total falls back to the sum of the reported competitions.
  assert.equal(toPublicPayload({ total: 'Secret', competitions: { matlab: 3, vlsi: 4 } }).total, 7);
  assert.equal(toPublicPayload({ total: 1712345678, competitions: { matlab: 3 } }).total, 3);
  // Trimesters that are not a list are "not reported" (null), not invented zeros.
  assert.equal(toPublicPayload({ trimesters: 'Secret' }).trimesters, null);
});

// ---------------------------------------------------------------------------
// TRIMESTER_TABLE: a "Trimester | Count" summary table (1st..12th) on one tab.
// ---------------------------------------------------------------------------
const ORD = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th', '10th', '11th', '12th'];
const SAMPLE = [0, 3, 0, 0, 2, 1, 2, 1, 0, 2, 1, 0];
// What getRange('L:M').getValues() returns: blank rows above, the table, other content below.
const tableRows = (counts = SAMPLE, top = 2) => [
  ...Array.from({ length: top }, () => ['', '']),
  ['Trimester', 'Count'],
  ...ORD.map((o, i) => [o, counts[i]]),
  ['', ''],
  ['Secret Person', 'secret@example.com']
];

test('parseTrimesterTable finds the table wherever it sits and ignores everything else', () => {
  assert.deepEqual(parseTrimesterTable(tableRows()), SAMPLE);
  assert.deepEqual(parseTrimesterTable(tableRows(SAMPLE, 0)), SAMPLE);
  assert.deepEqual(parseTrimesterTable(tableRows(SAMPLE, 30)), SAMPLE);
  // header in the second column of a wider block, numbers typed as text, blanks read as 0
  const wide = [['x', 'Trimesters', 'Students'], ...ORD.map((o, i) => ['', i + 1, i === 4 ? '' : String(i)])];
  assert.deepEqual(parseTrimesterTable(wide), [0, 1, 2, 3, 0, 5, 6, 7, 8, 9, 10, 11]);
});

test('parseTrimesterTable fails loudly on a broken table, never echoing a cell', () => {
  const noHeader = tableRows().map((r) => (r[0] === 'Trimester' ? ['Year', 'Count'] : r));
  assert.throws(() => parseTrimesterTable(noHeader), /no "Trimester" header/);
  const swapped = tableRows(); [swapped[4], swapped[5]] = [swapped[5], swapped[4]];
  assert.throws(() => parseTrimesterTable(swapped), /row 2 under the "Trimester" header must be the 2nd trimester/);
  const short = tableRows().slice(0, 10);
  assert.throws(() => parseTrimesterTable(short), /must be the 8th trimester/);
  for (const bad of ['Secret Person', 2.5, -1, 1712345678]) {
    const rows = tableRows(); rows[5][1] = bad;
    assert.throws(() => parseTrimesterTable(rows, 'T'), (e) => /T, 3rd trimester count/.test(e.message) && !/secret/i.test(e.message), String(bad));
  }
});

test('TRIMESTER_TABLE + TOTAL_CELL: only that cell and that table are read; only counts leave', () => {
  const { sandbox, calls } = loadScript({
    rows: [['Secret Person', 'secret@example.com']],
    cells: { 'Final Registration!I8': 16 },
    tables: { 'Final Registration!L:M': tableRows() }
  });
  sandbox.CONFIG.SOURCES = [];
  sandbox.CONFIG.TOTAL_CELL = { spreadsheetId: 'SHEET', sheetName: 'Final Registration', cell: 'I8' };
  sandbox.CONFIG.TRIMESTER_TABLE = { spreadsheetId: 'SHEET', sheetName: 'Final Registration', range: 'L:M' };
  const out = sandbox.doGet();
  const body = JSON.parse(out.text);
  assert.equal(body.ok, true);
  assert.equal(body.total, 16);
  assert.deepEqual(body.trimesters, SAMPLE);
  assert.ok(Object.values(body.competitions).every((v) => v === null));
  assert.deepEqual(calls.ranges, ['Final Registration!I8', 'Final Registration!L:M']);
  assert.equal(calls.dataRanges, 0, 'no whole-sheet read');
  assert.ok(!/secret|example\.com/i.test(out.text));
});

test('TRIMESTER_TABLE alone is enough to run, and replaces trimesters counted from SOURCES', () => {
  const { sandbox } = loadScript({ rows: [['Trimester'], ['4']], tables: { 'Final Registration!L1:M40': tableRows() } });
  sandbox.CONFIG.TRIMESTER_TABLE = { spreadsheetId: 'SHEET', sheetName: 'Final Registration', range: 'L1:M40' };
  let body = JSON.parse(sandbox.doGet().text);
  assert.deepEqual(body.trimesters, SAMPLE, 'table wins over the source column');
  assert.equal(body.competitions.matlab, 1, 'competition counts still come from SOURCES');

  const only = loadScript({ rows: [], tables: { 'Final Registration!L:M': tableRows() } });
  only.sandbox.CONFIG.SOURCES = [];
  only.sandbox.CONFIG.TRIMESTER_TABLE = { spreadsheetId: 'SHEET', sheetName: 'Final Registration', range: 'L:M' };
  body = JSON.parse(only.sandbox.doGet().text);
  assert.equal(body.ok, true);
  assert.deepEqual(body.trimesters, SAMPLE);
  assert.equal(body.total, 0, 'no TOTAL_CELL and no competitions: total falls back to the (empty) sum');
});

test('a broken TRIMESTER_TABLE only hides the chart: the total stays online and the reason is logged', () => {
  const { sandbox, calls } = loadScript({
    rows: [],
    cells: { 'Final Registration!I8': 16 },
    tables: { 'Final Registration!L:M': [['nothing here'], ['Secret Person', 'secret@example.com']] }
  });
  sandbox.CONFIG.SOURCES = [];
  sandbox.CONFIG.TOTAL_CELL = { spreadsheetId: 'SHEET', sheetName: 'Final Registration', cell: 'I8' };
  sandbox.CONFIG.TRIMESTER_TABLE = { spreadsheetId: 'SHEET', sheetName: 'Final Registration', range: 'L:M' };
  const out = sandbox.doGet();
  const body = JSON.parse(out.text);
  assert.equal(body.ok, true);
  assert.equal(body.total, 16);
  assert.equal(body.trimesters, null, 'chart says "Not reported yet"');
  assert.ok(calls.warns.some((l) => /'Final Registration'!L:M: no "Trimester" header.*not published/.test(l)), calls.warns.join('\n'));
  assert.ok(!/secret/i.test(out.text + calls.warns.join(' ')));

  for (const [table, reason] of [
    [{ spreadsheetId: 'SHEET', sheetName: 'Final Registration', range: 'L' }, /`range` must look like L:M/],
    [{ spreadsheetId: 'SHEET', sheetName: 'Nope', range: 'L:M' }, /'Nope'!L:M: no tab with that name/]
  ]) {
    sandbox.CONFIG.TRIMESTER_TABLE = table;
    sandbox.CacheService.getScriptCache().put('eee-day-stats-v1', '', 0); // expire the cached answer
    assert.equal(JSON.parse(sandbox.doGet().text).total, 16);
    assert.ok(calls.warns.some((l) => reason.test(l)), String(reason));
  }
});

test('TRIMESTER_TABLE alone, but broken: nothing valid to publish, so the endpoint reports unavailable', () => {
  const { sandbox, calls } = loadScript({ rows: [], tables: { 'Final Registration!L:M': [['nothing here']] } });
  sandbox.CONFIG.SOURCES = [];
  sandbox.CONFIG.TRIMESTER_TABLE = { spreadsheetId: 'SHEET', sheetName: 'Final Registration', range: 'L:M' };
  assert.deepEqual(JSON.parse(sandbox.doGet().text), { ok: false, error: 'unavailable' });
  assert.ok(calls.logs.some((l) => /no "Trimester" header/.test(l)));
  assert.equal(calls.puts.length, 0);
});

test('the repository never contains the real spreadsheet ID', () => {
  assert.match(gs.CONFIG.TOTAL_CELL.spreadsheetId, /^PASTE_/);
  assert.match(gs.CONFIG.TRIMESTER_TABLE.spreadsheetId, /^PASTE_/);
});

// ---------------------------------------------------------------------------
// COMPETITION_TABLE: a "Segment | Count" summary table, rows recognised by name.
// ---------------------------------------------------------------------------
const SEGMENTS = [
  ['Rob Kicks', 5], ['Line Follower Robot', 3], ['Nano Bot Warzone', 4], ['VLSI Champs', 2],
  ['MATLAB: Simulate & Innovate', 9], ['Circuit Master', 6], ['Frame & Focus', 11]
];
const SEG_IDS = { 'Rob Kicks': 'soccer-bot', 'Line Follower Robot': 'line-following', 'Nano Bot Warzone': 'nano-battlebot', 'VLSI Champs': 'vlsi',
  'MATLAB: Simulate & Innovate': 'matlab', 'Circuit Master': 'circuit-design', 'Frame & Focus': 'mobile-photography' };
const segRows = (list = SEGMENTS, top = 1) => [
  ...Array.from({ length: top }, () => ['', '', '', '', '']),
  ['', '', '', 'Segment', 'Count'],
  ...list.map(([n, c]) => ['', '', '', n, c]),
  ['', '', '', 'Total', 40],
  ['Secret Person', 'secret@example.com', '', 'Rob Kicks', 999] // below the table: ignored
];

test('every official title and category name in js/config.js is recognised as exactly its segment', () => {
  const sandbox = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(root, 'js', 'config.js'), 'utf8'), sandbox);
  for (const c of sandbox.window.DASHBOARD_CONFIG.COMPETITIONS) {
    for (const label of [c.title, c.name, c.title.toUpperCase(), c.name.replace(/ Competition$/, '')]) {
      assert.deepEqual(parseCompetitionTable([['Segment', 'Count'], [label, 1]]), { [c.id]: 1 }, label);
    }
  }
});

test('parseCompetitionTable reads the listed segments, in any order, and stops at a blank or Total row', () => {
  const expected = Object.fromEntries(SEGMENTS.map(([n, c]) => [SEG_IDS[n], c]));
  assert.deepEqual(parseCompetitionTable(segRows()), expected);
  assert.deepEqual(parseCompetitionTable(segRows([...SEGMENTS].reverse(), 20)), expected);
  // partial table, text numbers, an empty count and the "Competition" header spelling
  const partial = [['Competition', 'Teams'], ['Soccer Bot', '1,204'], ['VLSI Design', ''], [], ['Circuit Master', 'not read']];
  assert.deepEqual(parseCompetitionTable(partial), { 'soccer-bot': 1204, vlsi: 0 });
});

test('parseCompetitionTable fails loudly on a broken table, never echoing a cell', () => {
  assert.throws(() => parseCompetitionTable([['Name', 'Count'], ['Rob Kicks', 1]]), /no "Segment" header/);
  assert.throws(() => parseCompetitionTable([['Segment', 'Count'], ['', '']]), /no rows under the "Segment" header/);
  assert.throws(() => parseCompetitionTable([['Segment', 'Count'], ['Rob Kicks', 1], ['Secret Person', 2]]),
    (e) => /row 2 under the "Segment" header is not one of the seven segment names/.test(e.message) && !/secret/i.test(e.message));
  assert.throws(() => parseCompetitionTable([['Segment', 'Count'], ['Rob Kicks', 1], ['Soccer Bot', 2]]), /row 2 .* repeats a segment/);
  assert.throws(() => parseCompetitionTable([['Segment', 'Count'], ['Circuit photo', 1]]), /matches more than one segment/);
  for (const bad of ['Secret Person', 2.5, -1, 1712345678]) {
    assert.throws(() => parseCompetitionTable([['Segment', 'Count'], ['Rob Kicks', bad]], 'C'),
      (e) => /C, count in row 1/.test(e.message) && !/secret/i.test(e.message), String(bad));
  }
});

test('all three summaries together: only the configured cell and areas are read; only counts leave', () => {
  const { sandbox, calls } = loadScript({
    rows: [['Secret Person', 'secret@example.com']],
    cells: { 'Final Registration!I8': 16 },
    tables: { 'Final Registration!L:M': tableRows(), 'Final Registration!L:P': segRows(SEGMENTS.slice(0, 3)) }
  });
  sandbox.CONFIG.SOURCES = [];
  sandbox.CONFIG.TOTAL_CELL = { spreadsheetId: 'SHEET', sheetName: 'Final Registration', cell: 'I8' };
  sandbox.CONFIG.TRIMESTER_TABLE = { spreadsheetId: 'SHEET', sheetName: 'Final Registration', range: 'L:M' };
  sandbox.CONFIG.COMPETITION_TABLE = { spreadsheetId: 'SHEET', sheetName: 'Final Registration', range: 'L:P' };
  const out = sandbox.doGet();
  const body = JSON.parse(out.text);
  assert.equal(body.ok, true);
  assert.equal(body.total, 16, 'TOTAL_CELL still sets the headline total');
  assert.deepEqual(body.trimesters, SAMPLE);
  assert.deepEqual(body.competitions, { 'soccer-bot': 5, 'line-following': 3, matlab: null, vlsi: null, 'nano-battlebot': 4, 'mobile-photography': null, 'circuit-design': null });
  assert.deepEqual(calls.ranges, ['Final Registration!I8', 'Final Registration!L:M', 'Final Registration!L:P']);
  assert.equal(calls.dataRanges, 0);
  assert.ok(!/secret|example\.com|999/i.test(out.text));
});

test('a broken COMPETITION_TABLE only blanks the segment cards; total and chart stay online', () => {
  const { sandbox, calls } = loadScript({
    rows: [],
    cells: { 'Final Registration!I8': 16 },
    tables: { 'Final Registration!L:M': tableRows(), 'Final Registration!L:P': [['Segment', 'Count'], ['Secret Person', 3]] }
  });
  sandbox.CONFIG.SOURCES = [];
  sandbox.CONFIG.TOTAL_CELL = { spreadsheetId: 'SHEET', sheetName: 'Final Registration', cell: 'I8' };
  sandbox.CONFIG.TRIMESTER_TABLE = { spreadsheetId: 'SHEET', sheetName: 'Final Registration', range: 'L:M' };
  sandbox.CONFIG.COMPETITION_TABLE = { spreadsheetId: 'SHEET', sheetName: 'Final Registration', range: 'L:P' };
  const body = JSON.parse(sandbox.doGet().text);
  assert.equal(body.total, 16);
  assert.deepEqual(body.trimesters, SAMPLE);
  assert.ok(Object.values(body.competitions).every((v) => v === null));
  assert.ok(calls.warns.some((l) => /row 1 under the "Segment" header is not one of the seven.*segment counts are not published/.test(l)), calls.warns.join('\n'));
  assert.ok(!calls.warns.some((l) => /secret/i.test(l)));
});

test('COMPETITION_TABLE alone: works, or reports unavailable when broken (never a bare 0)', () => {
  const ok = loadScript({ rows: [], tables: { 'Final Registration!L:P': segRows() } });
  ok.sandbox.CONFIG.SOURCES = [];
  ok.sandbox.CONFIG.COMPETITION_TABLE = { spreadsheetId: 'SHEET', sheetName: 'Final Registration', range: 'L:P' };
  const body = JSON.parse(ok.sandbox.doGet().text);
  assert.equal(body.competitions.matlab, 9);
  assert.equal(body.total, 40, 'without TOTAL_CELL the total is the sum of the segments');

  const bad = loadScript({ rows: [], tables: { 'Final Registration!L:P': [['nothing']] } });
  bad.sandbox.CONFIG.SOURCES = [];
  bad.sandbox.CONFIG.COMPETITION_TABLE = { spreadsheetId: 'SHEET', sheetName: 'Final Registration', range: 'L:P' };
  assert.deepEqual(JSON.parse(bad.sandbox.doGet().text), { ok: false, error: 'unavailable' });
});

test('COMPETITION_TABLE ships with the placeholder ID', () => {
  assert.match(gs.CONFIG.COMPETITION_TABLE.spreadsheetId, /^PASTE_/);
});
