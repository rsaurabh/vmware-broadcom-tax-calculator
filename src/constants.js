/**
 * Single source of truth for all verified deal constants.
 * Never hard-code these numbers elsewhere — always import.
 */

export const DEAL = Object.freeze({
  CASH_PER_SHARE: 142.50,
  EXCHANGE_RATIO: 0.2520,
  AVGO_FMV: 979.50,
  CLOSE_DATE: '2023-11-22',
  DEFAULT_CASH_FRACTION: 0.479,
  SPLIT: Object.freeze({
    date: '2024-07-15',
    ratio: 10,
    label: '10-for-1 forward split (2024-07-15)',
  }),
  DELL_ROC: Object.freeze([
    { onOrBefore: '2018-12-28', amount: 10.18, label: 'Dell Technologies spin-off ROC (2018)' },
    { onOrBefore: '2021-11-01', amount: 16.87, label: 'Dell Technologies distribution ROC (2021)' },
  ]),
});

export const ELECTIONS = Object.freeze(['cash', 'stock', 'prorated']);

export const ESPP = Object.freeze({
  DISCOUNT_RATE: 0.15,
  QUALIFY_YEARS_FROM_OFFERING: 2,
  QUALIFY_YEARS_FROM_PURCHASE: 1,
  PRICE_ROUNDING_FROM: '2016-07-30',
});
