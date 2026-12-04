// A wallet's positions: token balances read from Solana, priced with CoinGecko.
import { rpc } from './solana.mjs';

const PROGRAMS = ['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'];
const CASH = new Set(['EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', 'So11111111111111111111111111111111111111112']);

export async function walletHoldings(owner, cg, { minUsd = 5, max = 12 } = {}) {
  const balances = new Map();
  for (const programId of PROGRAMS) {
    const r = await rpc('getTokenAccountsByOwner', [owner, { programId }, { encoding: 'jsonParsed' }]);
    for (const { account } of r.value) {
      const i = account.data.parsed.info;
      const amt = Number(i.tokenAmount.uiAmountString);
      if (amt > 0 && !CASH.has(i.mint)) balances.set(i.mint, (balances.get(i.mint) || 0) + amt);
    }
  }
  const mints = [...balances.keys()];
  const prices = new Map();
  for (let k = 0; k < mints.length && k < 300; k += 30) {
    const body = await cg.get(`/networks/solana/tokens/multi/${mints.slice(k, k + 30).join(',')}`);
    for (const t of body?.data || []) {
      const a = t.attributes;
      prices.set(a.address, { symbol: a.symbol, name: a.name, priceUsd: Number(a.price_usd || 0), image: a.image_url && a.image_url !== 'missing.png' ? a.image_url : null, reserveUsd: Number(a.total_reserve_in_usd || 0) });
    }
  }
  const holdings = mints
    .map((mint) => {
      const p = prices.get(mint);
      return p ? { mint, amount: balances.get(mint), ...p, valueUsd: balances.get(mint) * p.priceUsd } : null;
    })
    .filter((h) => h && h.valueUsd >= minUsd)
    .sort((a, b) => b.valueUsd - a.valueUsd)
    .slice(0, max);
  return { owner, holdings, tokenAccounts: mints.length };
}
