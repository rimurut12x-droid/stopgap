// Usage: node scripts/check.mjs <mint> [sizeUsd=1000] [stopPct=20] [--json out.json]
import { writeFileSync } from 'node:fs';
import { loadEnv } from '../src/env.mjs';
import { makeCoingecko } from '../src/coingecko.mjs';
import { analyzeToken } from '../src/report.mjs';
import { isValidAddress } from '../src/solana.mjs';

loadEnv();
const jsonOut = process.argv.includes('--json') ? process.argv[process.argv.indexOf('--json') + 1] : null;
const args = process.argv.slice(2).filter((a) => !a.startsWith('--') && a !== jsonOut);
const [mint, size = '1000', stop = '20'] = args;
if (!isValidAddress(mint || '')) {
  console.error('Usage: node scripts/check.mjs <mint> [sizeUsd] [stopPct]');
  process.exit(1);
}
const r = await analyzeToken({ mint, cg: makeCoingecko(), sizeUsd: Number(size), stopPct: Number(stop), onProgress: (s) => process.stderr.write(`${s}\n`) });
const f = (x, d = 1) => (x == null ? '-' : x.toFixed(d));
const hrs = (r.candles.to - r.candles.from) / 3600;
console.log(`\n${r.token.symbol} (${r.token.name}) via ${r.pool.name} on ${r.pool.dex}, reserve $${Math.round(r.pool.reserveUsd).toLocaleString()}, fee ${r.depth.poolFeePct}%`);
console.log(`${r.candles.count} minute candles over ${hrs.toFixed(1)} h, horizon ${r.candles.horizonSec / 3600} h\n`);
console.log(`stop  hit%  below%  avgLoss  avgOver  p90Over  lateAvg  whipsaw%  exit($${size})`);
for (const x of r.rows) {
  console.log(
    [f(x.stopPct, 0).padStart(4), f(x.hitRatePct).padStart(4), f(x.belowStopPct).padStart(7), f(x.avgLossPct).padStart(7), f(x.avgOvershootPct, 2).padStart(7), f(x.p90OvershootPct, 2).padStart(7), f(x.avgOvershootLatePct, 2).padStart(7), f(x.whipsawPct).padStart(8), f(x.exit.expectedPct, 2)].join('  '),
  );
}
console.log('\nWorst jumps:', r.jumps.map((j) => `${new Date(j.t * 1000).toISOString().slice(5, 16)} ${f(j.changePct)}% after ${Math.round(j.silenceSec / 60)}m`).join(' | '));
console.log('Depth: model impact', `${f(r.depth.modelImpactPct, 2)}%`, 'Jupiter', r.depth.jupiter?.ok ? `${f(r.depth.jupiter.costPct, 2)}% via ${r.depth.jupiter.route.join('>')}` : r.depth.jupiter?.error);
console.log('Chain:', r.chain?.risks.map((x) => x.id).join(', ') || 'no mint risks', 'transfer fee', r.chain?.transferFeePct, '%');
console.log('CoinGecko', r.source);
if (jsonOut) writeFileSync(jsonOut, JSON.stringify(r, null, 2));
