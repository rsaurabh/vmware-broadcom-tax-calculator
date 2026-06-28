# CLAUDE.md — VMW → AVGO Calculator Engine

Project memory for future Claude sessions. Read this first; it is self-contained.

---

## 1. Project Overview

**Purpose.** A client-side calculator that helps former VMware (VMW) shareholders —
specifically Broadcom/VMware employees with RSU and ESPP lots — compute the tax
consequences of the **Broadcom (AVGO) acquisition of VMware** (closed **2023-11-22**).

**Business goals.**
- Convert each original VMW lot into the AVGO shares received and an **adjusted cost basis**.
- Quantify what is taxable in 2023 (recognized capital gain + ESPP ordinary income).
- Compute the **actual capital gain on a future/what-if sale** of the AVGO position.
- Produce a **CPA-ready Excel/PDF report** so a tax professional can file accurately.
- Stay transparent and verifiable: every price/number the math depends on is visible and editable.

**Major features.**
- RSU lot entry → AVGO shares + adjusted basis (IRC §356 reorganization/boot rules).
- ESPP lot entry (IRC §423) → ordinary income (qualifying/disqualifying) + adjusted basis.
- Auto-derived ESPP purchase price (15% lookback) with override.
- Dell return-of-capital basis reductions; AVGO 10-for-1 split (2024-07-15) handling.
- **Dual basis output** — every lot reports basis **with** Dell ROC ("ROC-adj ✓ — file this")
  and **without** it ("no ROC" ≈ broker/eTrade 1099-B), so the user can reconcile against
  their broker statement and choose what to report.
- What-if AVGO **sale gain** with long-/short-term split (§1223 holding-period tacking).
- Showcased, editable **VMW price reference** (separate page, shared via localStorage).
- Per-lot **edit (✎) / delete (✕)**; CPA-ready **XLS + PDF** export (incl. a §356-vs-bifurcated
  method footnote for the CPA).

**Lineage.** Inspired by the spreadsheet at `github.com/hickeng/financial` (release v0.1.8).
This is a clean software reimplementation of that spreadsheet's Form 8937 calculation
contract — NOT a port of the `.xlsx`.

> ⚠️ Engineering tool, **not tax advice**. Numbers must be confirmed against the official
> IRS Form 8937 and a CPA. Keep all disclaimers intact.

---

## 2. Architecture

**High level.** 100% client-side, no backend, no database, no build step. Pure ES modules
in the browser. A small set of **pure calculation modules** (no DOM, no I/O) sit under a
thin DOM controller. Two HTML pages share state via `localStorage` + the `storage` event.

**Frontend structure.**
- `index.html` — the calculator (RSU form, ESPP form, results, sale, export).
- `prices.html` — the VMW Price Reference editor.
- `src/app.js` — sole controller for `index.html`: reads forms, calls pure modules, renders.
- `src/prices.js` — controller for `prices.html`.
- `style.css` — all styling (kebab-case classes, no inline styles).

**Backend / Database.** None. The "database" is `data/vmw-prices.json` (seed VMW closes)
plus user corrections persisted in `localStorage` under key `vmw-price-overrides`.

**External integrations.** None at runtime. The original deal facts were researched from
Broadcom IR / SEC / Form 8937 and are hard-coded as verified constants in `constants.js`.

**Data flow (the spine of the app):**
```
form input → validate*() → priceLookup/deriveOriginalBasis (+ rocAdjust)   [RSU]
                         → computeEsppBasis (+ rocAdjust)                   [ESPP]
          → lot {shares, adjustedBasis, election, type, display}
          → engine.convertLot()  → per-lot {avgoShares(2dp), basis, recognizedGain, split}
          → engine.aggregatePortfolio() → totals
          → render tables/totals
          → sale.computeSale() (optional) → realized gain, LT/ST split
          → export.exportXls/exportPdf() (cost basis + sale)
```

---

## 3. Technology Stack

- **Language:** JavaScript (ES2020+ modules, `type: "module"`). HTML5, CSS3.
- **Frameworks/Libraries:** **none** (deliberate — vanilla, framework-free, dependency-free).
- **Tests:** Jest (declared in `package.json` devDeps; ESM tests in `tests/`).
- **Build tools:** none. Runs by serving the folder over HTTP.
- **Serving/Deployment:** any static file server (`python3 -m http.server`). The JSON
  `fetch` and `localStorage` require HTTP origin — `file://` will not work.

---

## 4. Repository Structure

```
EtradeStockCalculator/
├── index.html              # Entry point: the calculator UI
├── prices.html             # Entry point: VMW price reference editor
├── style.css               # All styling
├── package.json            # scripts: serve (http.server), test (jest); jest devDep
├── README.md               # User-facing docs (deal terms, tax model, run, limitations)
├── CLAUDE.md               # This file
├── data/
│   └── vmw-prices.json     # Seed VMW closes ({meta, prices:{YYYY-MM-DD:close}}); EDITABLE seed
├── src/
│   ├── constants.js        # DEAL, ELECTIONS, ESPP — SINGLE SOURCE OF TRUTH for deal numbers
│   ├── engine.js           # convertLot, aggregatePortfolio, considerationPerShare (PURE)
│   ├── espp.js             # classifyDisposition, lookbackPurchasePrice, computeEsppBasis (PURE)
│   ├── rocAdjust.js        # applyRocAdjustments — Dell return-of-capital reductions (PURE)
│   ├── priceLookup.js      # lookupVmwPrice, deriveOriginalBasis (PURE)
│   ├── sale.js             # computeSale — what-if sale gain + LT/ST split (PURE)
│   ├── validate.js         # validateLot, validateEsppLot — input guards (PURE)
│   ├── priceStore.js       # loadPriceBundle, read/save/clearOverrides, OVERRIDE_KEY (localStorage+fetch)
│   ├── app.js              # Calculator controller (DOM, state, rendering, export wiring)
│   ├── prices.js           # Price-reference page controller (DOM)
│   └── export.js           # exportXls, exportPdf (DOM: blob download / print window)
└── tests/
    ├── engine.test.js      # §356 math, fractional shares, split, aggregation
    ├── espp.test.js        # disposition classification, lookback price, ordinary income
    ├── sale.test.js        # post/pre-split shares, ST/LT boundary
    └── validate.test.js    # input validation
```

**Entry points:** `index.html` (loads `src/app.js`), `prices.html` (loads `src/prices.js`).
**Pure modules** (engine, espp, rocAdjust, priceLookup, sale, validate, constants) have NO
DOM/`window`/`fetch`/`localStorage` references and are independently unit-testable.

---

## 5. Development Workflow

**Setup:** none required to run. To run tests, `npm install` (pulls Jest).

**Run the app:**
```sh
npm run serve            # python3 -m http.server 8000  → http://localhost:8000
```
Must be HTTP, not `file://` (fetch of vmw-prices.json + localStorage need an origin).

**Test:**
```sh
npm test                 # jest (after npm install)
```
**Fast verification without installing Jest** (used throughout development):
```sh
for f in src/*.js; do node --check "$f"; done              # syntax check all modules
node --input-type=module -e "import {convertLot} from './src/engine.js'; ..."  # logic check
```
Pure modules import and run directly under Node (`--input-type=module`); DOM modules
(`app.js`, `prices.js`, `export.js`) only `node --check` cleanly (they reference `document`).

**Deployment:** copy the folder to any static host. No pipeline.

---

## 6. Coding Standards

- **Naming:** `camelCase` JS identifiers; `kebab-case` CSS classes and DOM ids; ISO
  `YYYY-MM-DD` date strings everywhere (string comparison is used for date thresholds).
- **JSDoc:** every function has a `/** ... */` block with `@param`/`@returns`. Keep it.
- **Line length:** ≤ 100 chars.
- **Purity:** calculation modules must stay pure — no DOM, no I/O, and **no `Date.now()`/
  `Math.random()` in pure engine code**. `new Date()` is used only for holding-period date
  math in `espp.js`/`sale.js` (acceptable; browser/node both support it).
- **Money/shares rounding:** use the local `round2()` (round to cents) and, in `engine.js`,
  `trunc2()` (truncate shares to 2dp). Do not hand-round; reuse these helpers.
- **Error handling:** validation returns `{ok, errors[], lot|input}` — never throws for user
  input. Errors are surfaced to the user via the inline `.errors` regions, **never silently
  swallowed**. `priceStore.loadPriceBundle()` returns an `error` field instead of throwing.
- **DOM:** build nodes via the `el(tag, cls, text)` utility in `app.js`/`prices.js`; no
  innerHTML for user data, no inline styles.
- **Dialogs:** prefer inline UI. The only `alert()` is the pop-up-blocked fallback in
  `export.js`'s PDF path; avoid introducing more `alert()`/`confirm()`.
- **Logging:** none (client tool); surface problems in the UI instead.

**Design patterns:** single source of truth (`constants.js`); pure-core + thin-controller;
type-agnostic engine (RSU and ESPP both reduce to `{shares, adjustedBasis, election}`);
shared report model in `export.js` (XLS and PDF render the same `buildModel`/`saleHtml`).

---

## 7. Data Model Documentation

**Lot (in-memory, `state.lots[]`):** the unit of computation.
- Common: `type` (`'RSU'|'ESPP'`), `issuanceDate` (original VMW acquisition date — vest for
  RSU, purchase date for ESPP; drives ROC + sale holding period), `shares`, `adjustedBasis`
  (WITH Dell ROC), `adjustedBasisNoRoc` (WITHOUT Dell ROC; defaults to `adjustedBasis` when
  absent), `election` (`'cash'|'stock'|'prorated'`), optional `cashFraction`, `display`
  (provenance).
- ESPP adds `espp` = `{offeringDate, purchaseDate, shares, purchasePrice?, fmvOffering,
  fmvPurchase, election, cashFraction}` (`purchasePrice` undefined ⇒ auto-derive).

**Price table:** `{ "YYYY-MM-DD": close }`. Effective table = seed (JSON) overlaid with
localStorage overrides. `lookupVmwPrice` returns nearest **prior** trading day if no exact
match (flagged `matchType: exact|nearest|missing`). The seed is **196 monthly UNADJUSTED
("Real price") VMW closes, Aug 2007 → Nov 2023** (`data/vmw-prices.json`), imported from the
user's `historical_Data_Monthly.csv.xlsx`. Unadjusted is deliberate — dividend-adjusted
prices understate basis. Granularity is monthly (~month-end), so a vest/purchase early in a
month can differ from the exact-day FMV; override the exact date when precision matters
(2017-02-01 is pinned to the eTrade-confirmed $87.19 for this reason).

**Key business rules (the tax core — change only with care and tests):**
- **§356 boot:** `recognizedGain = max(0, min(totalCash, realizedGain))`;
  `newAvgoBasis = basis − totalCash + recognizedGain`. Losses not recognized.
- **Dual basis (computed once per starting basis via `outcomeFor(basis)`):** the whole §356
  outcome is run twice — on `adjustedBasis` (WITH Dell ROC → `avgoBasisTotal` etc., the
  tax-correct basis to file) and on `adjustedBasisNoRoc` (WITHOUT ROC → `*NoRoc` fields, which
  typically match the broker/eTrade 1099-B and overstate basis). Recognized gain reported uses
  the WITH-ROC basis.
- **§356-substituted vs. bifurcated basis (documented in export footnotes):** this engine
  carries the lot's *entire* surrendered basis to the AVGO shares (substituted basis). A broker
  often instead *bifurcates* — treats the cash portion as a separate sale and carries only the
  stock-portion basis — giving a LOWER per-share basis (≈ this figure × stock fraction). Same
  total recognized gain, different per-share basis. eTrade ≈ bifurcated + no-ROC.
- **Fractional shares:** AVGO retained to **2 decimals** (`trunc2`); only the sub-0.01-share
  remainder settles as **cash-in-lieu**. An all-stock lot therefore recognizes $0 gain.
- **Split:** 10-for-1 on **2024-07-15** — share counts ×10, per-share basis ÷10, **total
  basis and recognized gain unchanged**. Both pre- and post-split figures are reported.
- **Dell ROC:** reduce basis by $10.18/sh (held on/before 2018-12-28) and $16.87/sh
  (on/before 2021-11-01), keyed on the lot's acquisition date; basis floored at 0.
- **ESPP §423:** disqualifying ⇒ ordinary income = `(FMV@purchase − pricePaid)`; qualifying
  (held >2yr from offering AND >1yr from purchase, vs. merger close) ⇒ ordinary income =
  `min(15% × FMV@offering, actualGain)`. Ordinary income is taxed in 2023 AND added to basis.
- **ESPP price (lookback):** `(1 − 15%) × min(FMV offering, FMV purchase)`; **unrounded if
  purchaseDate < 2016-07-30, else rounded to the cent** (matches source spreadsheet).
- **Sale (§1223):** AVGO shares inherit the original VMW holding period; **long-term if held
  > 1 year** from `issuanceDate` to sale date (anniversary itself is short-term). Post-split
  share count/price used when sale date ≥ 2024-07-15.

---

## 8. API Documentation

No network APIs. "APIs" here are the pure-module function signatures (the internal contract):

- `engine.convertLot(lot) → {avgoShares, avgoSharesPostSplit, avgoBasisTotal,
  avgoBasisPerShare, avgoBasisPerSharePostSplit, avgoBasisTotalNoRoc, avgoBasisPerShareNoRoc,
  avgoBasisPerSharePostSplitNoRoc, recognizedGain, realizedGain, cashReceived, cashInLieu}`
  — the `*NoRoc` fields are the same math run on `lot.adjustedBasisNoRoc` (basis before Dell ROC).
- `engine.aggregatePortfolio(lots) → {totalAvgoShares, totalAvgoSharesPostSplit,
  totalAvgoBasis, totalAvgoBasisNoRoc, totalRecognizedGain, totalCashReceived, perLot[]}`
- `engine.considerationPerShare(election, cashFraction?) → number`
- `espp.classifyDisposition(offeringDate, purchaseDate, dispositionDate) → 'qualifying'|'disqualifying'`
- `espp.lookbackPurchasePrice(fmvOffering, fmvPurchase, purchaseDate?, discountRate?) → number`
- `espp.computeEsppBasis(input) → {status, ordinaryIncome, ordinaryIncomePerShare,
  purchasePrice, purchasePriceSource, purchaseTotal, adjustedBasis, considerationPerShare}`
- `rocAdjust.applyRocAdjustments(originalBasis, issuanceDate, shares) → {adjustedBasis, applied[]}`
- `priceLookup.lookupVmwPrice(isoDate, table) → {requestedDate, price, sourceDate, matchType}`
- `priceLookup.deriveOriginalBasis(issuanceDate, shares, table) → {originalBasis, fmv, price}`
- `sale.computeSale(lots, perLot, saleDate, salePrice) → {postSplit, perLot[], totalShares,
  totalProceeds, totalBasis, totalGain, longTermGain, shortTermGain}`
- `validate.validateLot(raw) / validateEsppLot(raw) → {ok, errors[], lot|input}`
- `priceStore.loadPriceBundle() → {base, overrides, table, meta, error}`;
  `readOverrides()`, `saveOverride(date, price)`, `clearOverrides()`, `OVERRIDE_KEY`
- `export.exportXls(result, lots, stamp, sale?)`, `export.exportPdf(result, lots, stamp, sale?)`

**Authentication:** none (no accounts, no server). All data is local to the browser.

---

## 9. UI/UX Patterns

**Navigation:** two pages — `index.html` (calculator) links to `prices.html` (price
reference) in a new tab; `prices.html` links back. No router.

**Sections on the calculator (top→bottom):** price-reference link · RSU Lots form+table ·
ESPP Lots form+table · Results (totals + per-lot) · **Sell AVGO — actual gain** (sale form,
results, **and the CPA export buttons live here**).

**Reusable pieces:** `el()` DOM factory; `usd()` / `sh()` formatters (currency / 2dp shares);
`actionsCell(lot)` (edit+delete buttons); `deleteCell`-style action pattern; warn/error CSS
classes for flagged values (nearest-date price, disqualifying status, short-term, negatives).

**State management:** a single module-level `state` object in `app.js`:
`{ priceTable, lots[], lastResult, editing:{RSU,ESPP}, sale }`. Every mutation calls
`recomputeAll()`, which re-derives all lots from the current price table and re-renders lots,
ESPP, results, and sale. Edit/delete operate **by object reference** (not index) because RSU
and ESPP lots share one array and tables are filtered views. Cross-tab price edits trigger a
`storage` event → `loadPrices()` → `recomputeAll()`.

---

## 10. Known Limitations

- **Pure all-cash lot, no stock:** treated under §356 (gain floored at 0). Economically a
  sale where a **loss should be recognized** — not modeled. Documented in `engine.test.js`.
- **Price seed is monthly:** `data/vmw-prices.json` holds 196 monthly UNADJUSTED VMW closes
  (2007–2023). It is real (not made-up) but month-granular, so a date early in a month can
  differ from the exact-day FMV; users should verify/override values they rely on (that's why
  the price page is editable). Dividend-adjusted prices were rejected — they understate basis.
- **FMV nearest-date fallback:** missing dates use the nearest prior close (flagged), not
  the exact vest/purchase FMV — magnified by the monthly granularity.
- **ESPP disqualifying ordinary income** is often already on the W-2 — exports warn about
  double counting; the tool does not detect W-2 inclusion.
- **ESPP qualifying cap** uses per-share merger consideration as disposition value; unusual
  §423 cases (non-standard discount, shortened offering) need the manual price override.
- **Sale calculator** sells the **entire position** at one price; no partial sale / lot
  selection / FIFO, no wash-sale rules, no state tax.
- **No test runner wired for CI**; Jest is declared but development verification used
  `node --check` + ad-hoc `node --input-type=module` scripts.

**Future enhancements discussed:** discount-rate as a per-lot field; partial/lot-level sale
with FIFO; net-of-tax estimate; "Clear all" / unsaved-edit indicator; RSU vs ESPP subtotals
in export; toggle between "retain fractional" and "whole shares + cash-in-lieu" modes.

---

## 11. Claude Development Guidance

**Conventions that matter most:**
- `constants.js` (`DEAL`, `ESPP`) is the **single source of truth** for deal numbers. Never
  hard-code 142.50 / 0.2520 / 979.50 / 0.479 / 0.15 / dates elsewhere — import them.
- Keep calculation modules **pure**. New tax logic goes in a pure module with a Jest test in
  `tests/`; the controller (`app.js`) only orchestrates and renders.
- RSU and ESPP must both reduce to `{shares, adjustedBasis, election}` so the engine stays
  type-agnostic. Type-specific work happens *before* `convertLot`.

**Modify with caution (high-risk, tax-correctness areas):**
- `engine.convertLot` (§356 boot, fractional/cash-in-lieu, split) — verify against
  `engine.test.js` golden numbers; changing rounding shifts every downstream figure.
- `espp.computeEsppBasis` ordinary-income formulas and the 2016-07-30 rounding rule.
- `sale.computeSale` holding-period boundary and post/pre-split share selection.
- Any change to share rounding (`trunc2`) or `round2` — re-run all tests.

**Common mistakes to avoid:**
- Don't reintroduce flooring AVGO to whole shares — fractional 2dp is intentional.
- Don't add an extra `round2` to the ESPP returned `purchasePrice` (defeats the pre-2016
  unrounded rule).
- Don't delete/edit lots by array index — use object reference (`indexOf`).
- Don't open the app via `file://` and assume fetch/localStorage work — serve over HTTP.
- Don't put the project memory in `CLAUDECODE/.claude/CLAUDE.md` — that governs an unrelated
  "Task Manager" app. This project's memory is THIS file.
- Keep DOM ids in HTML and `getElementById` calls in JS in sync (verify after edits).

**Recommended implementation patterns:**
- After edits: `for f in src/*.js; do node --check "$f"; done`, then a quick
  `node --input-type=module` logic check, then confirm every `getElementById('x')` has a
  matching `id="x"` in the HTML.
- Reuse `el()`, `usd()`, `sh()`, `round2()`, `trunc2()`, `actionsCell()`.
- For exports, extend the shared `buildModel`/`saleHtml` in `export.js` so XLS and PDF stay
  consistent; keep header/row/total column counts equal.

---

## 12. Recovery Information (continue with minimal context)

- **What this is:** a finished, working, framework-free client-side calculator for the
  Broadcom→VMware stock conversion. ~1,700 LOC across `src/`. No backend, no build, no deps.
- **Run:** `npm run serve` → open `http://localhost:8000`. Price editor at `/prices.html`.
- **Verify changes:** `node --check src/*.js`; pure modules run under
  `node --input-type=module`; `npm test` once `npm install` provides Jest.
- **The math is the product.** Tax correctness lives in the pure modules; all constants are
  in `constants.js`; golden-number tests in `tests/` are the regression safety net — keep
  them green and add to them for any tax-logic change.
- **Feature history (most recent first):** imported 196 monthly UNADJUSTED VMW closes →
  dual basis columns (ROC-adj "file this" vs no-ROC "broker 1099-B") + §356-vs-bifurcated
  export footnote → election default set to Prorated → add-price form on the price page →
  CPA export moved under the sale section + cash column dropped → sale calc added to export →
  what-if sale gain (§1223) → delete then edit per lot → ESPP auto purchase price (lookback +
  2016-07-30 rounding) → fractional AVGO to 2dp → ESPP §423 support → price reference moved to
  its own page (localStorage-shared) → CPA XLS/PDF export → 10-for-1 split → initial RSU
  engine (§356, ROC).
- **Deal facts (verified):** cash $142.50/sh OR 0.2520 AVGO/sh; final proration 47.9% cash /
  52.1% stock; AVGO FMV $979.50 (Form 8937); close 2023-11-22; 10-for-1 split 2024-07-15;
  Dell ROC $10.18 (2018) / $16.87 (2021). Source spreadsheet: hickeng/financial v0.1.8.
- **Open the README** for the user-facing explanation of the tax model and limitations; it
  and this file should be updated together when behavior changes.
