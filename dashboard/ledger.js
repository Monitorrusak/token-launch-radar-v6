/* The ledger: every protocol in one bucket (ranked, traded or set aside by a stated rule); traded tokens grouped by ticker. */
'use strict';

const SET_ASIDE = ['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX'];
const NAME_REASONS = [[/\s([Vv]\d+(\.\d+)?|\d+\.\d+)$/, 'Versioned name'], [/\b(wrapped|staked|staking)\b/i, 'Wrapped or staked name'], [/^(binance|coinbase|bybit|kraken|bitget|okx|bitfinex|gemini)/i, 'Exchange product']];
const hasToken = (p) => p.gecko_id !== null || p.symbol !== null;
const setAsideReason = (p) => (SET_ASIDE.includes(p.category) ? p.category : NAME_REASONS.find(([re]) => re.test(p.name))?.[1] ?? null);
const monthsSince = (date, asOf) => (date ? round((Date.parse(asOf) - Date.parse(date)) / 864e5 / 30.44, 1) : null);
function sortIntoBuckets(snap) {
  const listed = (p) => snap.watchlist.includes(p.slug), b = { traded: [], setAside: [], ranked: [] };
  for (const p of snap.protocols) (hasToken(p) ? b.traded : setAsideReason(p) ? b.setAside : b.ranked).push(p);
  b.watchlist = b.ranked.filter(listed);
  b.parented = b.ranked.filter((p) => !listed(p) && p.tvl_usd >= snap.floor_usd); // a parent is inferred, never read
  return b;
}

const tickerOf = (p) => p.symbol || p.gecko_id, tvlOf = (ps) => sum(ps.map((p) => p.tvl_usd));
const firstWord = (name) => name.toLowerCase().match(/[a-z0-9]+/)?.[0] ?? '';
/** Protocols sharing a ticker are one token: TVL adds, the market cap is the token's. */
function groupTradedTokens(snap) {
  const bySymbol = Map.groupBy(snap.protocols.filter(hasToken), tickerOf);
  return [...bySymbol].sort(([a], [b]) => (a < b ? -1 : 1)).flatMap(([key, all]) => {
    const members = all.filter((p) => !SET_ASIDE.includes(p.category)); // bridge, staking and exchange products add no TVL
    if (!members.length) return [];
    const lead = members.reduce((a, p) => (p.tvl_usd > a.tvl_usd ? p : a)), withChange = members.filter((p) => p.change_7d !== null);
    return { key, name: lead.name, category: lead.category || 'Other', members: members.length, tvl: tvlOf(members), mcap: Math.max(0, ...all.map((p) => p.mcap_usd || 0)),
      growth: withChange.length ? sum(withChange.map((p) => p.change_7d * p.tvl_usd)) / tvlOf(withChange) : 0, months: monthsSince(members.map((p) => p.listed_at).filter(Boolean).sort()[0], snap.as_of),
      chains: new Set(members.flatMap((p) => p.chains)).size, leadWord: firstWord(lead.name) };
  });
}

const asPeer = (p, asOf) => ({ tvl: p.tvl_usd, growth: p.change_7d ?? 0, months: monthsSince(p.listed_at, asOf), chains: Math.max(1, p.chains.length), category: p.category || 'Other', members: 1 });

// every protocol ends on one closed path: a lane and its reason; a missing field names its default
const LANES = { WATCH: 'on the watchlist, ranked', PARENT: 'at or above the floor, parent inferred, ranked', FLOOR: 'below the floor, ranked: the floor is not a ceiling',
  TOKEN: 'a token with a market cap: sets the price curve, not ranked', NOCAP: 'a token, no mcap_usd: counted, never priced or ranked', ASIDE: 'a wrapper or continuation by the house rule' };
const GAPS = { listed_at: `listed_at missing: age imputed at ${UNDATED_MONTHS} months, kept out of the odds fit`, change_7d: 'change_7d missing: growth taken as 0' };
const ledgerRow = (r, run) => { const lane = run.watch.has(r.p.slug) ? 'WATCH' : r.parent ? 'PARENT' : 'FLOOR', gaps = [r.peer.months === null && 'listed_at', r.p.change_7d === null && 'change_7d'].filter(Boolean);
  return { slug: r.p.slug, name: r.p.name, category: r.p.category || 'Other', chains: r.p.chains, tvl_usd: r.p.tvl_usd, change_7d: r.p.change_7d, months_no_token: r.peer.months, watchlist: lane === 'WATCH', parented: r.parent, twin: r.twin?.key ?? null,
    lane, gaps, tie: r.tie, why: [LANES[lane], r.guard < 1 && `odds halved (${r.twin ? 'name starts like traded token ' + r.twin.key : 'parent inferred'})`, ...gaps.map((g) => GAPS[g])].filter(Boolean).join('; ') }; };
function ledgerSection(run, snap, rows) {
  const B = run.buckets, n = snap.protocols.length, setAside = B.setAside.map((p) => ({ slug: p.slug, name: p.name, category: p.category || 'Other', tvl_usd: p.tvl_usd, reason: setAsideReason(p) })).sort((a, b) => b.tvl_usd - a.tvl_usd);
  const priced = B.traded.filter((p) => p.mcap_usd > 0).length, at = (l) => rows.filter((r) => r.lane === l).length;
  const lanes = [['WATCH', at('WATCH')], ['PARENT', at('PARENT')], ['FLOOR', at('FLOOR')], ['TOKEN', priced], ['NOCAP', B.traded.length - priced], ['ASIDE', setAside.length]].map(([lane, count]) => ({ lane, count, why: LANES[lane] }));
  return { ranked: B.ranked.length, watchlist: B.watchlist.length, watchlistTotal: snap.watchlist.length, traded: B.traded.length, tradedPriced: priced,
    setAside, excluded: setAside.length, total: n, lanes, open: n - sum(lanes.map((l) => l.count)) + rows.filter((r) => !r.why).length };
}
