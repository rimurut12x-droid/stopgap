// Stop-loss league table: run Stopgap on the tokens of CoinGecko's trending Solana pools.
// Usage: node scripts/league.mjs [count=20] [stopPct=20] [sizeUsd=1000]
// Writes docs/league.json and docs/LEAGUE.md.
import { writeFileSync } from 'node:fs';
import { loadEnv } from '../src/env.mjs';
import { makeCoingecko } from '../src/coingecko.mjs';
import { analyzeToken } from '../src/report.mjs';

loadEnv();
const [count = '20', stop = '20', size = '1000'] = process.argv.slice(2);
const cg = makeCoingecko();
const SKIP = new Set(['So11111111111111111111111111111111111111112', 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB']);

const mints = [];
for (let page = 1; page <= 3 && mints.length < Number(count); page++) {
  for (const p of await cg.trendingPools(page)) {
    const m = SKIP.has(p.baseMint) ? p.quoteMint : p.baseMint;
    if (m && !SKIP.has(m) && !mints.includes(m)) mints.push(m);
  }
}
const rows = [];
for (const mint of mints.slice(0, Number(count))) {
  try {
    const r = await analyzeToken({ mint, cg, sizeUsd: Number(size), stopPct: Number(stop), pages: 2 });
    const c = r.chosen;
    rows.push({
      mint,
      symbol: r.token.symbol,
      pool: r.pool.name,
      dex: r.pool.dex,
      depthUsd: r.depth.depthUsd,
      hours: (r.candles.to - r.candles.from) / 3600,
      hitRatePct: c.hitRatePct,
      belowStopPct: c.belowStopPct,
      farBelowPct: c.farBelowPct,
      avgLossPct: c.avgLossLatePct,
      bestCaseLossPct: c.avgLossPct,
      p90LossPct: c.p90LossLatePct,
      maxLossPct: c.maxLossLatePct,
      whipsawPct: c.whipsawPct,
      exitPct: c.hits ? c.exit.expectedPct : null,
      jupiterCostPct: r.depth.jupiter?.ok ? r.depth.jupiter.costPct : null,
      modelImpactPct: r.depth.modelImpactPct,
      risks: (r.chain?.risks || []).map((x) => x.id),
      transferFeePct: r.chain?.transferFeePct || 0,
    });
    console.log(`${r.token.symbol}: hit ${c.hitRatePct?.toFixed(0)}%, keeper avg ${c.avgLossLatePct?.toFixed(1)}%, worst ${c.maxLossLatePct?.toFixed(1)}%, below stop ${c.belowStopPct?.toFixed(0)}%`);
  } catch (e) {
    console.log(`${mint}: skipped (${e.message})`);
  }
}

const hit = rows.filter((r) => r.avgLossPct != null);
const med = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null;
};
const summary = {
  generatedAt: new Date().toISOString(),
  stopPct: Number(stop),
  sizeUsd: Number(size),
  tokens: rows.length,
  tokensStopped: hit.length,
  medianAvgLossPct: med(hit.map((r) => r.avgLossPct)),
  medianWorstLossPct: med(hit.map((r) => r.maxLossPct)),
  medianWhipsawPct: med(hit.map((r) => r.whipsawPct)),
  worst: [...hit].sort((a, b) => b.maxLossPct - a.maxLossPct)[0] || null,
  source: { coingecko: cg.plan, coingeckoCalls: cg.calls.count },
};
writeFileSync(new URL('../docs/league.json', import.meta.url), JSON.stringify({ summary, rows }, null, 2));

const f = (x, d = 1) => (x == null ? '–' : x.toFixed(d));
const md = [
  `# Stop-loss league: CoinGecko trending Solana tokens`,
  '',
  `Run of \`npm run league\` at ${summary.generatedAt.slice(0, 16).replace('T', ' ')} UTC. A ${stop}% stop sold by a keeper at the close of the minute it was hit, replayed from every one-minute candle of each token's deepest pool (about the last 1,000 to 2,000 minutes of trading), with a $${Number(size).toLocaleString('en-US')} position for the depth and fee part.`,
  '',
  `- Tokens tested: ${summary.tokens}. Stop was hit at least once on ${summary.tokensStopped}.`,
  `- Median average loss when a ${stop}% stop fired: **${f(summary.medianAvgLossPct)}%**. Median worst case: **${f(summary.medianWorstLossPct)}%**.`,
  `- Median share of stop-outs where the price came back to the entry within the horizon: **${f(summary.medianWhipsawPct)}%**.`,
  '',
  `| Token | Pool | Depth | Fired on | Sold below stop | Avg loss (keeper) | p90 loss | Worst | Whipsaw | Exit cost ($${Number(size).toLocaleString('en-US')}) | Jupiter impact | Mint risks |`,
  '|---|---|---|---|---|---|---|---|---|---|---|---|',
  ...rows.map((r) => `| ${r.symbol} | ${r.pool} (${r.dex}) | $${Math.round(r.depthUsd).toLocaleString('en-US')} | ${f(r.hitRatePct, 0)}% | ${f(r.belowStopPct, 0)}% | ${f(r.avgLossPct)}% | ${f(r.p90LossPct)}% | ${f(r.maxLossPct)}% | ${f(r.whipsawPct, 0)}% | ${f(r.exitPct)}% | ${f(r.jupiterCostPct, 2)}% | ${r.risks.join(', ') || 'none'} |`),
  '',
  'Data provided by [CoinGecko](https://www.coingecko.com?utm_source=stopgap&utm_medium=referral). Mint risks read from Solana. Jupiter impact is the price impact of a live quote for selling the position now.',
  '',
].join('\n');
writeFileSync(new URL('../docs/LEAGUE.md', import.meta.url), md);
console.log('\n', JSON.stringify(summary, null, 2));
