// Read-only Solana reads that change what a stop-loss can do:
// - freeze authority: the creator can freeze your account, and then no stop fills at all
// - Token-2022 transfer fee: taken out of every sale, on top of the stop
// - transfer hook / permanent delegate / pausable: the creator's code or key sits in your exit path
// And a live Jupiter sell quote, to check the pool-depth model against a real route.
import { PublicKey } from '@solana/web3.js';

export const RPC_URL = () => process.env.SOLANA_RPC_URL || 'https://api.mainnet-beta.solana.com';
export const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function rpc(method, params, { url = RPC_URL(), retries = 5 } = {}) {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) }).catch((e) => ({ status: 0, err: e }));
    if (res.status === 429 || res.status >= 500 || res.status === 0) {
      if (attempt >= retries) throw new Error(`RPC ${method}: HTTP ${res.status}`);
      await sleep(500 * 2 ** attempt);
      continue;
    }
    const body = await res.json();
    if (body.error) throw new Error(`RPC ${method}: ${body.error.message}`);
    return body.result;
  }
}

export function isValidAddress(s) {
  try {
    return new PublicKey(s).toBase58() === s;
  } catch {
    return false;
  }
}

/** Pure: turn a jsonParsed mint into the exit risks a trader needs to know. */
export function mintRisks(parsed, { program } = {}) {
  const info = parsed?.info || {};
  const ext = {};
  for (const e of info.extensions || []) ext[e.extension] = e.state ?? true;
  const tf = ext.transferFeeConfig;
  const fee = tf ? Number((tf.newerTransferFee || tf.olderTransferFee)?.transferFeeBasisPoints || 0) / 100 : 0;
  const risks = [];
  if (info.freezeAuthority) risks.push({ id: 'freeze', severity: 'high', text: 'The creator can freeze your token account. A frozen account cannot sell, so no stop-loss would fill.' });
  if (fee > 0) risks.push({ id: 'transfer-fee', severity: fee >= 1 ? 'high' : 'medium', text: `Every transfer pays a ${fee}% Token-2022 fee, taken out of your exit on top of the stop.` });
  if (ext.transferHook?.programId) risks.push({ id: 'hook', severity: 'high', text: 'Every transfer runs the creator\'s own program (transfer hook). It can make sells fail.' });
  if (ext.permanentDelegate?.delegate) risks.push({ id: 'delegate', severity: 'high', text: 'The creator holds a permanent delegate: they can move or burn your tokens.' });
  if (ext.pausableConfig?.paused) risks.push({ id: 'paused', severity: 'high', text: 'Transfers are paused right now.' });
  else if (ext.pausableConfig) risks.push({ id: 'pausable', severity: 'medium', text: 'The creator can pause all transfers.' });
  if (ext.defaultAccountState?.accountState === 'frozen') risks.push({ id: 'default-frozen', severity: 'high', text: 'New token accounts start frozen.' });
  if (info.mintAuthority) risks.push({ id: 'mint', severity: 'medium', text: 'The creator can still mint more, which can sink the price faster than a stop can react.' });
  return { program: program || null, mintAuthority: info.mintAuthority || null, freezeAuthority: info.freezeAuthority || null, transferFeePct: fee, risks };
}

export async function getMintRisks(mint) {
  const r = await rpc('getAccountInfo', [mint, { encoding: 'jsonParsed' }]);
  if (!r.value) return null;
  return mintRisks(r.value.data.parsed, { program: r.value.owner });
}

/**
 * Live Jupiter quote for selling `amountRaw` of `mint` into USDC.
 * Returns the USD received and Jupiter's own price-impact estimate.
 */
export async function jupiterSell(mint, amountRaw) {
  const url = `${process.env.JUPITER_QUOTE_URL || 'https://lite-api.jup.ag/swap/v1/quote'}?inputMint=${mint}&outputMint=${USDC}&amount=${amountRaw}&slippageBps=5000&restrictIntermediateTokens=true`;
  const res = await fetch(url);
  if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
  const q = await res.json();
  if (q.error || !q.outAmount) return { ok: false, error: q.error || 'no route' };
  return {
    ok: true,
    outUsd: Number(q.outAmount) / 1e6,
    priceImpactPct: Number(q.priceImpactPct || 0) * 100,
    route: (q.routePlan || []).map((r) => r.swapInfo?.label).filter(Boolean),
  };
}
