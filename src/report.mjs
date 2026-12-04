// One token, end to end: pick its deepest pool on CoinGecko, replay stops on minute candles,
// price the exit (gap + depth + fees), check the mint on Solana and a live Jupiter route.
import { gridReport, exitCost, biggestJumps, cpImpact } from './gap.mjs';
import { getMintRisks, jupiterSell } from './solana.mjs';

export const DEFAULT_STOPS = [0.05, 0.1, 0.15, 0.2, 0.3, 0.5];

export async function analyzeToken({ mint, cg, sizeUsd = 1000, stopPct = 20, pages = 3, poolAddress = null, withChain = true, onProgress = () => {} }) {
  onProgress('Finding the deepest pool on CoinGecko');
  const [token, pools] = [await cg.token(mint), await cg.tokenPools(mint)];
  if (!token) throw Object.assign(new Error('CoinGecko does not know this token on Solana.'), { status: 404 });
  const pool = (poolAddress && pools.find((p) => p.address === poolAddress)) || pools[0];
  if (!pool) throw Object.assign(new Error('CoinGecko lists no pool for this token.'), { status: 404 });
  const side = pool.baseMint === mint ? 'base' : 'quote';

  onProgress('Downloading minute candles from CoinGecko');
  const candles = await cg.minuteCandles(pool.address, { pages, side });
  if (candles.length < 30) throw Object.assign(new Error('Too little trading history to test a stop (fewer than 30 one-minute candles).'), { status: 422 });
  const spanSec = candles[candles.length - 1][0] - candles[0][0];
  const horizonSec = Math.max(3600, Math.min(86400, Math.floor(spanSec / 2)));

  onProgress('Replaying every stop distance');
  const stops = [...new Set([...DEFAULT_STOPS, stopPct / 100])].sort((a, b) => a - b);
  const grid = gridReport(candles, { stops, horizonSec, recoverSec: horizonSec });

  let chain = null;
  let jupiter = null;
  if (withChain) {
    onProgress('Reading the mint on Solana and asking Jupiter for a live route');
    chain = await getMintRisks(mint).catch((e) => ({ error: String(e.message || e), risks: [], transferFeePct: 0 }));
    const price = token.priceUsd || pool.priceUsd;
    if (price > 0 && token.decimals != null) {
      const amountRaw = BigInt(Math.floor((sizeUsd / price) * 10 ** token.decimals));
      jupiter = await jupiterSell(mint, amountRaw.toString()).catch((e) => ({ ok: false, error: String(e.message || e) }));
      // Jupiter's own price impact is measured against its live mid price, so it compares with the depth
      // model even when CoinGecko's last price and Jupiter's mid differ.
      if (jupiter.ok) jupiter.costPct = Number.isFinite(jupiter.priceImpactPct) ? jupiter.priceImpactPct : Math.max(0, (1 - jupiter.outUsd / sizeUsd) * 100);
    }
  }

  const transferFeePct = chain?.transferFeePct || 0;
  // Jupiter splits a sale across pools, so depth is the token's liquidity across all of them.
  const depthUsd = Math.max(token.reserveUsd || 0, pool.reserveUsd);
  const poolFeePct = pool.feePct ?? 0.25;
  const rows = grid.map((g) => ({
    ...g,
    exit: exitCost({ stopPct: g.stopPct, overshootPct: g.hits ? g.avgLossLatePct - g.stopPct : 0, sizeUsd, reserveUsd: depthUsd, poolFeePct, transferFeePct }),
    exitWorst: exitCost({ stopPct: g.stopPct, overshootPct: g.hits ? g.p90LossLatePct - g.stopPct : 0, sizeUsd, reserveUsd: depthUsd, poolFeePct, transferFeePct }),
  }));
  const chosen = rows.find((r) => Math.abs(r.stopPct - stopPct) < 1e-9);

  return {
    mint,
    token,
    pool: { ...pool, side },
    otherPools: pools.slice(1, 4).map((p) => ({ name: p.name, dex: p.dex, reserveUsd: p.reserveUsd, address: p.address })),
    sizeUsd,
    stopPct,
    candles: { count: candles.length, from: candles[0][0], to: candles[candles.length - 1][0], horizonSec },
    rows,
    chosen,
    jumps: biggestJumps(candles, 5),
    depth: {
      depthUsd,
      modelImpactPct: cpImpact(sizeUsd, depthUsd) * 100,
      poolOnlyImpactPct: cpImpact(sizeUsd, pool.reserveUsd) * 100,
      poolFeePct,
      poolFeeAssumed: pool.feePct == null,
      jupiter,
    },
    chain,
    // A thinned copy for the chart: at most ~600 points.
    series: thin(candles, 600),
    generatedAt: new Date().toISOString(),
    source: { coingecko: cg.plan, coingeckoCalls: cg.calls.count },
  };
}

function thin(c, n) {
  if (c.length <= n) return c.map(([t, o, h, l, cl]) => [t, o, h, l, cl]);
  const k = Math.ceil(c.length / n);
  const out = [];
  for (let i = 0; i < c.length; i += k) {
    const g = c.slice(i, i + k);
    out.push([g[0][0], g[0][1], Math.max(...g.map((x) => x[2])), Math.min(...g.map((x) => x[3])), g[g.length - 1][4]]);
  }
  return out;
}
