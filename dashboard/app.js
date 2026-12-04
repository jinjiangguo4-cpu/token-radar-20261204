// Token Launch Radar's page. It reads window.RADAR (written beside dashboard/ by main.ts)
// and renders the ranked board, a filterable table, a per-protocol detail view with the
// model's own arithmetic and the protocol's farm plan, the live-token reference set, and
// the calibration table. No network: every byte it shows is in data.js.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;

  var state = { q: '', category: 'all', chain: 'all', watchlist: false, sort: 'implied', selected: null, tab: 'board' };

  var fmtInt = new Intl.NumberFormat('en-US');
  var usd0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd0.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return '<span class="na">n/a</span>';
    var cls = n > 0 ? 'up' : n < 0 ? 'down' : 'na';
    return '<span class="' + cls + '">' + (n > 0 ? '+' : '') + n.toFixed(2) + '%</span>';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  // The model in one function: the page recomputes a row from the snapshot figures and checks
  // the number board.json carries, so the page's code and the board's data are visibly the
  // same arithmetic. (The category multiple itself is calibrated in main.ts and shipped in data.)
  function impliedOf(row) {
    var growth = Math.min(DATA.model.growth_cap, Math.max(DATA.model.growth_floor, row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d));
    var growthMult = 1 + (growth / 100) * DATA.model.growth_weight;
    var age = row.age_days === null || row.age_days === undefined ? DATA.model.unknown_age_days : row.age_days;
    var maturity = DATA.model.maturity_floor + (Math.min(Math.max(age, 0), DATA.model.maturity_days) / DATA.model.maturity_days) * DATA.model.maturity_range;
    return Math.max(1, Math.round(row.tvl_usd * row.category_multiple * growthMult * maturity));
  }

  // ---- header stats -------------------------------------------------------
  var stats = document.getElementById('stats');
  var top = DATA.rows.length > 0 ? DATA.rows[0] : null;
  [['Snapshot', DATA.as_of], ['Protocols', fmtInt.format(DATA.protocols_total)], ['Watchlist', fmtInt.format(DATA.watchlist_size)], ['Board rows', fmtInt.format(DATA.board_size)], ['Top implied value', top ? fmtUsd(top.implied_value_usd) : 'n/a']].forEach(function (pair) {
    var box = el('div');
    box.appendChild(el('dt', { text: pair[0] }));
    box.appendChild(el('dd', { html: pair[1] }));
    stats.appendChild(box);
  });
  document.getElementById('model-version').textContent = DATA.model_version;
  document.getElementById('asof').textContent = DATA.as_of;
  document.getElementById('src').textContent = 'Source: ' + DATA.source + '. Floor: ' + fmtUsd(DATA.floor_usd) + '. Global median market-cap / TVL across live-token protocols: ' + DATA.global_median.toFixed(3) + '×.';

  // ---- filter controls ----------------------------------------------------
  var catSel = document.getElementById('category');
  var chainSel = document.getElementById('chain');
  var cats = {};
  var chains = {};
  DATA.rows.forEach(function (r) {
    cats[r.category || 'Uncategorised'] = true;
    (r.chains || []).forEach(function (c) { chains[c] = true; });
  });
  Object.keys(cats).sort().forEach(function (c) { catSel.appendChild(el('option', { value: c, text: c })); });
  Object.keys(chains).sort().forEach(function (c) { chainSel.appendChild(el('option', { value: c, text: c })); });

  function filtered() {
    var q = state.q.trim().toLowerCase();
    var rows = DATA.rows.filter(function (r) {
      if (state.watchlist && !r.on_watchlist) return false;
      if (state.category !== 'all' && (r.category || 'Uncategorised') !== state.category) return false;
      if (state.chain !== 'all' && (r.chains || []).indexOf(state.chain) === -1) return false;
      if (q && r.name.toLowerCase().indexOf(q) === -1 && r.slug.toLowerCase().indexOf(q) === -1) return false;
      return true;
    });
    var dir = -1;
    var key = state.sort;
    rows.sort(function (a, b) {
      var va, vb;
      if (key === 'implied') { va = a.implied_value_usd; vb = b.implied_value_usd; }
      else if (key === 'tvl') { va = a.tvl_usd; vb = b.tvl_usd; }
      else if (key === 'growth') { va = a.change_7d === null ? -Infinity : a.change_7d; vb = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { va = a.age_days === null ? -1 : a.age_days; vb = b.age_days === null ? -1 : b.age_days; }
      else { return a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1; }
      return (vb - va) * (dir === -1 ? 1 : -1) || (a.slug < b.slug ? -1 : 1);
    });
    return rows;
  }

  // ---- board table --------------------------------------------------------
  var tbody = document.getElementById('rows');
  var count = document.getElementById('count');

  function renderBoard() {
    var rows = filtered();
    tbody.innerHTML = '';
    rows.forEach(function (r) {
      var tr = el('tr', { 'data-slug': r.slug, 'class': state.selected === r.slug ? 'sel' : '', onclick: function () { select(r.slug); } });
      var rankCell = el('td', { 'class': 'num' });
      rankCell.innerHTML = r.rank === 1 ? '<span class="top1">#1</span>' : '#' + r.rank;
      tr.appendChild(rankCell);
      var nameCell = el('td', { 'class': 'wrap' });
      nameCell.innerHTML = '<span class="name">' + esc(r.name) + '</span> <span class="slug">' + esc(r.slug) + '</span>' + (r.on_watchlist ? ' <span class="wl">WATCHLIST</span>' : '');
      tr.appendChild(nameCell);
      tr.appendChild(el('td', { text: r.category || '—' }));
      tr.appendChild(el('td', { text: (r.chains || []).slice(0, 2).join(', ') || '—' }));
      tr.appendChild(el('td', { 'class': 'num', text: fmtUsd(r.tvl_usd) }));
      var ch = el('td', { 'class': 'num' });
      ch.innerHTML = fmtPct(r.change_7d);
      tr.appendChild(ch);
      tr.appendChild(el('td', { 'class': 'num', text: fmtAge(r.age_days) }));
      tr.appendChild(el('td', { 'class': 'num', text: fmtUsd(r.implied_value_usd) }));
      tr.appendChild(el('td', { 'class': 'num', text: '×' + r.category_multiple.toFixed(2) }));
      tbody.appendChild(tr);
    });
    count.innerHTML = 'Showing <strong>' + fmtInt.format(rows.length) + '</strong> of ' + fmtInt.format(DATA.board_size) + ' ranked protocols' +
      (state.watchlist ? ' · watchlist only' : '') + (state.category !== 'all' ? ' · ' + esc(state.category) : '') +
      (state.chain !== 'all' ? ' · ' + esc(state.chain) : '') + (state.q ? ' · matching “' + esc(state.q) + '”' : '') + '. Click a row for its detail and farm plan.';
  }

  // ---- detail view --------------------------------------------------------
  var detail = document.getElementById('detail');

  function select(slug) {
    var row = null;
    DATA.rows.forEach(function (r) { if (r.slug === slug) row = r; });
    state.selected = slug;
    renderBoard();
    if (!row) { detail.hidden = true; return; }
    var check = impliedOf(row);
    var match = check === row.implied_value_usd;
    detail.hidden = false;
    detail.innerHTML = '';
    var close = el('button', { 'class': 'close', type: 'button', text: 'Close ✕', onclick: function () { state.selected = null; detail.hidden = true; renderBoard(); } });
    detail.appendChild(close);
    detail.appendChild(el('h2', { text: '#' + row.rank + ' · ' + row.name }));
    detail.appendChild(el('p', { 'class': 'sub', text: (row.category || 'Uncategorised') + ' · ' + (row.chains || []).join(', ') + ' · records no token' + (row.on_watchlist ? ' · on the watchlist' : ' · below the watchlist floor') }));
    var cols = el('div', { 'class': 'cols' });
    var left = el('div');
    left.appendChild(el('h3', { text: 'Why this value' }));
    var kv = el('dl', { 'class': 'kv' });
    [['TVL', fmtUsd(row.tvl_usd)], ['7-day change', row.change_7d === null ? 'not reported' : (row.change_7d > 0 ? '+' : '') + row.change_7d.toFixed(2) + '%'], ['Age', fmtAge(row.age_days) + (row.listed_at ? ' (tracked since ' + row.listed_at + ')' : '')], ['Category multiple', '×' + row.category_multiple.toFixed(3)], ['Growth multiplier', '×' + row.growth_multiplier.toFixed(3)], ['Maturity multiplier', '×' + row.maturity_multiplier.toFixed(3)], ['Implied value', fmtUsd(row.implied_value_usd)]].forEach(function (pair) {
      kv.appendChild(el('dt', { text: pair[0] }));
      kv.appendChild(el('dd', { text: pair[1] }));
    });
    left.appendChild(kv);
    var math = el('pre', { 'class': 'math', text: fmtUsd(row.tvl_usd) + ' × ' + row.category_multiple.toFixed(3) + ' × ' + row.growth_multiplier.toFixed(3) + ' × ' + row.maturity_multiplier.toFixed(3) + ' = ' + fmtUsd(row.implied_value_usd) + '\nPage recomputes ' + fmtUsd(check) + ' — ' + (match ? 'matches board.json' : 'DIFFERS from board.json') });
    left.appendChild(math);
    left.appendChild(el('p', { 'class': 'sub', text: 'The multiple is the median market-cap / TVL of live-token protocols in ' + (row.category || 'its category') + ', shrunk toward the global median ' + DATA.global_median.toFixed(3) + '×. It is a comparable, not a guess about this protocol.' }));
    var right = el('div');
    right.appendChild(el('h3', { text: 'How to farm it' }));
    var steps = el('ol', { 'class': 'steps' });
    row.farm_steps.forEach(function (s) { steps.appendChild(el('li', { text: s })); });
    right.appendChild(steps);
    cols.appendChild(left);
    cols.appendChild(right);
    detail.appendChild(cols);
    detail.scrollIntoView({ block: 'nearest' });
  }

  // ---- live view ----------------------------------------------------------
  var liveBody = document.getElementById('live-rows');
  DATA.live.forEach(function (p) {
    var tr = el('tr');
    tr.appendChild(el('td', { html: '<span class="name">' + esc(p.name) + '</span> <span class="slug">' + esc(p.slug) + '</span>' }));
    tr.appendChild(el('td', { text: p.category || '—' }));
    tr.appendChild(el('td', { text: (p.chains || []).slice(0, 3).join(', ') || '—' }));
    tr.appendChild(el('td', { 'class': 'num', text: fmtUsd(p.tvl_usd) }));
    tr.appendChild(el('td', { 'class': 'num', text: fmtUsd(p.mcap_usd) }));
    var ratio = (p.mcap_usd !== null && p.tvl_usd > 0) ? (p.mcap_usd / p.tvl_usd).toFixed(2) + '×' : 'n/a';
    tr.appendChild(el('td', { 'class': 'num', text: ratio }));
    var ch = el('td', { 'class': 'num' });
    ch.innerHTML = fmtPct(p.change_7d);
    tr.appendChild(ch);
    liveBody.appendChild(tr);
  });

  // ---- methodology: multiples table ---------------------------------------
  var multBody = document.getElementById('multiple-rows');
  DATA.multiples.forEach(function (m) {
    var tr = el('tr');
    tr.appendChild(el('td', { text: m.category }));
    tr.appendChild(el('td', { 'class': 'num', text: fmtInt.format(m.peers) }));
    tr.appendChild(el('td', { 'class': 'num', text: '×' + m.median.toFixed(3) }));
    tr.appendChild(el('td', { 'class': 'num', text: '×' + m.multiple.toFixed(3) }));
    multBody.appendChild(tr);
  });

  // ---- tabs + controls ----------------------------------------------------
  document.getElementById('tabs').addEventListener('click', function (e) {
    var btn = e.target.closest('button[data-tab]');
    if (!btn) return;
    state.tab = btn.getAttribute('data-tab');
    document.querySelectorAll('#tabs button').forEach(function (b) {
      var on = b.getAttribute('data-tab') === state.tab;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    document.getElementById('view-board').hidden = state.tab !== 'board';
    document.getElementById('view-live').hidden = state.tab !== 'live';
    document.getElementById('view-method').hidden = state.tab !== 'method';
  });
  document.getElementById('q').addEventListener('input', function (e) { state.q = e.target.value; renderBoard(); });
  catSel.addEventListener('change', function (e) { state.category = e.target.value; renderBoard(); });
  chainSel.addEventListener('change', function (e) { state.chain = e.target.value; renderBoard(); });
  document.getElementById('watchlist').addEventListener('change', function (e) { state.watchlist = e.target.checked; renderBoard(); });
  document.getElementById('sort').addEventListener('change', function (e) { state.sort = e.target.value; renderBoard(); });

  renderBoard();
})();
