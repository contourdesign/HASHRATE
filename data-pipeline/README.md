# Historic mining data pipeline (built 2026-12-15)

All files cover 2009-01-03 (genesis) to 2026-12-13. Nothing in D:\AI\datasets was modified (read-only access).

## Files
| File | What | Size |
|---|---|---|
| price_daily.csv / .json | Daily USD close. `src`: 0 = no market (0.0), 1 = scripted/interpolated, 2 = real daily close from btc_usd_daily.csv. JSON is `{start,end,close[],src[]}`, one entry per day from 2009-01-03. | 136 KB / 65 KB |
| difficulty_epochs.csv | One row per difficulty adjustment (epoch k starts at block 2016*k). Difficulty, implied hashrate (TH/s), start date. | 24 KB |
| network_daily.csv | Per day: start height, blocks mined, block subsidy, total fees (BTC/day), difficulty-implied hashrate (TH/s). | 308 KB |
| halvings.csv | Halving heights/dates. | tiny |
| hardware_timeline.csv | 31 CPU/GPU/FPGA/ASIC models with release month, TH/s, watts, price, J/TH, plus a source flag per field. | tiny |

## The scripted 2009 to mid-2010 price curve
- 2009-01-03 to 2009-10-04: price 0. No market existed. The game should value coins by its own rules ("worthless at first") rather than this column.
- 2009-10-05: $0.000764 (1,309 BTC per USD), the New Liberty Standard rate, the first known valuation. It was computed from electricity cost.
- 2010-05-22: $0.0041, the 10,000 BTC pizza purchase (about $41).
- 2010-07-18: $0.0858, the first row of ROJO's btc_usd_daily.csv.
- Days between anchors are log-linear (constant daily % growth). These are my choices of anchors, not a real daily series. The pizza figure and NLS rate are from public knowledge and were not re-fetched today. Mid-2010 real prices were choppy, so treat src=1 as a plausible shape only.
- From 2010-07-18 the file is ROJO's daily close unchanged. Volume was dropped to keep it small.

## Network data
- Source: Coin Metrics community CSV (github.com/coinmetrics/data, btc.csv). It has daily block counts, fees and hashrate through 2026-05-23.
- **Difficulty by adjustment (flag D)**: reconstructed from Coin Metrics daily hashrate and block count, since hashrate = difficulty * 2^32 / 600 * blocks/144. The result is constant within each epoch, so I take it as exact. Spot checks: epoch 416 = 86.39T (matches the known halving-era value), epoch 16 = 1.1829 (the first adjustment, 1.18). Epochs 0 to 15 are fixed at 1.0 (flag S).
- **Epoch 472 onward (2026-05-30 to 2026-12-12)**: web-sourced values (flag S) from CoinMarketCap (Jun 14: 138.96T to 124.93T, block 953,568), Shattered.io (Aug 14: 127.48T), and Coinwarz (Aug 23 to Dec 12 adjustments, difficulty 134.68T at block 979,776 on Dec 12, height 980,196 on Dec 14). Epochs 474 to 476 (Jun 27, Jul 11, Jul 25) are my estimates (flag E: 127.04 from a Coinwarz forecast, then interpolated to 127.48T). Dates for those three are 14-day steps.
- Epoch start dates before May 2026 come from cumulative block counts, so they can be off by about 1 day. Coin Metrics is missing roughly 100 early blocks.
- **Hashrate** in network_daily.csv is difficulty-implied (D*2^32/600), meaning the smooth expected rate, and it lags real hashrate by up to an epoch. Realised blocks/day (column `blocks`) carries the real variation. Early values are tiny: 7.2 MH/s at difficulty 1.
- **Fees**: flag C = Coin Metrics daily total fees to 2026-05-23. After that (flag E) I hold a flat 2.75 BTC/day, the trailing 30-day mean (about 0.019 BTC/block). Real fees after May 2026 were not found. Compute per-block fees as fees_btc_day / blocks.
- **Subsidy** is computed from height. Halvings: 2012-11-28, 2016-07-09, 2020-05-11, 2024-04-20 (flag S, widely known). The next one at block 1,050,000 is about April 2028 (estimate).
- Blocks/day after 2026-05-23 are interpolated between the sourced epoch start dates (flag E), so height is within a few hundred blocks of the true 980,196 on 2026-12-14.

## Hardware timeline
Flag per field (hash_src, watts_src, price_src): **W** = bitcoin.it wiki hardware comparison pages, fetched 2026-12-15 (FPGAs, Avalon, BFL Single, Antminer S1 to S9, HD 5850; note the wiki prices are retail snapshots, not launch prices, and has no release dates). **D** = from the earlier research doc, which cites 2026 web pages. **K** = recalled from memory, not re-verified. **E** = my estimate.
- Release months for everything are from memory (K). CPUs, most GPUs, S15 to S21 and prices for them are K/E. Check these before they go into the game balance.
- Prices are one number each, not a price history. The research doc already recommends that machine prices float with BTC/hashprice with lag.
- Efficiency (J/TH) is simply watts / TH/s.

## Known gaps
- No real fee data after 2026-05-23, and no real difficulty for 3 epochs in summer 2026.
- No hardware price history, only one price per model.
- Intraday price is not here by design (the game synthesises it from daily closes).
