# Submission draft: Long Tail, Trading & Financial Markets with CoinGecko Data

Listing: https://superteam.fun/earn/listing/long-tail-trading-and-financial-markets-with-coingecko-data
Deadline: 2026-12-15 23:59:59 UTC. Winners announced 2026-12-22.

## Public GitHub repository
https://github.com/rimurut12x-droid/stopgap

## Demo video (up to 3 minutes)
https://youtu.be/Hijh0ZIE7uA

## Project name and one-line pitch
Stopgap: your stop-loss is a wish, Stopgap shows what it fills at. Paste a Solana token, a position size and a stop distance; it replays that stop on every minute of the token's real history and prices the exit after gaps, pool depth, pool fee and transfer fee.

## What role does CoinGecko API play in your project?
CoinGecko onchain data is the whole backtest. `tokens/{mint}/pools` finds every pool that trades the token, its depth and its fee; the deepest pool supplies the history. `pools/{pool}/ohlcv/minute` (1,000 candles per call, paged back with `before_timestamp`) gives about 3,000 one-minute candles, and the stop is replayed from every one of them as an entry: when it fired, how far below the stop the minute closed, what a stop-loss bot one minute late actually sold at, and how often the price came right back. `tokens/{mint}` gives total liquidity across pools for the exit-impact model, `tokens/multi` prices the positions in a wallet, and `trending_pools` feeds the league table that runs the same test on today's trending tokens. CoinGecko is attributed next to the data in the UI.

## How does your project use Solana?
It reads the mint on Solana (`getAccountInfo`, jsonParsed) for anything that can stop an exit from filling at all: freeze authority, Token-2022 transfer fee (subtracted from every exit), transfer hook, permanent delegate, pausable config, default-frozen accounts, live mint authority. Wallet mode reads a wallet's positions with `getTokenAccountsByOwner` on SPL Token and Token-2022 (connect only, nothing is signed) so each stop is tested at its real size. A live Jupiter quote for selling the same position into USDC is shown next to the depth model as a check. Read-only: it never signs, trades or holds funds.

## Team members' X handles
<user fills in>

## Any feedback on building with CoinGecko API? (optional)
Minute OHLCV with `before_timestamp` paging is what makes a stop-loss replay possible; nothing else free gives three days of minute bars for long-tail pools. Two requests: a flag or a zero-volume candle for minutes with no trades (today a missing minute and a gap look the same until you diff timestamps), and `pool_fee_percentage` filled in for more DEXes, since many pools return null.

## Live app link
<repo link; run locally with `npm start`>
