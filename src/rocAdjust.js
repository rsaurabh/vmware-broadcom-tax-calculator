/**
 * Dell return-of-capital basis reductions — pure, no DOM/IO.
 */

import { DEAL } from './constants.js';

/**
 * Apply Dell ROC reductions to a lot's original basis.
 * @param {number} originalBasis - total cost basis before ROC
 * @param {string} issuanceDate - YYYY-MM-DD acquisition date
 * @param {number} shares - number of VMW shares
 * @returns {{ adjustedBasis: number, applied: Array<{label, perShare, total}> }}
 */
export function applyRocAdjustments(originalBasis, issuanceDate, shares) {
  let basis = originalBasis;
  const applied = [];

  for (const roc of DEAL.DELL_ROC) {
    if (issuanceDate <= roc.onOrBefore) {
      const total = Math.round(roc.amount * shares * 100) / 100;
      applied.push({ label: roc.label, perShare: roc.amount, total });
      basis -= total;
    }
  }

  // Floor at 0
  basis = Math.max(0, Math.round(basis * 100) / 100);
  return { adjustedBasis: basis, applied };
}
