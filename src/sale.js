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
 * Compute what-if sale gain for the position. Each lot may carry its own
 * {saleDate, salePrice, sharesToSell} override on `lot.sale`; lots without an
 * override fall back to the shared defaultSaleDate/defaultSalePrice. A lot with
 * neither a per-lot override nor a usable default is excluded (treated as unsold).
 *
 * Partial sales: `sharesToSell` (in AVGO shares, in the split basis that applies
 * to the lot's sale date) may sell only part of a lot. Basis is prorated to the
 * fraction of AVGO shares sold. Omitted/blank ⇒ the whole lot is sold.
 *
 * AVGO shares inherit VMW holding period (IRC §1223).
 * Long-term if held > 1 year from issuanceDate to saleDate (anniversary itself is short-term).
 *
 * @param {Array<{type, issuanceDate, shares, sale?: {saleDate, salePrice, sharesToSell}}>} lots
 * @param {Array} perLot - aggregatePortfolio().perLot results
 * @param {string} [defaultSaleDate] - YYYY-MM-DD applied to lots without their own override
 * @param {number} [defaultSalePrice] - AVGO price per share applied to lots without their own override
 * @returns {{ perLot, totalShares, totalProceeds, totalBasis, totalGain,
 *             longTermGain, shortTermGain }}
 */
export function computeSale(lots, perLot, defaultSaleDate, defaultSalePrice) {
  const lotResults = [];

  lots.forEach((lot, i) => {
    const s = lot.sale || {};
    const saleDate = s.saleDate || defaultSaleDate;
    const salePrice = s.salePrice || defaultSalePrice;
    if (!saleDate || !salePrice) return; // not sold — excluded from sale computation

    const r = perLot[i];
    const postSplit = saleDate >= DEAL.SPLIT.date;
    const available = postSplit ? r.avgoSharesPostSplit : r.avgoShares;

    // Partial sale: clamp requested shares to what the lot holds; blank ⇒ sell all.
    let shares = (s.sharesToSell != null && s.sharesToSell > 0)
      ? Math.min(s.sharesToSell, available) : available;
    shares = Math.round(shares * 100) / 100;
    const partial = shares < available - 1e-9;

    // Basis is prorated to the fraction of AVGO shares actually sold.
    const fraction = available > 0 ? shares / available : 0;
    const basis = Math.round(r.avgoBasisTotal * fraction * 100) / 100;
    const proceeds = Math.round(shares * salePrice * 100) / 100;
    const gain = Math.round((proceeds - basis) * 100) / 100;

    // Long-term if saleDate > issuanceDate + 1 year (strict >)
    const ltBoundary = addOneYear(lot.issuanceDate);
    const term = saleDate > ltBoundary ? 'long' : 'short';

    lotResults.push({
      type: lot.type,
      acquisitionDate: lot.issuanceDate,
      saleDate,
      salePrice,
      postSplit,
      shares,
      available,
      partial,
      proceeds,
      basis,
      gain,
      term,
    });
  });

  const totalShares = Math.round(lotResults.reduce((s, r) => s + r.shares, 0) * 100) / 100;
  const totalProceeds = Math.round(lotResults.reduce((s, r) => s + r.proceeds, 0) * 100) / 100;
  const totalBasis = Math.round(lotResults.reduce((s, r) => s + r.basis, 0) * 100) / 100;
  const totalGain = Math.round((totalProceeds - totalBasis) * 100) / 100;
  const longTermGain = Math.round(
    lotResults.filter(r => r.term === 'long').reduce((s, r) => s + r.gain, 0) * 100) / 100;
  const shortTermGain = Math.round(
    lotResults.filter(r => r.term === 'short').reduce((s, r) => s + r.gain, 0) * 100) / 100;
  const postSplit = lotResults.length > 0 && lotResults.every(r => r.postSplit);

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
