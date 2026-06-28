/**
 * §356 reorganization engine — pure, no DOM/IO.
 * Converts VMW lots into AVGO shares and adjusted cost basis.
 */

import { DEAL } from './constants.js';

/** Round to 2 decimal places (cents). */
function round2(n) { return Math.round(n * 100) / 100; }

/** Truncate to 2 decimal places (share counts — never round up). */
function trunc2(n) { return Math.trunc(n * 100) / 100; }

/**
 * Gross merger consideration (cash + stock FMV) per VMW share.
 * @param {'cash'|'stock'|'prorated'} election
 * @param {number} [cashFraction] - override for prorated fraction
 * @returns {number}
 */
export function considerationPerShare(election, cashFraction) {
  const fCash = election === 'cash' ? 1
    : election === 'stock' ? 0
    : (cashFraction != null ? cashFraction : DEAL.DEFAULT_CASH_FRACTION);
  return round2(fCash * DEAL.CASH_PER_SHARE + (1 - fCash) * DEAL.EXCHANGE_RATIO * DEAL.AVGO_FMV);
}

/**
 * Internal: run §356 math for one basis value.
 * @param {number} shares - VMW shares
 * @param {number} basis - cost basis to use
 * @param {number} fCash - cash election fraction [0,1]
 * @returns {{avgoShares, cashInLieu, totalCash, realizedGain, recognizedGain, avgoBasisTotal}}
 */
function outcomeFor(shares, basis, fCash) {
  const cash = round2(shares * fCash * DEAL.CASH_PER_SHARE);
  const rawAvgo = shares * (1 - fCash) * DEAL.EXCHANGE_RATIO;
  const avgoShares = trunc2(rawAvgo);
  // Only sub-0.01-share remainder → cash-in-lieu
  const cashInLieu = round2((rawAvgo - avgoShares) * DEAL.AVGO_FMV);
  const totalCash = round2(cash + cashInLieu);
  const realizedGain = round2(avgoShares * DEAL.AVGO_FMV + cashInLieu + cash - basis);
  const recognizedGain = round2(Math.max(0, Math.min(totalCash, realizedGain)));
  const avgoBasisTotal = round2(basis - totalCash + recognizedGain);
  return { avgoShares, cashInLieu, totalCash, realizedGain, recognizedGain, avgoBasisTotal };
}

/**
 * Convert one VMW lot into AVGO shares and adjusted cost basis under IRC §356.
 * @param {{ shares: number, adjustedBasis: number, adjustedBasisNoRoc?: number,
 *           election: string, cashFraction?: number }} lot
 * @returns {LotResult}
 */
export function convertLot(lot) {
  const { shares, adjustedBasis, election, cashFraction } = lot;
  const adjustedBasisNoRoc = lot.adjustedBasisNoRoc != null ? lot.adjustedBasisNoRoc : adjustedBasis;

  const fCash = election === 'cash' ? 1
    : election === 'stock' ? 0
    : (cashFraction != null ? cashFraction : DEAL.DEFAULT_CASH_FRACTION);

  const roc = outcomeFor(shares, adjustedBasis, fCash);
  const noRoc = outcomeFor(shares, adjustedBasisNoRoc, fCash);

  const avgoShares = roc.avgoShares;
  const avgoSharesPostSplit = round2(avgoShares * DEAL.SPLIT.ratio);

  return {
    avgoShares,
    avgoSharesPostSplit,

    // WITH Dell ROC — tax-correct basis to file
    avgoBasisTotal: roc.avgoBasisTotal,
    avgoBasisPerShare: avgoShares > 0 ? round2(roc.avgoBasisTotal / avgoShares) : 0,
    avgoBasisPerSharePostSplit: avgoShares > 0
      ? round2(roc.avgoBasisTotal / avgoSharesPostSplit) : 0,

    // WITHOUT Dell ROC — matches broker/eTrade 1099-B (overstated basis)
    avgoBasisTotalNoRoc: noRoc.avgoBasisTotal,
    avgoBasisPerShareNoRoc: avgoShares > 0 ? round2(noRoc.avgoBasisTotal / avgoShares) : 0,
    avgoBasisPerSharePostSplitNoRoc: avgoShares > 0
      ? round2(noRoc.avgoBasisTotal / avgoSharesPostSplit) : 0,

    // Recognized gain uses WITH-ROC basis
    recognizedGain: roc.recognizedGain,
    realizedGain: roc.realizedGain,
    cashReceived: round2(roc.totalCash - roc.cashInLieu),
    cashInLieu: roc.cashInLieu,
  };
}

/**
 * Aggregate a portfolio of lots.
 * @param {Array} lots - array of lot objects (each with fields for convertLot)
 * @returns {PortfolioResult}
 */
export function aggregatePortfolio(lots) {
  const perLot = lots.map(convertLot);
  return {
    totalAvgoShares: round2(perLot.reduce((s, r) => s + r.avgoShares, 0)),
    totalAvgoSharesPostSplit: round2(perLot.reduce((s, r) => s + r.avgoSharesPostSplit, 0)),
    totalAvgoBasis: round2(perLot.reduce((s, r) => s + r.avgoBasisTotal, 0)),
    totalAvgoBasisNoRoc: round2(perLot.reduce((s, r) => s + r.avgoBasisTotalNoRoc, 0)),
    totalRecognizedGain: round2(perLot.reduce((s, r) => s + r.recognizedGain, 0)),
    totalCashReceived: round2(perLot.reduce((s, r) => s + r.cashReceived + r.cashInLieu, 0)),
    perLot,
  };
}
