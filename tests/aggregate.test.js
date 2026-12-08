// Run with: npm test   (node --test tests/*.test.js)
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
// Code.gs is plain JS; load it as a CommonJS module the way the tests expect.
const gs = require(path.join(root, 'apps-script', 'Code.gs'));
const { parseTrimester, findColumns, buildStats, toPublicPayload, COMPETITION_IDS } = gs;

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
  assert.equal(s.competitions.vlsi, 0); // untouched competitions are present as 0
});

test('every competition id is always present in the output', () => {
  const s = buildStats([], () => []);
  assert.deepEqual(Object.keys(s.competitions).sort(), [...COMPETITION_IDS].sort());
  assert.equal(s.total, 0);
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
function loadScript({ rows, cacheStore = {}, lockOk = true }) {
  const calls = { opens: 0, puts: [], released: 0, logs: [] };
  const sandbox = {
    console: { error: (m) => calls.logs.push(String(m)), warn: () => {}, log: () => {} },
    CacheService: { getScriptCache: () => ({ get: (k) => cacheStore[k] || null, put: (k, v, ttl) => { cacheStore[k] = v; calls.puts.push([k, ttl]); } }) },
    LockService: { getScriptLock: () => ({ tryLock: () => lockOk, releaseLock: () => { calls.released++; } }) },
    ContentService: { MimeType: { JSON: 'JSON' }, createTextOutput: (t) => ({ text: t, setMimeType(m) { this.mime = m; return this; } }) },
    SpreadsheetApp: {
      openById: (id) => { calls.opens++; if (id === 'BOOM') throw new Error('No access to BOOM'); return { getSheets: () => [{ getDataRange: () => ({ getValues: () => rows }) }], getSheetByName: () => null }; }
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

test('doGet refuses to run with the placeholder spreadsheet ID', () => {
  const { sandbox, calls } = loadScript({ rows: [] });
  sandbox.CONFIG.SOURCES[0].spreadsheetId = 'PASTE_SPREADSHEET_ID_HERE';
  assert.equal(JSON.parse(sandbox.doGet().text).ok, false);
  assert.equal(calls.opens, 0);
});

test('doGet still works if the lock times out (does not release a lock it never held)', () => {
  const { sandbox, calls } = loadScript({ rows: [['Trimester'], ['2']], lockOk: false });
  assert.equal(JSON.parse(sandbox.doGet().text).ok, true);
  assert.equal(calls.released, 0);
});

test('toPublicPayload is an allowlist: only whole-number counts can leave the script', () => {
  const leaky = {
    ok: true,
    total: 999, // ignored: total is recomputed from the competition counts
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
  assert.equal(out.competitions.vlsi, 0);
  assert.equal(out.competitions['soccer-bot'], 0);
  assert.equal(out.total, 3);
  assert.equal(out.updatedAt, '2026-12-08T12:00:00.000Z');
});
