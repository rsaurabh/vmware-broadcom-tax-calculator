# Architecture

## 1. Overview

A **100% client-side, framework-free, build-free** web application. It is structured as a
set of **pure calculation modules** (no DOM, no I/O — independently testable) sitting beneath
a **thin DOM controller**. Two HTML pages share state through `localStorage` and the browser
`storage` event. There is **no backend and no server-side database** — the only persistent
store is a seed JSON file plus user overrides in `localStorage`.

Design principles:
- **Single source of truth** for deal numbers (`src/constants.js`).
- **Pure core + thin controller** — tax logic never touches the DOM.
- **Type-agnostic engine** — RSU and ESPP lots both reduce to
  `{shares, adjustedBasis, election}` before the engine runs.
- **Transparency** — every price the math depends on is visible and user-editable.
- **No dependencies** — vanilla ES modules; verifiable with `node --check`.

## 2. Layers

```
┌─────────────────────────────────────────────────────────────┐
│ Presentation     index.html · prices.html · style.css         │
├─────────────────────────────────────────────────────────────┤
│ Controllers      src/app.js (calculator)  src/prices.js (prices)│
│                  src/export.js (XLS/PDF generation)            │
├─────────────────────────────────────────────────────────────┤
│ Pure domain      engine · espp · sale · rocAdjust ·            │
│ (no DOM/I/O)     priceLookup · validate · constants            │
├─────────────────────────────────────────────────────────────┤
│ Data access      src/priceStore.js (fetch JSON + localStorage) │
├─────────────────────────────────────────────────────────────┤
│ Data             data/vmw-prices.json · localStorage overrides │
└─────────────────────────────────────────────────────────────┘
```

**Pure modules** (`engine.js`, `espp.js`, `sale.js`, `rocAdjust.js`, `priceLookup.js`,
`validate.js`, `constants.js`) contain no references to `document`, `window`, `fetch`, or
`localStorage`, and avoid `Date.now()`/`Math.random()`. They import and run directly under
Node (`node --input-type=module`). `new Date()` is used only for holding-period date math in
`espp.js`/`sale.js`.

## 3. Frontend structure

- **`index.html`** — the calculator. Sections top→bottom: price-reference link · RSU Lots
  (form + table) · ESPP Lots (form + table) · Results (totals + per-lot table) · **Sell AVGO
  — actual gain** (sale form, results, and the CPA export buttons).
- **`prices.html`** — the VMW Price Reference editor.
- **`src/app.js`** — the only controller for the calculator: reads forms, calls pure modules,
  holds state, renders tables, wires edit/delete/export.
- **`src/prices.js`** — controller for the price page.
- **`style.css`** — all styling; kebab-case classes, no inline styles.

### State management
A single module-level object in `app.js`:
```js
state = {
  priceTable,            // YYYY-MM-DD -> VMW close (seed + overrides), merged
  lots: [],              // RSU + ESPP lots (each: {type, issuanceDate, shares,
                         //   adjustedBasis, election, cashFraction?, display, espp?})
  lastResult: null,      // aggregatePortfolio() output, used by sale + export
  editing: {RSU, ESPP},  // lot currently loaded into each form for editing
  sale: null,            // {saleDate, salePrice} for the what-if calculator
}
```
Every mutation calls **`recomputeAll()`**, which re-derives all lots from the current price
table and re-renders lots, ESPP, results, and sale. Edit/delete operate **by object
reference** (`indexOf`), not array index, because RSU and ESPP lots share one array and the
tables are filtered views.

## 4. Backend & database

**None.** No server, no accounts, no network calls at runtime. The "database" is described
fully in [DATABASE.md](DATABASE.md): `data/vmw-prices.json` (seed VMW closes) overlaid with
user corrections in `localStorage` (key `vmw-price-overrides`), plus the in-memory `state`.

## 5. External integrations

None at runtime. The deal facts (consideration, FMV, proration, split, Dell ROC) were
researched from Broadcom IR / SEC filings / IRS Form 8937 and are hard-coded as verified
constants in `src/constants.js`. The original spreadsheet (`hickeng/financial` v0.1.8) was
the reference for the calculation contract; there is no live dependency on it.

## 6. Data flow

```
RSU form  ─▶ validateLot ─▶ deriveOriginalBasis (priceLookup) ─▶ applyRocAdjustments ┐
ESPP form ─▶ validateEsppLot ─▶ computeEsppBasis (priceLookup FMVs) ─▶ applyRocAdjustments ┤
                                                                                      ▼
                              lot {shares, adjustedBasis, election, type, display, espp?}
                                                                                      ▼
                               engine.convertLot(lot)  ── per-lot result (AVGO shares 2dp,
                                                            basis pre/post-split, recognizedGain)
                                                                                      ▼
                               engine.aggregatePortfolio(lots)  ── portfolio totals
                                                                                      ▼
                 render lots / ESPP / results  ·  sale.computeSale (optional)  ·  export (XLS/PDF)
```

Cross-tab sync: editing a price on `prices.html` writes to `localStorage`; the calculator
listens for the `storage` event → `loadPrices()` → `recomputeAll()`.

## 7. Tax-math reference (the heart of the engine)

All per-lot, then aggregated. Constants from `DEAL`/`ESPP` in `constants.js`.

**§356 reorganization / boot (`engine.convertLot`):**
```
fCash         = election==='cash' ? 1 : election==='stock' ? 0 : (cashFraction ?? 0.479)
cash          = shares·fCash · 142.50
avgoShares    = trunc2(shares·(1−fCash) · 0.2520)          # fractional AVGO to 2 dp
cashInLieu    = (rawShares − avgoShares) · 979.50           # sub-0.01-share remainder only
totalCash     = cash + cashInLieu
realizedGain  = (avgoShares·979.50 + cashInLieu + cash) − basis
recognizedGain= max(0, min(totalCash, realizedGain))        # losses not recognized
newAvgoBasis  = basis − totalCash + recognizedGain          # split-invariant total
```
**Dual basis.** The block above is wrapped in `outcomeFor(basis)` and run **twice**: on
`adjustedBasis` (WITH Dell ROC → `avgoBasisTotal`, the tax-correct basis to file) and on
`adjustedBasisNoRoc` (WITHOUT ROC → `*NoRoc` fields, which usually match the broker/eTrade
1099-B and overstate basis). Recognized gain is reported on the WITH-ROC basis.

**Substituted vs. bifurcated (export footnote).** This engine uses §356-*substituted* basis —
the lot's entire surrendered basis carries to the AVGO shares. Brokers often *bifurcate*
(cash portion = separate sale, only stock-portion basis carries), giving a lower per-share
basis but the same total recognized gain. eTrade ≈ bifurcated + no-ROC.

**Split (2024-07-15, ratio 10):** `sharesPostSplit = round2(avgoShares·10)`,
`basis/share ÷ 10`; total basis and recognized gain unchanged. Both reported.

**Dell ROC (`rocAdjust`):** subtract `$10.18/sh` if held on/before 2018-12-28 and
`$16.87/sh` if on/before 2021-11-01 (keyed on the lot's acquisition date); floor basis at 0.

**ESPP §423 (`espp.computeEsppBasis`):** disposition date = merger close.
- Qualifying = held > 2 yr from offering AND > 1 yr from purchase.
- Disqualifying ordinary income = `(FMV@purchase − pricePaid)`.
- Qualifying ordinary income = `min(15%·FMV@offering, considerationPerShare − pricePaid)`.
- `adjustedBasis = shares·pricePaid + ordinaryIncome` (ordinary income also taxed in 2023).
- Lookback price = `(1−15%)·min(FMV offering, FMV purchase)`; unrounded if purchase
  date < 2016-07-30, else rounded to the cent.

**Sale (`sale.computeSale`, IRC §1223):** AVGO shares inherit the original VMW holding
period. Long-term if held > 1 year from `issuanceDate` to sale date (anniversary itself is
short-term). Post-split share count/price used when sale date ≥ 2024-07-15.

## 8. Coding standards

- `camelCase` JS; `kebab-case` CSS classes + DOM ids; ISO `YYYY-MM-DD` dates (string-compared).
- JSDoc on every function; ≤ 100-char lines.
- Money via `round2()`; share counts via `trunc2()` (in `engine.js`). Don't hand-round.
- Validation returns `{ok, errors[], lot|input}` — never throws on user input; errors shown
  inline, never swallowed. `loadPriceBundle()` returns an `error` field instead of throwing.
- DOM nodes via the `el(tag, cls, text)` factory; no `innerHTML` for user data; no inline styles.
- Avoid `alert()`/`confirm()` (one tolerated `alert()`: PDF pop-up-blocked fallback).
- Keep XLS and PDF consistent by extending the shared `buildModel`/`saleHtml` in `export.js`.
