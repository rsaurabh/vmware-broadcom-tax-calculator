/**
 * Input validation for RSU and ESPP lot forms — pure, no DOM/IO.
 * Never throws on bad user input — returns {ok, errors[], lot|input}.
 */

import { DEAL, ELECTIONS } from './constants.js';

/**
 * Validate a raw RSU lot from form input.
 * @param {{ vestDate: string, shares: string, election: string,
 *           cashFraction?: string, basisOverride?: string }} raw
 * @returns {{ ok: boolean, errors: string[], lot: object|null }}
 */
export function validateLot(raw) {
  const errors = [];

  const issuanceDate = (raw.vestDate || '').trim();
  if (!issuanceDate.match(/^\d{4}-\d{2}-\d{2}$/)) {
    errors.push('Vest date must be YYYY-MM-DD');
  } else if (issuanceDate > DEAL.CLOSE_DATE) {
    errors.push(`Vest date must be on or before merger close (${DEAL.CLOSE_DATE})`);
  }

  const shares = parseFloat(raw.shares);
  if (!raw.shares || isNaN(shares) || shares <= 0) {
    errors.push('Shares must be a positive number');
  }

  const election = (raw.election || '').trim();
  if (!ELECTIONS.includes(election)) {
    errors.push(`Election must be one of: ${ELECTIONS.join(', ')}`);
  }

  let cashFraction = null;
  if (raw.cashFraction != null && raw.cashFraction !== '') {
    cashFraction = parseFloat(raw.cashFraction);
    if (isNaN(cashFraction) || cashFraction < 0 || cashFraction > 1) {
      errors.push('Cash fraction must be between 0 and 1');
    }
  }

  let basisOverride = null;
  if (raw.basisOverride != null && raw.basisOverride !== '') {
    basisOverride = parseFloat(raw.basisOverride);
    if (isNaN(basisOverride) || basisOverride < 0) {
      errors.push('Basis override must be >= 0');
    }
  }

  if (errors.length > 0) return { ok: false, errors, lot: null };

  return {
    ok: true,
    errors: [],
    lot: {
      type: 'RSU',
      issuanceDate,
      shares,
      election,
      cashFraction,
      basisOverride,
    },
  };
}

/**
 * Validate a raw ESPP lot from form input.
 * @param {{ offeringDate: string, purchaseDate: string, shares: string,
 *           purchasePrice?: string, fmvOffering?: string, fmvPurchase?: string,
 *           election: string, cashFraction?: string }} raw
 * @returns {{ ok: boolean, errors: string[], input: object|null }}
 */
export function validateEsppLot(raw) {
  const errors = [];

  const offeringDate = (raw.offeringDate || '').trim();
  if (!offeringDate.match(/^\d{4}-\d{2}-\d{2}$/)) {
    errors.push('Offering/grant date must be YYYY-MM-DD');
  }

  const purchaseDate = (raw.purchaseDate || '').trim();
  if (!purchaseDate.match(/^\d{4}-\d{2}-\d{2}$/)) {
    errors.push('Purchase date must be YYYY-MM-DD');
  } else if (purchaseDate > DEAL.CLOSE_DATE) {
    errors.push(`Purchase date must be on or before merger close (${DEAL.CLOSE_DATE})`);
  }

  if (offeringDate.match(/^\d{4}-\d{2}-\d{2}$/) && purchaseDate.match(/^\d{4}-\d{2}-\d{2}$/)) {
    if (offeringDate > purchaseDate) {
      errors.push('Offering date must be on or before purchase date');
    }
  }

  const shares = parseFloat(raw.shares);
  if (!raw.shares || isNaN(shares) || shares <= 0) {
    errors.push('Shares must be a positive number');
  }

  let purchasePrice;
  if (raw.purchasePrice != null && raw.purchasePrice !== '') {
    purchasePrice = parseFloat(raw.purchasePrice);
    if (isNaN(purchasePrice) || purchasePrice < 0) {
      errors.push('Purchase price must be >= 0');
    }
  } else {
    purchasePrice = undefined; // auto-derive
  }

  const fmvOffering = parseFloat(raw.fmvOffering);
  if (raw.fmvOffering == null || raw.fmvOffering === '' || isNaN(fmvOffering) || fmvOffering < 0) {
    errors.push('FMV at offering must be a non-negative number');
  }

  const fmvPurchase = parseFloat(raw.fmvPurchase);
  if (raw.fmvPurchase == null || raw.fmvPurchase === '' || isNaN(fmvPurchase) || fmvPurchase < 0) {
    errors.push('FMV at purchase must be a non-negative number');
  }

  const election = (raw.election || '').trim();
  if (!ELECTIONS.includes(election)) {
    errors.push(`Election must be one of: ${ELECTIONS.join(', ')}`);
  }

  let cashFraction = null;
  if (raw.cashFraction != null && raw.cashFraction !== '') {
    cashFraction = parseFloat(raw.cashFraction);
    if (isNaN(cashFraction) || cashFraction < 0 || cashFraction > 1) {
      errors.push('Cash fraction must be between 0 and 1');
    }
  }

  if (errors.length > 0) return { ok: false, errors, input: null };

  return {
    ok: true,
    errors: [],
    input: {
      offeringDate,
      purchaseDate,
      shares,
      purchasePrice,
      fmvOffering,
      fmvPurchase,
      election,
      cashFraction,
    },
  };
}
