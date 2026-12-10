/* UIU EEE Day 2026 - registration dashboard front-end.
   Plain browser JS, no build step, no third-party requests.
   Data comes from the Apps Script endpoint (apps-script/Code.gs) as aggregate counts only. */
(function () {
  'use strict';

  var CFG = window.DASHBOARD_CONFIG;
  var TRI_COUNT = 12;
  var STORAGE_KEY = 'eee-day-2026:last-stats:v1';
  var FETCH_TIMEOUT_MS = 20000; // Apps Script cold starts can take a few seconds
  var MAX_BACKOFF_MS = 5 * 60 * 1000;

  var params = new URLSearchParams(location.search);
  var demoMode = params.has('demo') || !CFG.DATA_URL;
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var nf = new Intl.NumberFormat('en-US');

  var state = {
    data: null,        // last validated payload shown on screen
    syncedAt: 0,       // when we last got good data (ms)
    failures: 0,       // consecutive failed refreshes
    timer: 0,
    inFlight: false
  };

  function $(id) { return document.getElementById(id); }

  /* ------------------------------------------------------------------ */
  /* helpers                                                             */
  /* ------------------------------------------------------------------ */

  function ordinal(n) {
    var s = ['th', 'st', 'nd', 'rd'], v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  }
  function pct(v, total) {
    if (!total) return '0%';
    var p = Math.round((v / total) * 100);
    return (p === 0 && v > 0 ? '<1' : p) + '%';
  }
  function plural(n, one, many) { return n === 1 ? one : many; }
  function unitLabel(unit, n) { return unit === 'teams' ? plural(n, 'team', 'teams') : plural(n, 'participant', 'participants'); }
  function relTime(ms) {
    var s = Math.max(0, Math.round(ms / 1000));
    if (s < 5) return 'just now';
    if (s < 60) return s + 's ago';
    var m = Math.floor(s / 60);
    if (m < 60) return m + ' min ago';
    return Math.floor(m / 60) + ' h ago';
  }

  var ICONS = {
    soccer: '<circle cx="12" cy="12" r="9"/><path d="M12 8.3l3.3 2.4-1.3 3.9h-4L8.7 10.7z"/><path d="M12 8.3V3.2M15.3 10.7l4.6-1.6M14 14.6l2.9 3.9M10 14.6l-2.9 3.9M8.7 10.7 4.1 9.1"/>',
    route: '<circle cx="5" cy="19" r="2"/><circle cx="19" cy="5" r="2"/><path d="M7 19h6.5a3.5 3.5 0 0 0 0-7h-3a3.5 3.5 0 0 1 0-7H17"/>',
    matrix: '<path d="M8.5 4H5.5v16h3M15.5 4h3v16h-3"/><path d="M9.5 8.5h1M13.5 8.5h1M9.5 12h1M13.5 12h1M9.5 15.5h1M13.5 15.5h1"/>',
    chip: '<rect x="6" y="6" width="12" height="12" rx="2"/><rect x="9.5" y="9.5" width="5" height="5" rx=".8"/><path d="M9 3v3M12 3v3M15 3v3M9 18v3M12 18v3M15 18v3M3 9h3M3 12h3M3 15h3M18 9h3M18 12h3M18 15h3"/>',
    bot: '<rect x="5" y="8.5" width="14" height="11" rx="3"/><path d="M12 8.5V5"/><circle cx="12" cy="3.9" r="1.1"/><circle cx="9.3" cy="13.4" r="1.2"/><circle cx="14.7" cy="13.4" r="1.2"/><path d="M9.5 17h5M3 12.5v3M21 12.5v3"/>',
    phone: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><circle cx="12" cy="11" r="3"/><path d="M10.5 5.5h3M11.5 18.6h1"/>',
    circuit: '<path d="M2.5 12H7l1.5-4 3 8 3-8 1.5 4h6"/><circle cx="2.5" cy="12" r=".9"/><circle cx="21.5" cy="12" r=".9"/><path d="M12 4v3M10 4h4M12 20v-3"/>'
  };
  function iconSvg(name) {
    return '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">' + (ICONS[name] || ICONS.chip) + '</svg>';
  }

  /* ------------------------------------------------------------------ */
  /* payload validation: never trust the network                         */
  /* ------------------------------------------------------------------ */

  function toCount(v) {
    return typeof v === 'number' && isFinite(v) && v >= 0 ? Math.floor(v) : null;
  }

  function validate(raw) {
    if (!raw || raw.ok !== true) return null;
    // trimesters: 12 counts, or null while no sheet with a trimester column is connected
    var tri = null;
    if (raw.trimesters !== null) {
      if (!Array.isArray(raw.trimesters) || raw.trimesters.length !== TRI_COUNT) return null;
      tri = raw.trimesters.map(toCount);
      if (tri.some(function (v) { return v === null; })) return null;
    }

    var comps = {}, sum = 0;
    CFG.COMPETITIONS.forEach(function (c) {
      var v = raw.competitions ? toCount(raw.competitions[c.id]) : null;
      comps[c.id] = v; // null = the endpoint doesn't report this competition
      if (v !== null) sum += v;
    });
    var total = toCount(raw.total);
    return { total: total === null ? sum : total, trimesters: tri, competitions: comps, updatedAt: raw.updatedAt || null };
  }

  /* ------------------------------------------------------------------ */
  /* event overview: poster, date, countdown                             */
  /* ------------------------------------------------------------------ */

  function setupPoster() {
    // The <img> already points at the poster in index.html (so the browser fetches it early).
    // Swap in the fallback only if it fails - including a failure that happened before this script ran.
    var img = $('poster'), link = $('poster-link'), fellBack = false;
    function fallback() {
      if (fellBack) return;
      fellBack = true;
      img.removeAttribute('srcset');
      img.src = CFG.POSTER_FALLBACK;
      link.href = CFG.POSTER_FALLBACK;
    }
    img.addEventListener('error', fallback);
    if (img.complete && img.naturalWidth === 0) fallback();
  }

  function setupPrize() {
    var text = String(CFG.PRIZE_POOL || '').trim();
    if (!text) { $('prize-card').hidden = true; return; }
    var m = text.match(/^([A-Za-z]{2,4}\.?|৳)\s*(.+)$/); // "BDT 55K" -> "BDT" + "55K"
    $('prize-cur').textContent = m ? m[1] : '';
    $('prize-amt').textContent = m ? m[2] : text;
    $('prize-sub').textContent = 'Across ' + CFG.COMPETITIONS.length + ' competitions';
  }

  /** Button to the information site (rule books and forms). Only https:// links are used. */
  function setupInfoLink() {
    var a = $('info-link'), url = String(CFG.INFO_URL || '').trim();
    try {
      if (url && new URL(url).protocol === 'https:') { a.href = url; a.hidden = false; }
    } catch (e) { /* invalid link: keep the button hidden */ }
  }

  function setupEventDate() {
    try {
      var d = new Date(CFG.EVENT.start), tz = CFG.EVENT.timeZone;
      var label = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: tz }).format(d);
      var dow = new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: tz }).format(d);
      var iso = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: tz }).format(d);
      $('event-date').textContent = label;
      $('event-date').setAttribute('datetime', iso);
      $('event-dow').textContent = dow;
    } catch (e) { /* keep the static fallback text from index.html */ }
  }

  var START = Date.parse(CFG.EVENT.start);
  var END = Date.parse(CFG.EVENT.end);
  function pad(n) { return n < 10 ? '0' + n : String(n); }
  function setText(id, text) { var el = $(id); if (el.textContent !== text) el.textContent = text; }

  function tickCountdown() {
    var now = Date.now(), diff = START - now;
    var box = $('countdown'), msg = $('countdown-msg');
    if (isNaN(START)) { box.hidden = true; return; }
    if (diff > 0) {
      var s = Math.floor(diff / 1000);
      setText('cd-days', pad(Math.floor(s / 86400)));
      setText('cd-hours', pad(Math.floor((s % 86400) / 3600)));
      setText('cd-mins', pad(Math.floor((s % 3600) / 60)));
      setText('cd-secs', pad(s % 60));
      box.hidden = false;
      msg.hidden = true;
    } else {
      box.hidden = true;
      msg.hidden = false;
      msg.textContent = now < END ? 'EEE Day is here — see you there!' : 'Thank you for being part of EEE Day 2026.';
    }
  }

  /* ------------------------------------------------------------------ */
  /* rendering                                                           */
  /* ------------------------------------------------------------------ */

  /** Count-up to `value`; holds the previous number as the starting point so refreshes never flash. */
  function setNumber(el, value, animate) {
    if (value === null) { el.textContent = '—'; el.dataset.value = ''; return; }
    var from = parseFloat(el.dataset.value);
    if (isNaN(from)) from = 0;
    el.dataset.value = String(value);
    cancelAnimationFrame(el._raf);
    if (reduceMotion || !animate || from === value) { el.textContent = nf.format(value); return; }
    var start = performance.now();
    var dur = Math.min(1000, 350 + Math.abs(value - from) * 10);
    function frame(now) {
      var t = Math.min(1, (now - start) / dur);
      var eased = 1 - Math.pow(1 - t, 3);
      el.textContent = nf.format(Math.round(from + (value - from) * eased));
      if (t < 1) el._raf = requestAnimationFrame(frame);
    }
    el._raf = requestAnimationFrame(frame);
  }

  /* --- trimester chart --- */
  var triCols = [];
  function buildTrimesters() {
    var ol = $('tri');
    ol.textContent = '';
    for (var i = 0; i < TRI_COUNT; i++) {
      var li = document.createElement('li');
      li.className = 'tri__col';
      li.tabIndex = 0;
      li.dataset.i = String(i);
      li.innerHTML = '<span class="tri__val">–</span><span class="tri__bar"></span><span class="tri__lab"></span>';
      li.querySelector('.tri__lab').textContent = ordinal(i + 1);
      ol.appendChild(li);
      triCols.push(li);
    }
  }

  function renderTrimesters(vals) {
    var missing = vals === null; // not connected yet: draw an empty chart labelled "not reported yet"
    if (missing) vals = triCols.map(function () { return 0; });
    var max = Math.max.apply(null, vals.concat(1));
    var sum = vals.reduce(function (a, b) { return a + b; }, 0);
    var topIdx = -1, topVal = 0;

    vals.forEach(function (v, i) {
      var li = triCols[i];
      li.style.setProperty('--p', (v / max).toFixed(4));
      li.querySelector('.tri__val').textContent = missing ? '–' : nf.format(v);
      if (v === 0) li.setAttribute('data-zero', ''); else li.removeAttribute('data-zero');
      if (missing) li.setAttribute('data-missing', ''); else li.removeAttribute('data-missing');
      li.dataset.v = String(v);
      li.setAttribute('aria-label', missing ? ordinal(i + 1) + ' trimester: not reported yet'
        : ordinal(i + 1) + ' trimester: ' + nf.format(v) + ' ' + plural(v, 'student', 'students') + ', ' + pct(v, sum) + ' of all students');
      if (v > topVal) { topVal = v; topIdx = i; }
    });

    $('tri-sub').textContent = missing
      ? 'Not reported yet: appears once the registration sheets are connected'
      : sum === 0
      ? 'No registrations yet, 1st to 12th trimester'
      : nf.format(sum) + ' ' + plural(sum, 'student', 'students') + ' registered · most from the ' + ordinal(topIdx + 1) + ' trimester (' + nf.format(topVal) + ')';

    var tbody = $('tri-tbody');
    tbody.textContent = '';
    vals.forEach(function (v, i) {
      var tr = document.createElement('tr');
      [ordinal(i + 1) + ' trimester', missing ? '–' : nf.format(v), missing ? '–' : pct(v, sum)].forEach(function (t, k) {
        var td = document.createElement('td');
        if (k > 0) td.className = 'num';
        td.textContent = t;
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
  }

  /* --- competitions --- */
  var compEls = {};
  function buildCompetitions() {
    var ul = $('comps');
    ul.textContent = '';
    CFG.COMPETITIONS.forEach(function (c) {
      var li = document.createElement('li');
      li.className = 'comp';
      li.dataset.id = c.id;
      // Static template only; every config/data string below is set with textContent.
      li.innerHTML =
        '<div class="comp__band"><span class="comp__name"></span><span class="comp__tag" hidden>Most popular</span></div>' +
        '<div class="comp__body">' +
          '<div class="comp__head"><span class="comp__icon">' + iconSvg(c.icon) + '</span><h3 class="comp__title"></h3></div>' +
          '<p class="comp__count"><b>–</b><span></span></p>' +
          '<div class="meter" role="img"><i></i></div>' +
          '<p class="comp__share"></p>' +
        '</div>';
      li.querySelector('.comp__name').textContent = c.name;
      li.querySelector('.comp__title').textContent = c.title || c.name;
      ul.appendChild(li);
      compEls[c.id] = {
        li: li,
        num: li.querySelector('.comp__count b'),
        unit: li.querySelector('.comp__count span'),
        meter: li.querySelector('.meter'),
        fill: li.querySelector('.meter i'),
        share: li.querySelector('.comp__share'),
        tag: li.querySelector('.comp__tag')
      };
    });
  }

  function compLabel(c) { return c.title && c.title !== c.name ? c.title + ' (' + c.name + ')' : c.name; }

  function renderCompetitions(counts, animate) {
    var known = CFG.COMPETITIONS.map(function (c) { return counts[c.id]; }).filter(function (v) { return v !== null; });
    var max = known.length ? Math.max.apply(null, known) : 0;
    // Shares are of the competition counts themselves, so they add up to 100% even when the headline
    // total comes from a separate cell (TOTAL_CELL in the Apps Script) that may count differently.
    var entries = known.reduce(function (a, b) { return a + b; }, 0);
    var leaders = known.filter(function (v) { return v === max; }).length;

    CFG.COMPETITIONS.forEach(function (c) {
      var el = compEls[c.id], v = counts[c.id];
      setNumber(el.num, v, animate);
      if (v === null) {
        el.unit.textContent = '';
        el.fill.style.width = '0%';
        el.share.textContent = 'Not reported yet';
        el.meter.setAttribute('aria-label', compLabel(c) + ': not reported yet');
        el.tag.hidden = true;
        return;
      }
      el.unit.textContent = unitLabel(c.unit, v);
      el.fill.style.width = (max > 0 ? (v / max) * 100 : 0).toFixed(1) + '%';
      el.share.textContent = entries > 0 ? pct(v, entries) + ' of all competition entries' : 'No registrations yet';
      el.meter.setAttribute('aria-label', compLabel(c) + ': ' + nf.format(v) + ' ' + unitLabel(c.unit, v) + ', compared with the most popular competition');
      el.tag.hidden = !(max > 0 && leaders === 1 && v === max);
    });
  }

  /* --- total --- */
  var newChipTimer = 0;
  function renderTotal(total, previous, animate) {
    setNumber($('total'), total, animate);
    $('total-sr').textContent = 'Total registrations: ' + nf.format(total);

    var chip = $('total-new');
    if (previous !== null && total > previous) {
      chip.textContent = '+' + nf.format(total - previous) + ' new';
      chip.hidden = false;
      // restart the pop animation
      chip.style.animation = 'none'; void chip.offsetWidth; chip.style.animation = '';
      clearTimeout(newChipTimer);
      newChipTimer = setTimeout(function () { chip.hidden = true; }, 9000);
    }
  }

  function renderAside(data) {
    var students = data.trimesters ? data.trimesters.reduce(function (a, b) { return a + b; }, 0) : 0;
    $('stat-students').textContent = nf.format(students);
    $('stat-students-wrap').hidden = students === 0; // no trimester columns configured => don't show a misleading 0
    $('stat-comps').textContent = String(CFG.COMPETITIONS.length);
  }

  function render(data, animate) {
    var previous = state.data && state.syncedAt ? state.data.total : null; // no "+N new" against a cached value
    renderTotal(data.total, previous, animate);
    renderAside(data);
    renderTrimesters(data.trimesters);
    renderCompetitions(data.competitions, animate);
    state.data = data;
    document.body.dataset.state = 'ready';
  }

  /* --- status pill + error banner --- */
  function renderStatus() {
    // t = short state (always shown); d = detail (hidden on phones, see .pill__more)
    var pill = $('status'), main = $('status-main'), more = $('status-more'), s, t, d = '';
    if (demoMode) { s = 'demo'; t = 'Preview'; d = ' data'; }
    else if (!state.syncedAt) { s = state.failures ? 'stale' : 'loading'; t = state.failures ? 'Retrying' : 'Connecting'; d = state.failures ? ' · can’t connect yet' : '…'; }
    else if (state.failures > 0) { s = 'stale'; t = 'Retrying'; d = ' · last update ' + relTime(Date.now() - state.syncedAt); }
    else { s = 'live'; t = 'Live'; d = ' · updated ' + relTime(Date.now() - state.syncedAt); }
    if (pill.dataset.state !== s) pill.dataset.state = s;
    if (main.textContent !== t) main.textContent = t;
    if (more.textContent !== d) more.textContent = d;

    $('demo-banner').hidden = !demoMode;
    var showError = !demoMode && (state.failures >= 2 || (state.failures >= 1 && !state.data));
    $('error-banner').hidden = !showError;
  }

  /* ------------------------------------------------------------------ */
  /* tooltip for trimester columns (keyboard focus shows the same)       */
  /* ------------------------------------------------------------------ */

  var tip = $('tip');
  function showTip(li) {
    var i = Number(li.dataset.i), v = Number(li.dataset.v || 0);
    var sum = triCols.reduce(function (a, c) { return a + Number(c.dataset.v || 0); }, 0);
    tip.textContent = '';
    var b = document.createElement('b'); b.textContent = ordinal(i + 1) + ' trimester';
    var s = document.createElement('span');
    s.textContent = li.hasAttribute('data-missing') ? 'Not reported yet' : nf.format(v) + ' ' + plural(v, 'student', 'students') + ' · ' + pct(v, sum);
    tip.appendChild(b); tip.appendChild(s);

    var bar = li.querySelector('.tri__bar').getBoundingClientRect();
    var tw = tip.offsetWidth, th = tip.offsetHeight;
    var x = Math.min(Math.max(bar.left + bar.width / 2 - tw / 2, 8), window.innerWidth - tw - 8);
    var y = bar.top - th - 32; // clear of the value label above the bar
    if (y < 8) y = bar.top + 12;
    tip.style.transform = 'translate(' + Math.round(x) + 'px,' + Math.round(y) + 'px)';
    tip.classList.add('is-on');
    triCols.forEach(function (c) { c.classList.toggle('is-active', c === li); });
  }
  function hideTip() {
    tip.classList.remove('is-on');
    triCols.forEach(function (c) { c.classList.remove('is-active'); });
  }
  function bindTooltip() {
    var ol = $('tri');
    ol.addEventListener('pointerover', function (e) { var li = e.target.closest('.tri__col'); if (li) showTip(li); });
    ol.addEventListener('pointerleave', hideTip);
    ol.addEventListener('focusin', function (e) { var li = e.target.closest('.tri__col'); if (li) showTip(li); });
    ol.addEventListener('focusout', hideTip);
    document.addEventListener('pointerdown', function (e) { if (!e.target.closest('.tri__col')) hideTip(); });
    window.addEventListener('scroll', hideTip, { passive: true });
  }

  function bindViewToggle() {
    var bChart = $('tri-btn-chart'), bTable = $('tri-btn-table');
    function set(showTable) {
      bChart.setAttribute('aria-pressed', String(!showTable));
      bTable.setAttribute('aria-pressed', String(showTable));
      $('tri-chart').hidden = showTable;
      $('tri-table').hidden = !showTable;
      hideTip();
    }
    bChart.addEventListener('click', function () { set(false); });
    bTable.addEventListener('click', function () { set(true); });
  }

  /* ------------------------------------------------------------------ */
  /* data loading + polling                                              */
  /* ------------------------------------------------------------------ */

  function fetchLive() {
    var ctrl = new AbortController();
    var timeout = setTimeout(function () { ctrl.abort(); }, FETCH_TIMEOUT_MS);
    var url = CFG.DATA_URL + (CFG.DATA_URL.indexOf('?') === -1 ? '?' : '&') + '_=' + Date.now();
    // No custom headers => a "simple" CORS request (no preflight), which Apps Script supports.
    return fetch(url, { cache: 'no-store', credentials: 'omit', redirect: 'follow', signal: ctrl.signal })
      .then(function (res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (json) {
        var data = validate(json);
        if (!data) throw new Error('Unexpected response');
        return data;
      })
      .then(function (d) { clearTimeout(timeout); return d; }, function (e) { clearTimeout(timeout); throw e; });
  }

  function load() {
    if (state.inFlight) return Promise.resolve();
    state.inFlight = true;
    var source = demoMode
      ? new Promise(function (resolve) { setTimeout(function () { resolve(validate(window.DEMO_DATA)); }, 250); })
      : fetchLive();

    return source.then(function (data) {
      var first = !state.data;
      state.failures = 0;
      state.syncedAt = Date.now();
      render(data, true);
      if (!demoMode) { try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ at: state.syncedAt, data: data })); } catch (e) { /* private mode */ } }
      return first;
    }).catch(function () {
      state.failures += 1; // keep showing the previous numbers; never blank the page
    }).then(function () {
      state.inFlight = false;
      renderStatus();
    });
  }

  function schedule() {
    clearTimeout(state.timer);
    if (demoMode) return;
    var base = Math.max(10, CFG.REFRESH_SECONDS) * 1000;
    var delay = state.failures ? Math.min(base * Math.pow(2, state.failures), MAX_BACKOFF_MS) : base;
    delay *= 0.9 + Math.random() * 0.2; // jitter, so many open tabs don't hit the endpoint together
    state.timer = setTimeout(tick, delay);
  }

  function tick() {
    if (document.hidden) return; // paused; visibilitychange resumes
    load().then(schedule);
  }

  function resume() {
    clearTimeout(state.timer);
    tick();
  }

  function restoreCached() {
    if (demoMode) return;
    try {
      var saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (saved && Date.now() - saved.at < 24 * 3600 * 1000) {
        var data = validate(Object.assign({ ok: true }, saved.data));
        if (data) { render(data, true); state.syncedAt = 0; } // shown instantly; pill stays "Connecting…" until verified
      }
    } catch (e) { /* ignore corrupt cache */ }
  }

  /* ------------------------------------------------------------------ */
  /* init                                                                */
  /* ------------------------------------------------------------------ */

  function init() {
    $('refresh-s').textContent = String(CFG.REFRESH_SECONDS);
    setupPoster();
    setupPrize();
    setupInfoLink();
    setupEventDate();
    buildTrimesters();
    buildCompetitions();
    bindTooltip();
    bindViewToggle();

    tickCountdown();
    setInterval(tickCountdown, 1000);
    setInterval(renderStatus, 1000);
    renderStatus();

    restoreCached();
    load().then(schedule);

    document.addEventListener('visibilitychange', function () { if (!document.hidden) resume(); });
    window.addEventListener('online', resume);
  }

  init();
})();
