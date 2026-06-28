/**
 * What-if AVGO sale gain computation with §1223 holding-period tacking — pure, no DOM/IO.
 */

import { DEAL } from './constants.js';

/**
 * Add one year to a YYYY-MM-DD date string.
 * @param {string} isoDate
 * @returns {string}
 */
function addOneYear(isoDate) {
  const d = new Date(isoDate); // YYYY-MM-DD is parsed as UTC by spec
  d.setUTCFullYear(d.getUTCFullYear() + 1);
  return d.toISOString().slice(0, 10);
}

/**
 * Compute what-if sale gain for the full position.
 * AVGO shares inherit VMW holding period (IRC §1223).
 * Long-term if held > 1 year from issuanceDate to saleDate (anniversary itself is short-term).
 *
 * @param {Array<{type, issuanceDate, shares}>} lots
 * @param {Array} perLot - aggregatePortfolio().perLot results
 * @param {string} saleDate - YYYY-MM-DD
 * @param {number} salePrice - AVGO price per share
 * @returns {{ postSplit, perLot, totalShares, totalProceeds, totalBasis, totalGain,
 *             longTermGain, shortTermGain }}
 */
export function computeSale(lots, perLot, saleDate, salePrice) {
  const postSplit = saleDate >= DEAL.SPLIT.date;

  const lotResults = lots.map((lot, i) => {
    const r = perLot[i];
    const shares = postSplit ? r.avgoSharesPostSplit : r.avgoShares;
    const basis = r.avgoBasisTotal;
    const proceeds = Math.round(shares * salePrice * 100) / 100;
    const gain = Math.round((proceeds - basis) * 100) / 100;

    // Long-term if saleDate > issuanceDate + 1 year (strict >)
    const ltBoundary = addOneYear(lot.issuanceDate);
    const term = saleDate > ltBoundary ? 'long' : 'short';

    return {
      type: lot.type,
      acquisitionDate: lot.issuanceDate,
      shares,
      proceeds,
      basis,
      gain,
      term,
    };
  });

  const totalShares = Math.round(lotResults.reduce((s, r) => s + r.shares, 0) * 100) / 100;
  const totalProceeds = Math.round(lotResults.reduce((s, r) => s + r.proceeds, 0) * 100) / 100;
  const totalBasis = Math.round(lotResults.reduce((s, r) => s + r.basis, 0) * 100) / 100;
  const totalGain = Math.round((totalProceeds - totalBasis) * 100) / 100;
  const longTermGain = Math.round(
    lotResults.filter(r => r.term === 'long').reduce((s, r) => s + r.gain, 0) * 100) / 100;
  const shortTermGain = Math.round(
    lotResults.filter(r => r.term === 'short').reduce((s, r) => s + r.gain, 0) * 100) / 100;

  return {
    postSplit,
    perLot: lotResults,
    totalShares,
    totalProceeds,
    totalBasis,
    totalGain,
    longTermGain,
    shortTermGain,
  };
}
