/**
 * ESPP §423 disposition classification and basis computation — pure, no DOM/IO.
 */

import { DEAL, ESPP } from './constants.js';
import { considerationPerShare } from './engine.js';

/**
 * Add years to a YYYY-MM-DD date string.
 * @param {string} isoDate
 * @param {number} years
 * @returns {string}
 */
function addYears(isoDate, years) {
  const d = new Date(isoDate); // YYYY-MM-DD is parsed as UTC by spec
  d.setUTCFullYear(d.getUTCFullYear() + years);
  return d.toISOString().slice(0, 10);
}

/**
 * Classify ESPP disposition for IRC §423.
 * @param {string} offeringDate - YYYY-MM-DD
 * @param {string} purchaseDate - YYYY-MM-DD
 * @param {string} dispositionDate - YYYY-MM-DD (merger close)
 * @returns {'qualifying'|'disqualifying'}
 */
export function classifyDisposition(offeringDate, purchaseDate, dispositionDate) {
  const qualifyFromOffering = addYears(offeringDate, ESPP.QUALIFY_YEARS_FROM_OFFERING);
  const qualifyFromPurchase = addYears(purchaseDate, ESPP.QUALIFY_YEARS_FROM_PURCHASE);
  if (dispositionDate > qualifyFromOffering && dispositionDate > qualifyFromPurchase) {
    return 'qualifying';
  }
  return 'disqualifying';
}

/**
 * Derive ESPP lookback purchase price (15% discount).
 * Pre-2016-07-30: unrounded; on/after: rounded to cent.
 * @param {number} fmvOffering - FMV at offering/grant date
 * @param {number} fmvPurchase - FMV at purchase date
 * @param {string} [purchaseDate] - YYYY-MM-DD (for rounding rule)
 * @param {number} [discountRate] - defaults to 0.15
 * @returns {number}
 */
export function lookbackPurchasePrice(fmvOffering, fmvPurchase, purchaseDate, discountRate) {
  const rate = discountRate != null ? discountRate : ESPP.DISCOUNT_RATE;
  const raw = (1 - rate) * Math.min(fmvOffering, fmvPurchase);
  if (purchaseDate && purchaseDate >= ESPP.PRICE_ROUNDING_FROM) {
    return Math.round(raw * 100) / 100;
  }
  return raw; // unrounded for pre-2016 lots
}

/**
 * Compute ESPP adjusted basis and ordinary income.
 * @param {{ offeringDate: string, purchaseDate: string, shares: number,
 *           purchasePrice?: number, fmvOffering: number, fmvPurchase: number,
 *           election: string, cashFraction?: number,
 *           dispositionDate?: string }} input
 * @returns {{ status, ordinaryIncome, ordinaryIncomePerShare, purchasePrice,
 *             purchasePriceSource, purchaseTotal, adjustedBasis, considerationPerShare }}
 */
export function computeEsppBasis(input) {
  const {
    offeringDate, purchaseDate, shares, fmvOffering, fmvPurchase, election, cashFraction,
  } = input;
  const dispositionDate = input.dispositionDate || DEAL.CLOSE_DATE;

  const status = classifyDisposition(offeringDate, purchaseDate, dispositionDate);

  let purchasePrice;
  let purchasePriceSource;
  if (input.purchasePrice != null) {
    purchasePrice = input.purchasePrice;
    purchasePriceSource = 'entered';
  } else {
    purchasePrice = lookbackPurchasePrice(fmvOffering, fmvPurchase, purchaseDate);
    purchasePriceSource = 'auto';
  }

  const purchaseTotal = Math.round(purchasePrice * shares * 100) / 100;
  const consid = considerationPerShare(election, cashFraction);

  let ordinaryIncome;
  if (status === 'disqualifying') {
    ordinaryIncome = Math.max(0, Math.round((fmvPurchase - purchasePrice) * shares * 100) / 100);
  } else {
    // Qualifying: min(15% × FMV@offering per share × shares, actualGain)
    const cap = Math.round(ESPP.DISCOUNT_RATE * fmvOffering * shares * 100) / 100;
    const actualGain = Math.round((consid - purchasePrice) * shares * 100) / 100;
    ordinaryIncome = Math.max(0, Math.min(cap, actualGain));
  }

  const ordinaryIncomePerShare = shares > 0 ? Math.round(ordinaryIncome / shares * 100) / 100 : 0;
  const adjustedBasis = Math.round((purchaseTotal + ordinaryIncome) * 100) / 100;

  return {
    status,
    ordinaryIncome,
    ordinaryIncomePerShare,
    purchasePrice,
    purchasePriceSource,
    purchaseTotal,
    adjustedBasis,
    considerationPerShare: consid,
  };
}
