# Roadmap, Known Limitations & Technical Debt

Status: **functional and feature-complete** for the core RSU + ESPP → AVGO basis, sale gain,
and CPA export workflow. The items below are not blockers — they are documented gaps and
candidate enhancements. Anything touching tax math must ship with updated `tests/` golden
numbers.

## 1. Known limitations (tax-correctness)

| # | Limitation | Where | Impact |
|---|-----------|-------|--------|
| 1 | **Pure all-cash lot, no stock**: §356 floor-at-zero suppresses a loss that is economically realized (it's effectively a sale). | `engine.convertLot` | Overstates basis / understates loss for all-cash lots. Documented in `engine.test.js`. |
| 2 | **Price seed is monthly.** `data/vmw-prices.json` is 196 real **unadjusted** monthly closes (2007–2023), but month-granular. | data layer | Real data, but a date early in a month can miss the exact-day FMV; verify/override via the editable price page (e.g. 2017-02-01 pinned to eTrade's $87.19). |
| 3 | **Nearest-date FMV fallback.** Missing dates use the nearest prior close. | `priceLookup` | Slightly off FMV unless the exact vest/purchase date is added. Flagged as `nearest`. |
| 4 | **ESPP disqualifying ordinary income** may already be on the W-2. | `espp` / export | Risk of double counting; exports warn but the tool can't detect W-2 inclusion. |
| 5 | **ESPP qualifying cap** uses per-share merger consideration as the disposition value; assumes a standard 15% full-period lookback. | `espp` | Non-standard discounts / shortened offerings need the manual price override. |
| 6 | **Sale = entire position at one price.** No partial sale, lot selection, or FIFO. | `sale` | Can't model selling part of the holding or specific lots. |
| 7 | **No wash-sale rules, no state tax, no net-of-tax estimate.** | `sale` | Gain only; downstream tax is left to the CPA. |
| 8 | **Fixed 15% ESPP discount** in `constants.js`. | `constants` | Plans with a different discount need a code/const change. |

## 2. Technical debt

- **No CI / automated test run.** Jest is declared but not wired to a pipeline; development
  relied on `node --check` + ad-hoc `node --input-type=module` scripts. *Add a GitHub Action
  running `npm ci && npm test`.*
- **DOM modules untested.** `app.js`/`prices.js`/`export.js` have no DOM-level tests (no
  jsdom). Logic lives in pure modules, but rendering/wiring regressions wouldn't be caught.
- **`export.js` builds HTML by string concatenation.** Fine for trusted local data, but keep
  user-derived strings out of raw HTML; consider escaping if inputs ever broaden.
- **Single `alert()`** remains (PDF pop-up-blocked fallback) — replace with an inline notice
  for consistency with the no-dialog convention.
- **Manual HTML/JS id sync.** DOM ids and `getElementById` calls are kept in sync by hand;
  the post-change grep check in [DEPLOYMENT.md](DEPLOYMENT.md) guards this.

## 3. Future enhancements (candidate features, roughly prioritized)

1. **Partial / lot-level sale** with quantity + FIFO or specific-lot selection, and per-lot
   sale rows in the export.
2. **Whole-share + cash-in-lieu mode** toggle (vs. the current retain-fractional-to-2dp
   model) to match brokers that actually cashed out fractional shares at the merger.
3. **All-cash loss recognition** branch (limitation #1) with sale treatment for no-stock lots.
4. **Configurable ESPP discount / offering length** as per-lot or global settings.
5. **Net-of-tax estimate** on the sale (federal LT/ST + optional state rate inputs).
6. **AVGO price history** lookup so the sale price can be auto-filled by date (mirrors the
   VMW price reference), instead of manual entry.
7. **Import** of eTrade confirmation data (CSV/PDF parse) to reduce manual lot entry.
8. **Persist lots** (localStorage/export-import JSON) so a session survives reload.
9. **UX**: "Clear all" button, unsaved-edit indicator, RSU vs ESPP subtotals in results/export.
10. **CI + jsdom tests** for the controllers; escape HTML in `export.js`.

## 4. Guardrails for changes

- Deal numbers only in `src/constants.js`.
- New tax logic → a pure module + a Jest test with hand-verified golden numbers.
- Re-run all tests after any change to `convertLot`, `computeEsppBasis`, `computeSale`,
  `round2`/`trunc2`, or rounding thresholds — these ripple through every downstream figure.
- Update [README.md](README.md), [ARCHITECTURE.md](ARCHITECTURE.md), and [CLAUDE.md](CLAUDE.md)
  alongside behavior changes.

See [ARCHITECTURE.md](ARCHITECTURE.md) for the design and [API.md](API.md) for signatures.
