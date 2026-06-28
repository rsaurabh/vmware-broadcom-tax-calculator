# Data Layer

There is **no traditional database** — no SQL/NoSQL engine, no server, no schema migrations.
The application is fully client-side. This document describes the three stores that together
play the "database" role: a **seed JSON file**, **`localStorage` overrides**, and the
**in-memory `state`**.

## 1. Seed price file — `data/vmw-prices.json`

The seed of VMware closing prices used to derive RSU basis and ESPP FMVs.

**Shape:**
```json
{
  "meta": {
    "symbol": "VMW",
    "description": "VMware monthly UNADJUSTED closing prices (\"Real price\" column) …",
    "status": "Imported from historical_Data_Monthly.csv.xlsx … MONTHLY granularity (~month-end)…",
    "currency": "USD",
    "source": "historical_Data_Monthly.csv.xlsx (Real price column)",
    "coverage": "2007-08-01 to 2023-11-01 (196 monthly points)"
  },
  "prices": {
    "2017-02-01": 87.19,
    "2018-02-01": 131.75,
    "2021-11-01": 116.74,
    "2023-11-01": 142.48
  }
}
```
- **Key:** trade date as `YYYY-MM-DD` (here, month-start labels for monthly closes).
  **Value:** VMW closing price (USD, number).
- **196 monthly UNADJUSTED ("Real price") closes, Aug 2007 → Nov 2023**, imported from the
  user's `historical_Data_Monthly.csv.xlsx`. Unadjusted is deliberate: dividend-**adjusted**
  prices understate cost basis and were rejected. `2017-02-01` is pinned to the
  eTrade-confirmed **$87.19** (the monthly value was $89.89).
- **Caveat — monthly granularity.** A vest/purchase date *early* in a month can differ from
  the exact-day FMV (the nearest-prior lookup snaps to the prior month). Override the exact
  date on `prices.html` when precision matters. The seed is verifiable, not authoritative
  market data.
- Loaded once per page via `fetch('./data/vmw-prices.json')` (requires HTTP origin).
- Source files retained in `data/`: `historical_Data_Monthly.csv.xlsx` (the monthly source)
  and `VMW Historical Data.csv` (daily but **dividend-adjusted**, hence unused for basis).

## 2. User overrides — `localStorage`

- **Key:** `vmw-price-overrides` (exported as `OVERRIDE_KEY` from `priceStore.js`).
- **Value:** JSON object `{ "YYYY-MM-DD": number }` of user corrections.
- Written on the Price Reference page (`prices.html`) when a user edits a cell, or via
  `saveOverride(date, price)`. Cleared with `clearOverrides()` ("Revert all to seed").
- **Effective price table** used by all calculations = `{ ...seed.prices, ...overrides }`
  (overrides win). Built by `priceStore.loadPriceBundle()`.
- **Cross-tab propagation:** the calculator listens for the `storage` event on this key and
  re-runs `loadPrices()` → `recomputeAll()`, so a correction made on the price tab updates the
  calculator tab live.

### Access module — `src/priceStore.js`
| Function | Purpose |
|----------|---------|
| `loadPriceBundle()` | `{base, overrides, table, meta, error}` — seed + overrides merged; never throws |
| `readOverrides()` | parsed overrides object (`{}` on absence/parse error) |
| `saveOverride(date, price)` | persist one correction |
| `clearOverrides()` | remove all corrections |
| `OVERRIDE_KEY` | the localStorage key, for `storage`-event listeners |

## 3. In-memory state — `src/app.js`

Not persisted (cleared on reload). The working set for a session.

```js
state = {
  priceTable,            // effective merged price table
  lots: [],              // all RSU + ESPP lots
  lastResult: null,      // aggregatePortfolio() output
  editing: {RSU, ESPP},  // lot loaded into each form for editing
  sale: null,            // {saleDate, salePrice}
}
```

## 4. Core entity — the Lot

The unit of computation. Both lot types share a common shape so the engine is type-agnostic.

| Field | Type | Notes |
|-------|------|-------|
| `type` | `'RSU' \| 'ESPP'` | discriminator |
| `issuanceDate` | `YYYY-MM-DD` | **original VMW acquisition date** — vest (RSU) or purchase (ESPP). Drives Dell ROC eligibility and the sale holding period. |
| `shares` | number | VMW shares in the lot |
| `adjustedBasis` | number | cost basis **with** Dell ROC and (ESPP) ordinary-income add-back — tax-correct basis to file |
| `adjustedBasisNoRoc` | number | cost basis **without** Dell ROC (≈ broker/1099-B); defaults to `adjustedBasis` when absent |
| `election` | `'cash'\|'stock'\|'prorated'` | merger election |
| `cashFraction?` | number 0..1 | optional override of the proration cash fraction |
| `display` | object | render/provenance: FMV used, price match type, ROC applied, ESPP status, ordinary income, purchase price + source, etc. |
| `espp?` | object | ESPP only: `{offeringDate, purchaseDate, shares, purchasePrice?, fmvOffering, fmvPurchase, election, cashFraction}` |

**Relationships:** a portfolio is an array of lots. Each lot maps 1:1 to a per-lot engine
result; results aggregate into portfolio totals. ESPP lots additionally carry their `espp`
sub-record. There are no foreign keys — everything is in-memory object references.

## 5. Business rules enforced over the data

- `issuanceDate` (RSU) / `purchaseDate` (ESPP) ≤ merger close `2023-11-22`.
- `offeringDate` ≤ `purchaseDate` (ESPP).
- `shares > 0`; `cashFraction ∈ [0,1]`; basis / prices ≥ 0.
- Missing exact price → **nearest prior** trading day's close (flagged `matchType: 'nearest'`);
  no prior date → `'missing'` (RSU basis then requires a manual override).
- Dell ROC reduces basis only for lots acquired on/before each record date; basis floored at 0.
- ESPP lookback price unrounded when `purchaseDate < 2016-07-30`, else rounded to the cent.

See [API.md](API.md) for the functions that read/write these stores and
[ARCHITECTURE.md](ARCHITECTURE.md) §7 for the calculation rules.
