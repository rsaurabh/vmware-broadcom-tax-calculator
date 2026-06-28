/**
 * VMW price lookup and RSU basis derivation — pure, no DOM/IO.
 */

/**
 * Look up VMW closing price for a date, falling back to nearest prior date.
 * @param {string} isoDate - YYYY-MM-DD
 * @param {Object} priceTable - { YYYY-MM-DD: number }
 * @returns {{ requestedDate: string, price: number|null, sourceDate: string|null,
 *             matchType: 'exact'|'nearest'|'missing' }}
 */
export function lookupVmwPrice(isoDate, priceTable) {
  if (priceTable[isoDate] != null) {
    return { requestedDate: isoDate, price: priceTable[isoDate], sourceDate: isoDate, matchType: 'exact' };
  }

  // Find nearest prior date
  const dates = Object.keys(priceTable).sort();
  let sourceDate = null;
  for (const d of dates) {
    if (d <= isoDate) sourceDate = d;
    else break;
  }

  if (sourceDate) {
    return { requestedDate: isoDate, price: priceTable[sourceDate], sourceDate, matchType: 'nearest' };
  }

  return { requestedDate: isoDate, price: null, sourceDate: null, matchType: 'missing' };
}

/**
 * Derive RSU original cost basis from shares × VMW FMV at vest date.
 * @param {string} issuanceDate - YYYY-MM-DD
 * @param {number} shares
 * @param {Object} priceTable
 * @returns {{ originalBasis: number|null, fmv: number|null, price: object }}
 */
export function deriveOriginalBasis(issuanceDate, shares, priceTable) {
  const price = lookupVmwPrice(issuanceDate, priceTable);
  if (price.matchType === 'missing') {
    return { originalBasis: null, fmv: null, price };
  }
  const fmv = price.price;
  const originalBasis = Math.round(shares * fmv * 100) / 100;
  return { originalBasis, fmv, price };
}
