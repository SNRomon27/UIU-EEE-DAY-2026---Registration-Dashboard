'use strict';
// Checks the links in js/config.js before they are published: run with `npm test`.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(root, 'js', 'config.js'), 'utf8'), sandbox);
const CFG = sandbox.window.DASHBOARD_CONFIG;
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

test('DATA_URL is empty (preview) or an Apps Script web app /exec URL', () => {
  const url = CFG.DATA_URL;
  assert.equal(typeof url, 'string');
  if (url === '') return;
  assert.equal(url, url.trim(), 'DATA_URL has spaces around it');
  assert.match(url, /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/,
    'DATA_URL must be the web app URL from Deploy → Manage deployments: https://script.google.com/macros/s/…/exec ' +
    '(not the /dev test URL, and nothing after /exec)');
});

test('the page security policy allows Apps Script and nothing else to be fetched', () => {
  const csp = (html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/) || [])[1];
  assert.ok(csp, 'index.html has no Content-Security-Policy meta tag');
  const connect = (csp.match(/connect-src ([^;]+)/) || [])[1] || '';
  assert.deepEqual(connect.trim().split(/\s+/).sort(),
    ['https://script.google.com', 'https://script.googleusercontent.com']);
  assert.match(csp, /default-src 'none'/);
  assert.match(csp, /script-src 'self'(;|$)/);
});

test('INFO_URL is empty or an https link', () => {
  const url = CFG.INFO_URL;
  assert.equal(typeof url, 'string');
  if (url === '') return;
  assert.equal(new URL(url).protocol, 'https:', 'INFO_URL must start with https://');
});

test('the Apps Script asks for spreadsheet access only, and its code only reads', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'apps-script', 'appsscript.json'), 'utf8'));
  // SpreadsheetApp.openById needs the full "spreadsheets" scope; "spreadsheets.readonly" makes it fail.
  assert.deepEqual(manifest.oauthScopes, ['https://www.googleapis.com/auth/spreadsheets']);
  assert.equal(manifest.webapp.executeAs, 'USER_DEPLOYING');
  assert.equal(manifest.webapp.access, 'ANYONE_ANONYMOUS');
  const code = fs.readFileSync(path.join(root, 'apps-script', 'Code.gs'), 'utf8');
  const writes = /\.(setValues?|setFormulas?|appendRow|insert\w*|delete\w*|clear\w*|copyTo|moveTo|setName)\s*\(|MailApp|GmailApp|UrlFetchApp|DriveApp|PropertiesService|ScriptApp\.newTrigger/;
  assert.ok(!writes.test(code), 'Code.gs must never write, send email, fetch URLs or create triggers: ' + (code.match(writes) || [])[0]);
});

test('every competition has a logo file that exists (served from this site only)', () => {
  for (const c of CFG.COMPETITIONS) {
    assert.match(c.logo, /^assets\/logos\/[\w.-]+\.(webp|png|svg)$/, `${c.id}: logo path`);
    const file = path.join(root, c.logo);
    assert.ok(fs.existsSync(file), `${c.id}: ${c.logo} not found`);
    assert.ok(fs.statSync(file).size < 60 * 1024, `${c.id}: ${c.logo} is over 60 KB; resize it`);
  }
});

test('COMPETITION_COUNT is a whole number from 1 to the number of competition cards', () => {
  assert.ok(Number.isInteger(CFG.COMPETITION_COUNT), 'COMPETITION_COUNT must be a whole number, e.g. 6');
  assert.ok(CFG.COMPETITION_COUNT >= 1 && CFG.COMPETITION_COUNT <= CFG.COMPETITIONS.length);
});
