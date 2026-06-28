# API Reference

There are **no network/HTTP APIs** and **no authentication** — the app is fully client-side
with no server or accounts. "API" here means the **internal module contract**: the functions
the controllers (`app.js`, `prices.js`) call. Pure modules can be imported and tested in
isolation.

Conventions: dates are `YYYY-MM-DD` strings; money/shares are numbers already rounded by the
producing function (`round2` to cents, `trunc2` for share counts). Validation functions never
throw on bad user input — they return an `errors` array.

---

## `src/constants.js` — single source of truth

```js
export const DEAL = Object.freeze({
  CASH_PER_SHARE: 142.50, EXCHANGE_RATIO: 0.2520, AVGO_FMV: 979.50,
  CLOSE_DATE: '2023-11-22', DEFAULT_CASH_FRACTION: 0.479,
  SPLIT: { date: '2024-07-15', ratio: 10, label: '10-for-1 forward split' },
  DELL_ROC: [ {onOrBefore:'2018-12-28', amount:10.18, label}, {onOrBefore:'2021-11-01', amount:16.87, label} ],
});
export const ELECTIONS = ['cash', 'stock', 'prorated'];
export const ESPP = Object.freeze({
  DISCOUNT_RATE: 0.15, QUALIFY_YEARS_FROM_OFFERING: 2, QUALIFY_YEARS_FROM_PURCHASE: 1,
  PRICE_ROUNDING_FROM: '2016-07-30',
});
```
Import these — never hard-code the numbers elsewhere.

---

## `src/engine.js` — §356 conversion (pure)

### `convertLot(lot) → LotResult`
`lot`: `{shares, adjustedBasis, election, cashFraction?}` (plus `issuanceDate`/`type` ignored here).
`lot` may also carry `adjustedBasisNoRoc` (basis before Dell ROC); when absent it defaults to
`adjustedBasis`, making the two basis sets identical. Returns:
```js
{ avgoShares,                       // pre-split, 2 decimals
  avgoSharesPostSplit,              // ×10
  // WITH Dell ROC — tax-correct basis to file:
  avgoBasisTotal,                   // split-invariant
  avgoBasisPerShare,                // pre-split
  avgoBasisPerSharePostSplit,       // ÷10
  // WITHOUT Dell ROC — typically the broker/1099-B figure (overstated):
  avgoBasisTotalNoRoc,
  avgoBasisPerShareNoRoc,
  avgoBasisPerSharePostSplitNoRoc,
  recognizedGain,                   // 2023 boot, max(0, min(totalCash, realizedGain)), WITH-ROC basis
  realizedGain, cashReceived, cashInLieu }
```
Both basis sets are the same §356 math run twice via an internal `outcomeFor(basis)` helper —
once on `adjustedBasis`, once on `adjustedBasisNoRoc`.

### `aggregatePortfolio(lots) → Totals`
```js
{ totalAvgoShares, totalAvgoSharesPostSplit, totalAvgoBasis, totalAvgoBasisNoRoc,
  totalRecognizedGain, totalCashReceived, perLot: LotResult[] }
```

### `considerationPerShare(election, cashFraction?) → number`
Gross merger consideration (cash + stock FMV) per VMW share, basis-independent. Used by ESPP.

---

## `src/espp.js` — ESPP §423 (pure)

### `classifyDisposition(offeringDate, purchaseDate, dispositionDate) → 'qualifying'|'disqualifying'`
Qualifying = held > 2 yr from offering AND > 1 yr from purchase.

### `lookbackPurchasePrice(fmvOffering, fmvPurchase, purchaseDate?, discountRate=0.15) → number`
`(1 − discount) × min(fmvOffering, fmvPurchase)`. Unrounded if `purchaseDate < 2016-07-30`,
else rounded to the cent.

### `computeEsppBasis(input) → result`
`input`: `{offeringDate, purchaseDate, shares, purchasePrice?, fmvOffering, fmvPurchase,
election, cashFraction?, dispositionDate=DEAL.CLOSE_DATE}` (`purchasePrice` omitted ⇒ auto-derive).
Returns:
```js
{ status,                 // 'qualifying' | 'disqualifying'
  ordinaryIncome, ordinaryIncomePerShare,
  purchasePrice,          // effective (may be unrounded for pre-2016 lots)
  purchasePriceSource,    // 'auto' | 'entered'
  purchaseTotal, adjustedBasis,
  considerationPerShare }
```

---

## `src/rocAdjust.js` — Dell return-of-capital (pure)

### `applyRocAdjustments(originalBasis, issuanceDate, shares) → {adjustedBasis, applied[]}`
Subtracts each applicable Dell ROC (lot acquired on/before the record date). `applied[]` =
`[{label, perShare, total}]`. Basis floored at 0.

---

## `src/priceLookup.js` — VMW price → basis (pure)

### `lookupVmwPrice(isoDate, priceTable) → {requestedDate, price, sourceDate, matchType}`
`matchType ∈ 'exact'|'nearest'|'missing'`. Nearest = closest **prior** date; never throws.

### `deriveOriginalBasis(issuanceDate, shares, priceTable) → {originalBasis, fmv, price}`
`originalBasis = shares × fmv`, or `null` when the price is `missing`.

---

## `src/sale.js` — what-if sale (pure)

### `computeSale(lots, perLot, saleDate, salePrice) → result`
`lots` provide `type` + `issuanceDate`; `perLot` is `aggregatePortfolio().perLot`.
```js
{ postSplit,              // saleDate >= 2024-07-15
  perLot: [{ type, acquisitionDate, shares, proceeds, basis, gain, term }],  // term: 'long'|'short'
  totalShares, totalProceeds, totalBasis, totalGain, longTermGain, shortTermGain }
```
Long-term if held > 1 year from each lot's `issuanceDate` (IRC §1223 tacking).

---

## `src/validate.js` — input guards (pure)

### `validateLot(raw) → {ok, errors[], lot|null}`
RSU. Checks date ≤ close, shares > 0, valid election, optional cashFraction ∈ [0,1], basis ≥ 0.

### `validateEsppLot(raw) → {ok, errors[], input|null}`
ESPP. Checks date formats, offering ≤ purchase ≤ close, shares > 0, optional purchasePrice ≥ 0,
FMVs ≥ 0, valid election. `input.purchasePrice` is `undefined` when blank (⇒ auto-derive).

---

## `src/priceStore.js` — data access (impure: fetch + localStorage)

`loadPriceBundle() → Promise<{base, overrides, table, meta, error}>` ·
`readOverrides() → object` · `saveOverride(date, price)` · `clearOverrides()` · `OVERRIDE_KEY`.
See [DATABASE.md](DATABASE.md).

---

## `src/export.js` — report generation (impure: DOM)

### `exportXls(result, lots, stamp, sale=null)`
Builds an Excel-readable HTML workbook (`application/vnd.ms-excel`) and triggers a download
(`vmw-avgo-cost-basis.xls`). Includes the 13-column per-lot cost-basis table — with **paired
ROC-adj ("file this") / no-ROC ("broker 1099-B") total and per-share basis columns** — plus
footnotes (deal terms, the §356-substituted-vs-bifurcated method note, the ROC legend), plus
the sale section when `sale` is provided. **No merger cash-proceeds column.**

### `exportPdf(result, lots, stamp, sale=null)`
Opens a print-styled report window (browser "Save as PDF"). Same content as XLS.

`sale` shape (from `app.js`): `{saleDate, salePrice, ...computeSale() output}`.

---

## Controllers (not an API — wiring only)
`app.js` and `prices.js` are page controllers (event handlers, `state`, rendering via the
`el()` factory). They are not imported by other modules.
