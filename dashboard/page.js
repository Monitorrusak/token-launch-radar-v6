/* Launch Radar page: paints board.json at once, recomputes the board here and checks it. Routes: #/, #/traded, #/aside, #/p/<slug>. */
(function () {
const R = Radar, SNAP = RADAR_SNAPSHOT, FILE = RADAR_BOARD, usd = R.usd, D = R.SCENARIO, $ = id => document.getElementById(id), app = $('app'), J = JSON.stringify;
const esc = s => String(s).replace(/[&<>"]/g, c => '&#' + c.charCodeAt(0) + ';'), on = (ev, f) => app.addEventListener(ev, f);
const pct = (x, d = 1) => (x * 100).toFixed(d) + '%', p0 = x => pct(x, 0), f1 = x => x.toFixed(1), f2 = x => x.toFixed(2), f3 = x => x.toFixed(3), x1 = x => '×' + f1(x), x2 = x => '×' + f2(x), x3 = x => '×' + f3(x), mo = m => m === null ? 'n/a' : f1(m), rng = (a, c) => usd(a) + '–' + usd(c).slice(1);
const signed = x => (x < 0 ? '-' : '+') + usd(Math.abs(x)), net = x => signed(Math.round(x)).replace(/\.00$/, ''), change = x => x === null ? 'n/a' : (x > 0 ? '+' : '') + f1(x) + '%';
const vs = (a, c, f = x1) => f(a) + ' vs ' + f(c), each = (list, f) => list.map(f).join(' / ');
const START = { q: '', cat: '', chain: '', tier: '', quick: '', call: '', sort: 'rank', dir: 1, dep: D.deposit, share: D.share, mit: 'trigger' };
let st = { ...START }, view = 'board', base = FILE, proof, priced;
const boardFor = () => (st.dep === D.deposit && st.share === D.share ? base : R.build(SNAP, { deposit: st.dep, share: st.share }, (priced ||= R.price(SNAP))));

// proof: this run equals board.json (ok); each row's factors multiply to its value
function check(f) {
  const rs = f.rows, same = rs.map((r, i) => J(r) === J(FILE.rows[i])), equal = same.filter(Boolean).length;
  return { equal,
    ident: rs.filter(r => Math.abs(r.tvl_carried_usd * r.multiple * r.launch_odds / r.implied_value_usd - 1) <= 5e-5 / r.multiple + 5e-5 / r.launch_odds + 1 / r.implied_value_usd).length,
    ok: equal === rs.length && rs.length === FILE.rows.length && Object.keys(f).every(k => k === 'rows' || J(f[k]) === J(FILE[k])) };
}

// the address carries the view: #/?tier=watch&sort=farm.net_per_hour&dir=-1
const query = () => new URLSearchParams(Object.entries(st).filter(([k, v]) => v !== START[k])).toString();
const hash = v => '#/' + (v === 'board' ? '' : v) + (query() ? '?' + query() : ''), VIEWS = { board: drawBoard, traded: drawList, aside: drawList };
function route() {
  const [path, q] = location.hash.replace(/^#\/?/, '').split('?'), slug = path.startsWith('p/') ? decodeURIComponent(path.slice(2)) : null;
  if (q !== undefined) { st = { ...START }; for (const [k, v] of new URLSearchParams(q)) if (k in START) st[k] = typeof START[k] === 'number' ? +v : v; }
  view = VIEWS[path] ? path : 'board';
  const b = boardFor();
  $('hl').textContent = `${b.rows.length} pre-token protocols ranked by implied value, farm plans costed at ${usd(b.scenario.deposit)}.`;
  $('meta').textContent = `Snapshot ${b.as_of} · floor ${usd(SNAP.floor_usd)}`;
  slug === null ? VIEWS[view](b) : detail(b, slug);
  app.removeAttribute('aria-busy');
}
function go() { history.replaceState(null, '', hash(view)); route(); }

// filters: a chip's count is taken over the rows that pass every OTHER filter
const TIERS = [['watch', 'Watchlist', r => r.watchlist], ['parent', 'Parent inferred', r => r.parented], ['floor', 'Below the floor', r => !r.watchlist && !r.parented]];
const QUICK = [['up', 'Rising 7d', r => r.change_7d >= 5], ['young', 'Under 6 mo', r => (r.months_no_token ?? 99) < 6], ['guard', 'Odds halved', r => r.guard < 1]];
const CALLS = ['FARM', 'MARGINAL', 'SKIP'].map(c => [c, c, r => r.farm.call === c]), CHIPS = { tier: TIERS, quick: QUICK, call: CALLS };
const COLS = [['rank', '#'], ['name', 'Protocol', 'l'], ['tvl_usd', 'TVL'], ['change_7d', '7d'], ['months_no_token', 'Months'], ['multiple', '× Mult'], ['launch_value_usd', '= Launch'], ['launch_odds', '× Odds'], ['implied_value_usd', '= Implied'], ['farm.net_usd', 'Call · net', 'l'], ['farm.net_per_hour', '$ / hour']];
const get = (r, p) => p.split('.').reduce((o, k) => o[k], r);
const has = (...s) => { const q = st.q.trim().toLowerCase(); return !q || s.some(x => x.toLowerCase().includes(q)); };
const passes = (r, skip) => has(r.name, r.slug) && (!st.cat || r.category === st.cat) && (!st.chain || r.chains.includes(st.chain)) && Object.keys(CHIPS).every(k => k === skip || !st[k] || (CHIPS[k].find(x => x[0] === st[k])?.[2](r) ?? 1));
const visible = b => b.rows.filter(r => passes(r)).sort((a, c) => { const x = get(a, st.sort) ?? -999, y = get(c, st.sort) ?? -999; return ((typeof x === 'string' ? x.localeCompare(y) : x - y) || a.rank - c.rank) * st.dir; });
function pick(k, v) {
  if (k === 'clear') st = { ...START };
  else if (k === 'mit') { const s = new Set(st.mit.split(',').filter(Boolean)); s.delete(v) || s.add(v); st.mit = [...s].join(','); location.hash = location.hash.split('?')[0] + (query() ? '?' + query() : ''); return; }
  else if (k === 'csv' || k === 'json') return save(k === 'json');
  else if (k === 'sort') { st.dir = st.sort === v ? -st.dir : ['rank', 'name'].includes(v) ? 1 : -1; st.sort = v; }
  else { if (k === 'tier') view = 'board'; st[k] = typeof START[k] === 'number' ? +v : st[k] === v && v ? '' : v; }
  go();
}
const chips = (b, k, all) => `<div class="chips">${[...(all ? [['', all]] : []), ...CHIPS[k]].map(([v, t, f]) => `<button data-k="${k}" data-v="${v}" class="${st[k] === v ? 'on' : ''}">${t} <b>${b.rows.filter(r => passes(r, k) && (!f || f(r))).length}</b></button>`).join('')}</div>`;
const sel = (k, label, list, all, fmt = x => x) => `<select data-k="${k}" aria-label="${label}">${(all ? [''] : []).concat(list).map(v => `<option value="${esc(v)}"${String(v) === String(st[k]) ? ' selected' : ''}>${v === '' ? all : esc(fmt(v))}</option>`).join('')}</select>`;
const tabs = b => `<nav class="chips">${[['board', 'Pre-token, ranked', b.rows.length], ['traded', 'Token already trades', b.value.families], ['aside', 'Set aside', b.ledger.excluded]].map(([v, t, n]) => `<a class="${view === v ? 'on' : ''}" href="${hash(v)}">${t} <b>${n}</b></a>`).join('')}</nav>`;
const search = () => `<input type="search" id="q" aria-label="Search" placeholder="Search protocol or slug" value="${esc(st.q)}">`;
// table: '<' marks left-aligned columns
const tbl = (cls, cols, rows) => `<table class="${cls}"><tr>${cols.map(c => `<th${c[0] === '<' ? ' class="l"' : ''}>${c[0] === '<' ? c.slice(1) : c}</th>`).join('')}</tr>${rows.map(r => `<tr>${r.map((v, i) => `<td class="${cols[i][0] === '<' ? 'l' : 'n'}">${v}</td>`).join('')}</tr>`).join('')}</table>`;
const call = (c, t = c) => `<span class="call ${c}">${t}</span>`, small = (...t) => t.filter(Boolean).map(x => `<small>${x}</small>`).join(''), td = (c, m, s) => `<td class="${c}">${m}${s ? `<span class="sub">${s}</span>` : ''}</td>`;
const tiles = l => `<div class="tiles">${l.map(([t, v]) => `<div><b>${v}</b><span>${t}</span></div>`).join('')}</div>`;

// five proof cards
function strip(b) {
  const L = b.ledger, V = b.value, O = b.odds, W = V.scores, k = proof, n = b.rows.length, v = b.rows.map(r => r.implied_value_usd), watch = b.rows.filter(r => r.watchlist).length, leak = V.placebo.noise.kept || O.placebo.kept;
  const once = L.ranked + L.traded + L.excluded === L.total && !L.open, all = watch === L.watchlistTotal, shown = v.every((x, i) => Number.isInteger(x) && x > 0 && (!i || x <= v[i - 1])), good = k && k.ok && k.ident === n;
  const ties = Math.max(...b.rows.map(r => r.tie));
  const ok = x => x ? 'OK' : 'FAIL', cl = x => x ? 'ok' : 'bad', big = (a, c) => `<b>${a} <i>${c}</i></b>`;
  const card = ([c, h, body, key]) => `<div class="cell ${c}"${key ? ` data-k="tier" data-v="${key}"` : ''}><span>${h}</span>${body}</div>`;
  return `<div class="cells">${[
    [cl(all), 'Watchlist covered', big(`${watch}/${L.watchlistTotal}`, ok(all)) + small(`plus ${n - watch} more`), 'watch'],
    [cl(shown), 'Every ranked row has a value', big(`${n}/${n}`, ok(shown)) + small(`${usd(v[0])} down to ${usd(v[n - 1])}, in order`, `${ties} tie groups`)],
    [k ? cl(good) : '', 'Page vs board.json', big(k ? ok(good) : '…', k ? 'equal' : 'recomputing') + small(k ? `${k.equal}/${n} rows match Node, figures and steps` : 'board.json meanwhile', k && `factors multiply to value ${k.ident}/${n}`)],
    [cl(once), 'One closed path each', big(`${L.total - L.open}/${L.total}`, ok(once)) + small(L.lanes.map(l => `<a href="#/${/^(WA|PA|FL)/.test(l.lane) ? '?tier=' + l.lane.toLowerCase() : l.lane === 'ASIDE' ? 'aside' : 'traded'}" title="${esc(l.why)}">${l.count} ${l.lane.toLowerCase()}</a>`).join(' · '))],
    [cl(!leak), 'Held-out check, walk-forward', `<b>${x1(W.model_wf.median)} <i>median miss vs ${x1(W.flat_wf.median)} flat</i> <u class="${leak ? 'down' : 'up'}" title="${V.placebo.draws} hashed-noise draws">${leak ? 'PLACEBO LEAK' : 'placebo rejected'}</u></b>`
      + small(`mean ${vs(V.miss_wf, V.flat_wf)} · leave-one-out median ${vs(W.model_cv.median, W.flat_cv.median)}`, 'miss = e^|ln cap − ln model price|, held out',
        `odds Brier ${vs(O.brier_wf, O.base_wf, f3)} base · AUC ${f2(O.auc_wf)} · <abbr title="leave-one-out band, checked walk-forward">P25–P75 holds ${p0(V.in_band)}</abbr> (aim 50)`)]].map(card).join('')}</div>`;
}

function tr(r, top) {
  const f = r.farm, u = r.change_7d, ch = r.chains, tag = (c, t) => `<span class="tag ${c}">${t}</span>`, w = Math.max(3, Math.round(Math.log(r.implied_value_usd / 3e5) / Math.log(top / 3e5) * 40));
  return `<tr data-slug="${r.slug}" class="t${r.tie % 2}" title="${esc(r.why)}">${td('n', r.rank, r.rank_band.join('–') + ' · T' + r.tie)}${td('l', `<a href="#/p/${r.slug}">${esc(r.name)}</a>` + (r.watchlist ? tag('w', 'WATCH') : '') + (r.parented ? tag('p', 'PARENT') : '') + (r.twin ? tag('p', '≈' + esc(r.twin)) : '') + r.gaps.map(g => tag('d', 'NO\u00a0' + g)).join('') + (r.extrapolated ? tag('d', 'EXTRAP') : ''),
    `${r.category} · ${ch[0]}${ch.length > 1 ? ' +' + (ch.length - 1) : ''}`)}${td('n', usd(r.tvl_usd))}${td('n ' + (u > 0 ? 'up' : u < 0 ? 'down' : ''), change(u), x3(r.tvl_carried_usd / r.tvl_usd))}${td('n', mo(r.months_no_token))}`
    + td('n', r.multiple.toPrecision(3)) + td('n', usd(r.launch_value_usd)) + td('n', pct(r.launch_odds), [r.guard < 1 && pct(r.hazard) + '×½', r.peer_n < 5 && r.peer_n + ' peer' + (r.peer_n === 1 ? '' : 's')].filter(Boolean).join('<br>')) + td('n val', `<i style="width:${w}px"></i><b>${usd(r.implied_value_usd)}</b>`, rng(r.implied_p25_usd, r.implied_p75_usd))
    + td('f', call(f.call, f.call + ' ' + net(f.net_usd)), `needs ${p0(f.breakeven_odds)} odds`) + td('n ' + (f.net_per_hour > 0 ? 'up' : 'down'), signed(f.net_per_hour), `best ${usd(f.best_deposit)}`) + '</tr>';
}
// rail: best farms in view, what the calls rest on, held-out term tests
function rail(b, rows) {
  const F = b.farm, V = b.value, O = b.odds, dep = usd(b.scenario.deposit);
  const terms = (T, name, f, flat, h) => tbl('terms', ['<' + name, h, 'Walk', ''], T.table.map(e => [e.key === 'flat' ? flat : esc(e.label), f(e.cv), f(e.wf), flag(e)]));
  const flag = e => /noise|placebo/.test(e.key) ? '<b class="down">rejected</b>' : e.key === 'flat' ? 'base' : e.kept ? '<b class="up">kept</b>' : 'no';
  const best = [...rows].sort((x, y) => (y.farm.call === 'FARM') - (x.farm.call === 'FARM') || y.farm.net_per_hour - x.farm.net_per_hour).slice(0, 6);
  return `<aside class="rail"><section><h2>Best farms in view <span>${rows.filter(r => r.farm.call === 'FARM').length} FARM at ${dep}</span></h2>
${tbl('terms', ['<Protocol', 'Call', 'Net', '$ / h'], best.map(r => [`<a href="#/p/${r.slug}">${esc(r.name)}</a>${r.extrapolated ? ' <span class="mute">EXTRAP</span>' : ''}`, call(r.farm.call), net(r.farm.net_usd), signed(r.farm.net_per_hour)]))}
<p class="note">FARM rests on an assumed ${p0(F.trigger)} exit credit: ${each(F.credits, c => c.FARM)} FARM at ${each(F.credits, c => p0(c.credit))}.</p></section>
<section><h2>Held-out term tests</h2>${terms(V, `Launch value, ${V.families} tokens`, x2, 'Flat multiple', 'LOO')}
${terms(O, `Launch odds, ${O.peers} peers`, f3, 'Base rate', 'Fold')}
<p class="note">A term stays if both held-out misses fall (LOO: leave one token out; Fold: 10-fold; Walk: train on older, test on newer) and a noise placebo does not.</p></section></aside>`;
}
function drawBoard(b) {
  const rows = visible(b), col = COLS.find(c => c[0] === st.sort) || COLS[0], F = b.farm, name = k => CHIPS[k].find(x => x[0] === st[k])?.[1], cc = o => each(CALLS, c => o[c[0]]), chains = new Map();
  for (const r of b.rows) for (const c of r.chains) chains.set(c, (chains.get(c) || 0) + 1);
  const act = [st.q && `“${st.q}”`, name('tier'), st.cat, st.chain, name('quick'), name('call')].filter(Boolean), th = c => `<th data-k="sort" data-v="${c[0]}" class="${c[2] || ''}${c === col ? ' sorted' : ''}">${c[1]}${c === col ? (st.dir > 0 ? ' ▲' : ' ▼') : ''}</th>`;
  app.innerHTML = strip(b) + `<div class="controls">${tabs(b)}${search()}${sel('cat', 'Category', [...new Set(b.rows.map(r => r.category))].sort(), 'All categories')}${chips(b, 'tier', 'All ranked')}</div>
<div class="controls">${sel('chain', 'Chain', [...chains.keys()].sort((x, y) => chains.get(y) - chains.get(x) || (x < y ? -1 : 1)), 'All chains', c => `${c} (${chains.get(c)})`)}${chips(b, 'quick')}${chips(b, 'call', 'Any call')}
<label>Deposit ${sel('dep', 'Deposit', F.tiers, 0, usd)}</label><label>Drop share ${sel('share', 'Drop share', F.shares, 0, p0)}</label><button data-k="csv">CSV</button><button data-k="json">JSON</button>${query() ? '<button data-k="clear">Clear</button>' : ''}</div>
<div class="caption"><span>Showing <b>${rows.length} of ${b.rows.length}</b>${act.length ? ' · <b>' + esc(act.join(' + ')) + '</b>' : ''}</span>
<span>FARM / MARGINAL / SKIP at ${usd(b.scenario.deposit)}: ${cc(F.calls)} · at each best size: ${cc(F.best_calls)}</span></div>
<div class="layout"><div class="tablewrap"><table><thead><tr>${COLS.map(th).join('')}</tr></thead><tbody>${rows.map(r => tr(r, b.rows[0].implied_value_usd)).join('')}</tbody></table>${rows.length ? '' : '<p class="note">No protocol matches.</p>'}</div>${rail(b, rows)}</div>
<p class="fine"><b>Calls</b> FARM: net above $0, $${R.FARM_PER_HOUR} an hour, odds ${F.cover_min}× break-even, TVL not down 20% in 7 days · MARGINAL: net above $0 · SKIP: the rest. <b>Marks</b> PARENT: parent inferred · ≈TOKEN: traded sibling · NO field: default used · EXTRAP: TVL beyond the fit. P25–P75: held-out miss. T<i>n</i>: tie group, rows one rank band (${b.boot} refits) cannot separate.</p>`;
}

// the two lists behind the board: price-curve tokens, and protocols set aside
function drawList(b) {
  const L = b.ledger, V = b.value, T = view === 'traded', miss = f => Math.exp(Math.abs(Math.log(f.mcap / f.fit)));
  const rows = T ? V.peers.filter(f => has(f.name, f.key)).sort((x, y) => miss(y) - miss(x)) : L.setAside.filter(p => has(p.name, p.slug, p.reason, p.category));
  app.innerHTML = strip(b) + `<div class="controls">${tabs(b)}${search()}</div>
<div class="caption"><span>Showing <b>${rows.length} of ${T ? V.families : L.excluded}</b> ${T ? `token families, worst miss first · ${L.traded} protocols record a token, ${L.tradedPriced} with a market cap; grouped by ticker` : 'protocols · no token on DefiLlama, set aside by the house rule'}</span></div>
<div class="layout"><div class="tablewrap">${T ? tbl('led', ['<Token', '<Protocol', 'TVL', 'Market cap', 'Curve says', 'Off by'], rows.map(f => [esc(f.key), esc(f.name), usd(f.tvl), usd(f.mcap), usd(f.fit), x1(miss(f))]))
    : tbl('led', ['<Protocol', '<Why it is not ranked', '<Category', 'TVL'], rows.map(p => [esc(p.name), esc(p.reason), esc(p.category), usd(p.tvl_usd)]))}</div></div>
<p class="fine">${T ? `Off by is in-sample; held out, the curve misses by ${x1(V.miss_wf)} walk-forward, ${x1(V.miss_cv)} leave-one-out.` : 'Bridges, liquid staking, restaking, exchanges, wrapped and versioned names are wrappers or continuations, not launches. The rule is a guess, listed to be overruled.'}</p>`;
}

// export what the filters show
function save(json) {
  const K = [...COLS.map(c => c[0]), 'slug', 'category', 'lane', 'why', 'tie', 'rank_band', 'farm.chain', 'farm.call', 'farm.best_deposit', 'farm.best.call', 'farm.chance', 'farm.worst'], rows = visible(boardFor()), a = document.createElement('a');
  const csv = [[...K, 'farm_steps'], ...rows.map(r => [...K.map(k => get(r, k)), r.farm_steps.join(' | ')])].map(l => l.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
  a.href = URL.createObjectURL(new Blob([json ? J(rows) : csv])); a.download = `radar-${rows.length}-rows.${json ? 'json' : 'csv'}`; a.click();
}

// data-k names the state key, data-v (or a select's value) the new value
on('click', e => { const t = e.target.closest('[data-k]'), row = e.target.closest('tr[data-slug]'); if (t) { if (t.tagName !== 'SELECT') pick(t.dataset.k, t.dataset.v); } else if (row && !e.target.closest('a')) location.hash = '#/p/' + row.dataset.slug; });
on('change', e => { if (e.target.tagName === 'SELECT') pick(e.target.dataset.k, e.target.value); });
on('input', e => { if (e.target.id === 'q') { st.q = e.target.value; go(); const q = $('q'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); } });

function detail(b, slug) {
  const r = b.rows.find(x => x.slug === slug), V = b.value, O = b.odds, F = b.farm, back = `<a href="${hash('board')}">← Board${query() ? ' (filters kept)' : ''}</a>`;
  if (!r) { app.innerHTML = `<p class="note">${back} · ${esc(slug)} is not a ranked protocol</p>`; return; }
  const p = SNAP.protocols.find(x => x.slug === slug), sc = b.scenario, mit = Object.fromEntries(st.mit.split(',').filter(Boolean).map(k => [k, 1])), g = st.mit === START.mit ? r : { ...r, ...R.plan(priced ||= R.price(SNAP), slug, sc, mit) }, f = g.farm, px = pct(r.peers_with_token_now), py = pct(r.peers_with_token_later);
  const list = visible(b), at = list.indexOf(r), nb = (q, a) => q ? `<a href="#/p/${q.slug}">${a}</a>` : '';
  const near = V.peers.map(q => ({ ...q, d: Math.abs(Math.log(q.tvl / p.tvl_usd)) + (q.category === r.category ? 0 : .7) })).sort((a, c) => a.d - c.d).slice(0, 5);
  const parts = (l, t, what) => l.map(e => (e.key === 'base' ? what : t.table.find(x => x.key === e.key).label) + ' ×' + f2(e.factor)).join(' · '), band = `P25–P75 ${rng(r.implied_p25_usd, r.implied_p75_usd)}`;
  const MIT = [['trigger', 'Exit trigger'], ['half', 'Half deposit'], ['short', '6 months']], box = ([k, t]) => `<label><input type="checkbox" data-k="mit" data-v="${k}"${mit[k] ? ' checked' : ''}> ${t}</label>`;
  const line = (a, v, n, amt) => `<tr><td class="l">${a}</td><td class="n">${v}</td><td class="l why">${n}</td><td class="bars">${amt ? `<i class="bar" style="width:${Math.max(2, Math.round((Math.log10(amt) - 4) * 16.5))}%"></i>` : ''}</td></tr>`;
  app.innerHTML = `<p class="crumbs">${back}<span>${at < 0 ? '' : nb(list[at - 1], '‹ prev') + nb(list[at + 1], 'next ›')}</span></p>
<section class="hero"><div><div class="eyebrow">#${r.rank} of ${b.rows.length} · ${r.category} · ${p.chains.join(', ')}</div>
<h2>${esc(r.name)} ${call(f.call, f.call + ' ' + signed(f.net_usd))} ${call(f.best.call, 'best ' + usd(f.best_deposit) + ': ' + f.best.call + ' ' + signed(f.best.net_usd))}</h2><div class="mute">${esc(r.why)}; no token on DefiLlama (<span class="mono">${r.slug}</span>)</div></div>
<div class="worth"><div class="eyebrow">Implied value</div><div class="big">${usd(r.implied_value_usd)}</div><div class="mono mute">rank ${r.rank_band.join('–')} in ${b.boot} refits · tie group T${r.tie}, ${b.rows.filter(x => x.tie === r.tie).length} ranked · ${p0(f.chance)} chance of a net gain at ${usd(f.deposit_usd)}</div></div></section>
<div class="cols"><section class="card"><h2>How ${usd(r.implied_value_usd)} follows from the snapshot <span>bars: log scale</span></h2><table class="wf">
${line('TVL today', usd(p.tvl_usd), `DefiLlama ${b.as_of}`, p.tvl_usd)}
${line('7-day carry ×' + f3(r.tvl_carried_usd / r.tvl_usd), usd(r.tvl_carried_usd), `${change(p.change_7d)} in 7 days, carried 4 weeks at half that pace (capped at ±25%)${V.carry.used ? '' : '; not used, it failed the held-out test'}`, r.tvl_carried_usd)}
${line('Multiple ×' + f3(r.multiple), '', parts(r.value_factors, V, 'base') + ' (market cap per dollar of TVL)')}
${line('If launched', usd(r.launch_value_usd), `${usd(r.tvl_carried_usd)} × ${f3(r.multiple)} · P25–P75 ${rng(r.launch_p25_usd, r.launch_p75_usd)}`, r.launch_value_usd)}
${line('Peers with a token', px, `${r.months_no_token === null ? UNDATED_MONTHS + ' months, imputed' : mo(r.months_no_token) + ' months'}, ${r.peer_n} peers: ` + parts(r.odds_factors, O, 'base odds'))}
${line('Odds ×' + pct(r.launch_odds), '', `${py} 12 months on: (${py} − ${px}) / (1 − ${px}) = ${pct(r.hazard)}${r.guard < 1 ? ' × ' + r.guard + (r.twin ? ' (traded sibling ' + esc(r.twin) + ')' : ' (inferred parent)') : ''}`)}
${line('Implied value', usd(r.implied_value_usd), `${usd(r.launch_value_usd)} × ${pct(r.launch_odds)} · ${band}, the held-out multiple miss only`, r.implied_value_usd)}</table></section>
<section class="card"><h2>Nearest traded tokens <span>by TVL, same category first</span></h2>${tbl('wf', ['<Token', 'TVL', 'Cap', 'Curve says'], near.map(q => [`${esc(q.name)} <span class="mute">${esc(q.key)}</span>`, usd(q.tvl), usd(q.mcap), usd(q.fit)]))}</section></div>
<section class="card"><h2>Farm plan <span>${usd(f.deposit_usd)} on ${f.chain}, ${p0(sc.share)} of the launch to depositors, ${f.months} months${st.mit ? ', with ' + MIT.filter(m => mit[m[0]]).map(m => m[1].toLowerCase()).join(' + ') : ', no mitigation'}</span></h2>
<div class="mix">${tbl('grid', ['<Net by deposit', ...F.shares.map(s => p0(s) + ' drop'), 'Chance'], f.net_grid.map((n, i) => [usd(F.tiers[i]) + (F.tiers[i] === f.best_deposit ? ' <b>best</b>' : ''), ...n.map((x, j) => `<span class="${x > 0 ? 'up' : 'mute'}${F.tiers[i] === f.deposit_usd && F.shares[j] === sc.share ? ' cur' : ''}">${signed(x)}</span>`), p0(f.tiers[i].chance)]))}
${tbl('grid', ['<Main risks', 'Chance', 'Mean net'], [...f.risks.map(k => [esc(k.what), pct(k.chance), net(k.impact)]), ['Net loss, any cause', pct(1 - f.chance), 'worst ' + net(f.worst)]])}
${tbl('grid mits',['<' + MIT.map(box).join(' '), 'None', 'Selected'], [['Expected net', 'net_usd', net], ['Chance of gain', 'chance', p0], ['Net P10', 'p10', net], ['Net P50', 'p50', net], ['Net P90', 'p90', net], ['Worst case', 'worst', net], ['Call', 'call', call]].map(([t, k, fm]) => [t, fm(f.mit.none[k]), fm(f[k])]))}
<ul class="dates">${f.schedule.map(([d, w]) => `<li><b>${d}</b> ${w}</li>`).join('')}</ul></div>
${tiles([['drop', usd(f.drop_usd)], ['fees', usd(f.fees_usd)], ['holding', usd(f.hold_usd)], ['loss', usd(f.risk_usd)], ['hands-on', f1(f.hands_on_hours) + ' h'], ['break-even odds', p0(f.breakeven_odds)]])}
<p class="note">Tick a mitigation to price it: the trigger credits ${p0(F.trigger)} of the loss (assumed), half halves the deposit, 6 months uses the 6-month odds. A gain needs a launch and a big drop, so mitigations cut the loss, not the chance.</p>
<ol class="steps">${g.farm_steps.map(s => { const i = s.indexOf(': '), [n, ...h] = s.slice(0, i).split(' · '); return `<li><b>${esc(n)}</b> <u>${esc(h.join(' · '))}</u> ${esc(s.slice(i + 2))}</li>`; }).join('')}</ol></section>`;
  app.scrollTop = 0;
}

// start: paint board.json, then recompute here and check
onhashchange = route;
route();
setTimeout(() => { base = R.build(SNAP, null, (priced ||= R.price(SNAP))); proof = check(base); route(); }, 30);
})();
