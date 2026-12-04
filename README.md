# Stopgap

**Your stop-loss is a wish. Stopgap shows what it fills at.**

You set a stop at −20% on a thin Solana token. Price does not walk down to it: it
jumps past it between two trades, and the stop-loss bot sells a minute later at
whatever is left. Then it sells into a shallow pool, pays the pool fee, and maybe a
Token-2022 transfer fee the token's creator wrote into the mint.

Stopgap replays your stop on **every minute of a token's real trading history**
(about 3,000 one-minute candles from CoinGecko), and tells you:

- how often a stop at that distance fired,
- what it actually filled at (best case, a keeper one minute late, and the minute's low),
- how often the keeper sold below the stop price, and how far below,
- how often the price came back to your entry after you were stopped out,
- what selling your position costs after pool depth, pool fee and transfer fee,
- whether anything on-chain (freeze authority, transfer fee, transfer hook,
  permanent delegate, pause) can stop the exit from filling at all,
- and how all of that compares with a live Jupiter route right now.

**Demo video (1 min):** https://youtu.be/Hijh0ZIE7uA

![Stopgap result](docs/screenshot-result.png)

Built for **Long Tail: a CoinGecko API hackathon on Solana**, Trading & Financial
Markets track. Everything here was built from 4 Dec 2026. It is read-only: it never
signs, trades or holds funds.

## What it found on today's trending tokens

`npm run league` on CoinGecko's trending Solana pools (4 Dec 2026, 06:31 UTC, 9 tokens
with enough history, public API). A 20% stop, sold by a keeper at the close of the
minute it was hit, replayed from every minute of each token's deepest pool:

- It fired on every one of the 9 tokens.
- On the median token the **worst fill was −29.9%**, and the full exit of a $1,000
  position (fill, depth, pool fee) cost **23.8%**, not 20%.
- On the median token, **65% of stop-outs were followed by the price coming back to
  the entry** within the horizon: the stop sold near the bottom.
- Worst case: QEPE. Average keeper fill **−31.8%**, worst **−45.7%**, one minute that
  fell 51%, and the price came back after 99% of stop-outs.

![League table](docs/screenshot-league.png)

Full table: [docs/LEAGUE.md](docs/LEAGUE.md). Example result: [docs/sample-check.json](docs/sample-check.json)
(open it in the app with **See an example**).

## How it works

1. **Pick the market.** `tokens/{mint}/pools` lists every pool that trades the
   token. Stopgap takes the deepest one and the token's total liquidity across all
   pools (Jupiter splits sales across them).
2. **Download minute history.** `pools/{pool}/ohlcv/minute`, 1,000 candles per
   call, paged back with `before_timestamp` (3 pages by default, about 2 days for an
   active token, longer for a quiet one). Minutes with no trades have no candle, and
   those silences are where gaps come from.
3. **Replay the stop from every minute.** Each candle close is a possible entry. The
   first later candle whose low touches the stop is the trigger. Three fills:
   - *best case*: a trade exactly at the stop (or the candle's open, if it opened
     below the stop; CoinGecko minute candles open at the previous close, so in
     practice this is the stop price);
   - *keeper*: the close of the trigger minute. This is how stop-loss bots on Solana
     work: they see the price, then send a swap. **This is the headline number.**
   - *at the low*: the worst trade inside the trigger minute.
   It also records whether the price came back to the entry within the horizon
   (the stop sold the bottom), and keeps the worst distinct crashes with timestamps.
4. **Price the exit.** Starting from the keeper fill, sell what is left into a
   constant-product pool of the token's total liquidity, then pay the pool fee (from
   CoinGecko) and the Token-2022 transfer fee (from the mint on Solana).
5. **Check the chain and the route.** Read the mint on Solana for exit blockers, and
   ask Jupiter for a live quote for the same position, to compare with the depth model.

All of steps 3 and 4 are pure functions in [`src/gap.mjs`](src/gap.mjs), unit tested
in [`test/gap.test.mjs`](test/gap.test.mjs).

## How CoinGecko API is used

| Endpoint | Used for |
|---|---|
| `GET /onchain/networks/solana/tokens/{mint}` | Name, symbol, decimals, price, total liquidity across pools. |
| `GET /onchain/networks/solana/tokens/{mint}/pools` | Every pool that trades the token: depth, pool fee, DEX. The deepest one supplies the candles. |
| `GET /onchain/networks/solana/pools/{pool}/ohlcv/minute?aggregate=1&limit=1000&before_timestamp=…` | The minute history every stop is replayed on, paged back 3,000 candles. This is the core of the product. |
| `GET /onchain/networks/solana/tokens/multi/{mints}` | Prices for every position in a wallet (wallet mode). |
| `GET /onchain/networks/solana/trending_pools` | The tokens in the league table. |

Set `CG_API_KEY` with `CG_PLAN=pro` (the hackathon Analyst key) or `CG_PLAN=demo`.
Without a key Stopgap uses CoinGecko's public onchain API (GeckoTerminal), which has
the same data at a lower rate limit; everything in this README was produced that
way. CoinGecko is attributed next to the data in the UI.

## How Solana is used

- **Mint checks** (`src/solana.mjs`, `getAccountInfo` jsonParsed): freeze authority
  (a frozen account cannot sell, so no stop fills), Token-2022 `transferFeeConfig`
  (subtracted from every exit), `transferHook`, `permanentDelegate`, `pausableConfig`,
  `defaultAccountState`, and a live mint authority.
- **Wallet mode** (`src/wallet.mjs`): paste or connect a wallet (Phantom, Solflare,
  Backpack; connect only, nothing is signed). Token balances from
  `getTokenAccountsByOwner` on SPL Token and Token-2022, priced with CoinGecko. Click
  a position to test a stop at its real size.
- **Live route**: a Jupiter quote for selling the same position into USDC right now,
  shown next to the model.

## Run it

Requirements: Node 20 or newer.

```bash
git clone https://github.com/rimurut12x-droid/stopgap
cd stopgap
npm install
cp .env.example .env   # optional: add your CoinGecko key
npm start              # http://localhost:8790
```

Paste a token mint, a position size and a stop distance, or click **See an example**.

```bash
npm test                                    # engine unit tests
npm run check -- <mint> 1000 20             # one token in the terminal
npm run league -- 20 20 1000                # the league table: 20 trending tokens, 20% stop, $1,000
```

## Limits, stated plainly

- Minute candles hide the order of trades inside a minute. That is why there are
  three fills (best, keeper, low) instead of one.
- The depth model uses today's liquidity. During a crash liquidity is usually
  thinner, so real impact can be worse.
- Pool fee is taken from CoinGecko; when a pool does not report one, 0.25% is assumed
  and labeled as assumed.
- A stop that never fired in the window is shown as "never", not as safe.
- Past fills do not predict future ones. This is a risk tool, not advice.

## Files

```
server.mjs          HTTP server: UI, /api/check, /api/wallet, /api/league
src/gap.mjs         stop replay, fills, exit cost (pure, tested)
src/report.mjs      one token end to end
src/coingecko.mjs   CoinGecko onchain client (pro, demo or public), rate-limited
src/solana.mjs      mint checks and Jupiter quote
src/wallet.mjs      wallet positions
public/             the web app
scripts/            check CLI, league table
docs/               sample result, league, screenshots, submission draft
```

## License

MIT. Data provided by [CoinGecko](https://www.coingecko.com?utm_source=stopgap&utm_medium=referral).
