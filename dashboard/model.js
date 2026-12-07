/* Model: the launch odds, then every pre-token protocol priced and the board written. Pure: no clock, network or randomness. */
'use strict';

// The launch odds: traded families (y = 1) against ranked protocols (y = 0); the placebo must be rejected.
const ODDS_TERMS = [
  { key: 'age', label: 'Months, no token', columns: (f) => [monthsLog(f)] },
  { ...COMMON_TERMS.size, label: 'TVL tier (log)' },
  COMMON_TERMS.category, COMMON_TERMS.growth,
];
const ODDS_NOISE = { key: 'placebo', label: 'Placebo (noise)', columns: (f) => [seeded(f.tvl)() - 0.5] };
// no listed_at: priced at the neutral age, never fitted or scored
const fitOdds = (all, terms, cats) => { const d = designFor(terms, cats), items = all.filter((f) => f.months !== null); return { d, b: fitRidgeLogit(items.map(d.row), items.map((f) => f.y), d.penalty) }; };
const oddsP = (m, f) => sigmoid(dot(m.d.row(f), m.b));

// area under the ROC curve of [p, y] pairs (0.5 = no skill)
const oddsAuc = (P) => { const s = [...P].sort((a, b) => a[0] - b[0]), n = sum(s.map((e) => e[1])); return (sum(s.map((e, i) => e[1] * (i + 1))) - (n * (n + 1)) / 2) / (n * (s.length - n)); };

// token share now and h months on (12 by default); hazard = launch odds
const oddsAt = (fit, peer, h = SCENARIO.months) => { const at = (extra) => oddsP(fit, { ...peer, months: (peer.months ?? UNDATED_MONTHS) + extra }), now = at(0), later = at(h);
  return { now, later, hazard: clamp((later - now) / (1 - now), 0.005, 0.6) }; };

function oddsStage(pop) {
  const cats = [...new Set(pop.map((f) => f.category))].sort();
  // held-out Brier; the predictions [p, y] are kept for the AUC
  const run = chooseTerms([...ODDS_TERMS, ODDS_NOISE], (terms) => heldOut(pop, 10, (tr) => fitOdds(tr, terms, cats), (m, f) => (f.months === null ? null : [oddsP(m, f), f.y]), (e) => (e[0] - e[1]) ** 2));
  return { run, fit: fitOdds(pop, run.kept, cats), cats, pop };
}
function oddsRefit(O, resample) { const fit = fitOdds(resample(O.pop), O.run.kept, O.cats); return (peer) => oddsAt(fit, peer).hazard; }

const oddsRow = (r, { O }) => { const a = monthsLog(r.peer), same = O.pop.filter((f) => f.months !== null && f.category === r.peer.category && Math.abs(monthsLog(f) - a) < 0.6 && f.tvl !== r.peer.tvl);
  return { launch_odds: round(r.odds, 4), hazard: round(r.hazard, 4), guard: r.guard, peers_with_token_now: round(r.now, 3), peers_with_token_later: round(r.later, 3),
    peer_n: same.length, odds_factors: factorParts(O.fit, r.peer) }; };
function oddsSection({ O }) {
  const R = O.run, F = R.final, table = R.table;
  return { kept: valueKeys(R), table, brier_wf: round(F.wf, 4), base_wf: table[0].wf, auc_wf: round(oddsAuc(F.wfMisses), 3), placebo: table.at(-1),
    peers: O.pop.length };
}

const BOOT = 200, GUARD = 0.5; // GUARD halves the odds for a traded sibling name or an inferred parent

/** Every pre-token row priced and sorted; its rank band comes from BOOT seeded refits on resampled tokens and peers, terms fixed. */
function price(snap) {
  const buckets = sortIntoBuckets(snap), fams = groupTradedTokens(snap), V = valueStage(fams.filter((f) => f.mcap > 0 && f.tvl > 0));
  const pop = [...fams.map((f) => ({ ...f, y: 1 })), ...buckets.ranked.map((p) => ({ ...asPeer(p, snap.as_of), y: 0 }))], O = oddsStage(pop);
  const sibling = new Map(fams.filter((f) => f.leadWord.length >= 4).map((f) => [f.leadWord, f])), parented = new Set(buckets.parented);
  const rows = buckets.ranked.map((p) => {
    const peer = asPeer(p, snap.as_of), { tvl4w, g, multiple } = valuePrice(V, peer), { now, later, hazard } = oddsAt(O.fit, peer);
    const twin = sibling.get(firstWord(p.name)), guard = twin || parented.has(p) ? GUARD : 1, launchValue = tvl4w * multiple;
    return { p, peer, g, tvl4w, multiple, launchValue, now, later, hazard, guard, twin, parent: parented.has(p), odds: hazard * guard, odds6: oddsAt(O.fit, peer, 6).hazard * guard, implied: launchValue * hazard * guard };
  }).sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : 1));
  const rand = seeded(20261214), resample = (a) => a.map(() => a[Math.floor(rand() * a.length)]), ranks = rows.map(() => []);
  for (let b = 0; b < BOOT; b++) {
    const multipleOf = valueRefit(V, resample), hazardOf = oddsRefit(O, resample);
    const vals = rows.map((r) => r.tvl4w * multipleOf(r) * hazardOf(r.peer) * r.guard);
    vals.forEach((v, i) => ranks[i].push(1 + vals.filter((w) => w > v).length));
  }
  rows.forEach((r, i) => { r.band = [0.1, 0.9].map((q) => Math.round(quantile(ranks[i], q))); });
  let head = 0, group = 0; // a tie group: the rows a group head's rank band cannot separate from it
  rows.forEach((r, i) => { if (!i || i + 1 > rows[head].band[1]) { head = i; group++; } r.tie = group; });
  return { buckets, watch: new Set(snap.watchlist), V, O, rows, asOf: snap.as_of };
}

function build(snap, scenario, priced) {
  const sc = { ...SCENARIO, ...scenario }, run = priced || price(snap);
  const rows = run.rows.map((r, i) => ({ rank: i + 1, ...ledgerRow(r, run), ...valueRow(r, run), ...oddsRow(r, run), implied_value_usd: Math.max(1, Math.round(r.implied)), rank_band: r.band, ...farmRow(r, run, sc) }));
  return { as_of: run.asOf, scenario: sc, boot: BOOT, rows, value: valueSection(run), odds: oddsSection(run), ledger: ledgerSection(run, snap, rows), farm: farmSection(rows) };
}

/** One protocol's farm plan with the given mitigations on (the page recomputes it on a click). */
const plan = (run, slug, sc, mit) => farmRow(run.rows.find((r) => r.p.slug === slug), run, sc, mit);

globalThis.Radar = { build, price, plan, usd, SCENARIO, FARM_PER_HOUR };
