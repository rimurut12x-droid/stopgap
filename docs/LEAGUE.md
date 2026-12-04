# Stop-loss league: CoinGecko trending Solana tokens

Run of `npm run league` at 2026-12-04 06:20 UTC. A 20% stop sold by a keeper at the close of the minute it was hit, replayed from every one-minute candle of each token's deepest pool (about the last 1,000 to 2,000 minutes of trading), with a $1,000 position for the depth and fee part.

- Tokens tested: 9. Stop was hit at least once on 9.
- Median average loss when a 20% stop fired: **19.6%**. Median worst case: **29.0%**.
- Median share of stop-outs where the price came back to the entry within the horizon: **64.4%**.

| Token | Pool | Depth | Fired on | Jumped past | Avg loss (keeper) | p90 loss | Worst | Whipsaw | Exit cost ($1,000) | Jupiter cost | Mint risks |
|---|---|---|---|---|---|---|---|---|---|---|---|
| BB84 | BB84 / SOL (raydium) | $41,267 | 14% | 0% | 21.3% | 22.7% | 23.3% | 46% | 24.3% | 4.70% | none |
| QI | QI / SOL (pumpswap) | $146,495 | 12% | 0% | 16.7% | 24.4% | 26.4% | 100% | 17.8% | 3.61% | none |
| PQC | PQC / SOL (pumpswap) | $78,993 | 48% | 0% | 22.3% | 30.2% | 35.6% | 100% | 24.0% | 2.51% | none |
| q/acc | q/acc / SOL (pumpswap) | $26,512 | 97% | 0% | 20.2% | 29.1% | 45.6% | 86% | 24.9% | 5.07% | none |
| Jellykit | Jellykit / SOL (pumpswap) | $37,212 | 100% | 0% | 18.1% | 21.7% | 27.0% | 43% | 21.7% | 6.12% | none |
| CLAUDIA | CLAUDIA / SOL (pumpswap) | $470,700 | 55% | 0% | 14.4% | 20.0% | 23.4% | 1% | 15.0% | 0.93% | none |
| PQC | PQC / SOL (pumpswap) | $18,707 | 97% | 0% | 19.5% | 26.2% | 32.6% | 64% | 26.1% | 13.73% | none |
| QEPE | QEPE / SOL (pumpswap) | $105,955 | 50% | 0% | 31.4% | 43.3% | 45.7% | 99% | 32.4% | 0.51% | none |
| Warren | Warren / BRK.Bx (raydium) | $74,359 | 99% | 0% | 19.6% | 22.2% | 29.0% | 51% | 21.5% | 6.63% | none |

Data provided by [CoinGecko](https://www.coingecko.com?utm_source=stopgap&utm_medium=referral). Mint risks read from Solana. Jupiter cost is a live quote for selling the position now.
