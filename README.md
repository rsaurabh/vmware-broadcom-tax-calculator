# VMW → AVGO Calculator Engine

A dependency-free, client-side calculator that converts your original **VMware (VMW)**
RSU and ESPP lots into the **Broadcom (AVGO)** shares and **adjusted cost basis** received
in the Broadcom acquisition of VMware (closed **2023-11-22**), computes what is taxable in
2023, models a what-if **AVGO sale gain**, and exports a **CPA-ready** Excel/PDF report.

> ⚠️ **Engineering tool, not tax advice.** Confirm all figures against the official IRS
> Form 8937 and a tax professional. Inspired by the spreadsheet at
> [`hickeng/financial` v0.1.8](https://github.com/hickeng/financial/tree/v0.1.8) — this is a
> clean software reimplementation of its Form 8937 calculation contract.

## Documentation map
| File | Contents |
|------|----------|
| **README.md** (this) | What it does, features, how to run, deal facts |
| [ARCHITECTURE.md](ARCHITECTURE.md) | System design, modules, data flow, tax-math reference |
| [DATABASE.md](DATABASE.md) | Data layer: price JSON, localStorage, in-memory state |
| [API.md](API.md) | Internal module API (every pure-function signature) |
| [DEPLOYMENT.md](DEPLOYMENT.md) | Running locally, static hosting, verification |
| [ROADMAP.md](ROADMAP.md) | Known limitations, technical debt, future enhancements |
| [CLAUDE.md](CLAUDE.md) | Condensed project memory for AI-assisted sessions |

## Features
- **RSU lots** → AVGO shares + adjusted basis under IRC §356 reorganization/boot rules.
- **ESPP lots** (IRC §423) → ordinary income (qualifying/disqualifying) + adjusted basis,
  with auto-derived purchase price (15% lookback) and override.
- **Dell return-of-capital** basis reductions; **AVGO 10-for-1 split** (2024-07-15) handling.
- **What-if AVGO sale** gain with long-/short-term split (IRC §1223 holding-period tacking).
- **VMW Price Reference** — a separate, editable page; corrections persist (localStorage) and
  flow into the calculator automatically, even across tabs.
- Per-lot **edit / delete**; **CPA-ready XLS + PDF** export.

## Inputs
**RSU lots** — vest date, share count, election (`prorated` default / `stock` / `cash`),
optional basis override. Basis is derived as `shares × VMW close at vest` from the price
reference; Dell ROC reductions ($10.18/2018, $16.87/2021) apply automatically.

**ESPP lots** (IRC §423) — offering/grant date, purchase date, shares, election. VMW FMVs at
offering and purchase come from the price reference. **Price paid is optional**: blank →
auto-derive `(1 − 15%) × min(FMV offering, FMV purchase)`; or enter the exact figure from
your eTrade ESPP Purchase Confirmation. Purchases **before 2016-07-30** keep the unrounded
price; on/after, it rounds to the cent.

## Outputs
- AVGO shares to **2 decimals**, **pre-split** (as received at the 2023 merger) and
  **post-split** (current holdings). Fractional shares are retained; only the
  sub-0.01-share remainder settles as cash-in-lieu (so an all-stock lot recognizes $0 gain).
- Adjusted AVGO cost basis (total, split-invariant, and per share, pre-/post-split) in **two
  columns**: **ROC-adj ✓** (after Dell return-of-capital — the tax-correct basis to file) and
  **no ROC** (without it — usually matches the broker/eTrade 1099-B, which omits Dell ROC and
  therefore overstates basis). Exports note the §356-substituted vs. broker-bifurcated method.
- **2023 recognized gain** (cash boot) and **ESPP ordinary income**.
- What-if **sale gain**, split long-term vs. short-term.

## Run
```sh
npm run serve     # python3 -m http.server 8000 → http://localhost:8000
npm test          # Jest unit tests (after: npm install)
```
Serve over **HTTP** — `file://` blocks the price-JSON `fetch` and `localStorage`.
See [DEPLOYMENT.md](DEPLOYMENT.md) for details and a no-install verification path.

## Deal constants (verified, in [src/constants.js](src/constants.js))
`$142.50` cash/share · `0.2520` AVGO/VMW · AVGO FMV `$979.50` (Form 8937) · close
`2023-11-22` · proration `47.9%` cash / `52.1%` stock · `10-for-1` split `2024-07-15` ·
Dell ROC `$10.18` (2018) / `$16.87` (2021).

## Known limitations (summary; full list in [ROADMAP.md](ROADMAP.md))
- Pure all-cash lot with no stock: loss not recognized (§356 floor-at-zero).
- Price table is **196 monthly unadjusted closes (2007–2023)** — real data, but month-granular,
  so **verify/override the exact-date values you rely on**.
- ESPP disqualifying ordinary income is often already on your W-2 — don't double count.
- Sale models the entire position at one price; no wash-sale rules or state tax.
