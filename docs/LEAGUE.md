# Stop-loss league: CoinGecko trending Solana tokens

Run of `npm run league` at 2026-12-04 06:31 UTC. A 20% stop sold by a keeper at the close of the minute it was hit, replayed from every one-minute candle of each token's deepest pool (about the last 1,000 to 2,000 minutes of trading), with a $1,000 position for the depth and fee part.

- Tokens tested: 9. Stop was hit at least once on 9.
- Median average loss when a 20% stop fired: **19.6%**. Median worst case: **29.9%**.
- Median share of stop-outs where the price came back to the entry within the horizon: **64.9%**.

| Token | Pool | Depth | Fired on | Sold below stop | Avg loss (keeper) | p90 loss | Worst | Whipsaw | Exit cost ($1,000) | Jupiter impact | Mint risks |
|---|---|---|---|---|---|---|---|---|---|---|---|
| BB84 | BB84 / SOL (raydium) | $42,058 | 20% | 97% | 21.6% | 23.3% | 29.9% | 65% | 24.6% | 5.16% | none |
| QI | QI / SOL (pumpswap) | $145,702 | 14% | 31% | 16.7% | 24.4% | 26.4% | 100% | 17.9% | 2.09% | none |
| PQC | PQC / SOL (pumpswap) | $80,187 | 48% | 69% | 22.1% | 30.0% | 35.6% | 100% | 23.8% | 3.36% | none |
| q/acc | q/acc / SOL (pumpswap) | $24,873 | 97% | 47% | 20.2% | 29.0% | 45.6% | 86% | 25.2% | 7.67% | none |
| Jellykit | Jellykit / SOL (pumpswap) | $37,077 | 100% | 27% | 18.1% | 21.8% | 27.0% | 44% | 21.8% | 5.61% | none |
| CLAUDIA | CLAUDIA / SOL (pumpswap) | $469,308 | 54% | 10% | 14.4% | 20.1% | 23.4% | 1% | 14.9% | 1.07% | none |
| PQC | PQC / SOL (pumpswap) | $17,939 | 97% | 46% | 19.5% | 26.2% | 32.6% | 64% | 26.4% | 9.72% | none |
| QEPE | QEPE / SOL (pumpswap) | $110,145 | 53% | 80% | 31.8% | 43.3% | 45.7% | 99% | 32.8% | 2.77% | none |
| Warren | Warren / BRK.Bx (raydium) | $72,609 | 98% | 39% | 19.6% | 22.2% | 29.0% | 52% | 21.5% | 3.98% | none |

Data provided by [CoinGecko](https://www.coingecko.com?utm_source=stopgap&utm_medium=referral). Mint risks read from Solana. Jupiter impact is the price impact of a live quote for selling the position now.
