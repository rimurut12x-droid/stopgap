// Stopgap server: static UI, token checks and wallet holdings.
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnv } from './src/env.mjs';
import { makeCoingecko } from './src/coingecko.mjs';
import { analyzeToken } from './src/report.mjs';
import { isValidAddress } from './src/solana.mjs';
import { walletHoldings } from './src/wallet.mjs';

loadEnv();
const ROOT = fileURLToPath(new URL('.', import.meta.url));
const PORT = Number(process.env.PORT || 8790);
const cg = makeCoingecko();
const cache = new Map();
const CACHE_MS = 5 * 60 * 1000;
const inflight = new Map();
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers });
  res.end(JSON.stringify(body));
}

async function cached(key, fn) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
  if (inflight.has(key)) return inflight.get(key);
  const p = fn()
    .then((value) => (cache.set(key, { at: Date.now(), value }), value))
    .finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

const num = (v, def, lo, hi) => {
  const n = Number(v ?? def);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : def;
};

async function serveStatic(pathname, res) {
  const file = normalize(join(ROOT, 'public', pathname === '/' ? 'index.html' : pathname));
  if (!file.startsWith(join(ROOT, 'public'))) return send(res, 403, { error: 'Forbidden' });
  try {
    if (!(await stat(file)).isFile()) throw new Error('not a file');
    res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream', 'cache-control': 'public, max-age=300' });
    res.end(await readFile(file));
  } catch {
    send(res, 404, { error: 'Not found' });
  }
}

export const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const p = url.pathname;
  try {
    if (p === '/api/health') return send(res, 200, { ok: true, coingecko: cg.plan });
    if (p === '/api/check') {
      const mint = url.searchParams.get('mint');
      if (!isValidAddress(mint || '')) return send(res, 400, { error: 'That is not a Solana token address.' });
      const sizeUsd = num(url.searchParams.get('size'), 1000, 1, 10_000_000);
      const stopPct = num(url.searchParams.get('stop'), 20, 1, 90);
      const r = await cached(`${mint}:${sizeUsd}:${stopPct}`, () => analyzeToken({ mint, cg, sizeUsd, stopPct }));
      return send(res, 200, r);
    }
    if (p === '/api/wallet') {
      const address = url.searchParams.get('address');
      if (!isValidAddress(address || '')) return send(res, 400, { error: 'That is not a Solana wallet address.' });
      return send(res, 200, await cached(`w:${address}`, () => walletHoldings(address, cg)));
    }
    if (p === '/api/sample') {
      const f = new URL('./docs/sample-check.json', import.meta.url);
      if (!existsSync(f)) return send(res, 404, { error: 'No sample yet' });
      return send(res, 200, JSON.parse(readFileSync(f, 'utf8')));
    }
    if (p === '/api/league') {
      const f = new URL('./docs/league.json', import.meta.url);
      if (!existsSync(f)) return send(res, 404, { error: 'No league yet' });
      return send(res, 200, JSON.parse(readFileSync(f, 'utf8')));
    }
    if (req.method === 'GET') return serveStatic(p, res);
    send(res, 405, { error: 'Method not allowed' });
  } catch (err) {
    send(res, err.status || 500, { error: String(err.message || err) });
  }
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  server.listen(PORT, () => console.log(`Stopgap on http://localhost:${PORT} (CoinGecko: ${cg.plan})`));
}
