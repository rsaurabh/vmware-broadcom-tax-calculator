import { classifyDisposition, lookbackPurchasePrice, computeEsppBasis } from '../src/espp.js';

describe('classifyDisposition', () => {
  const closeDate = '2023-11-22';
  test('qualifying: >2yr from offering AND >1yr from purchase', () => {
    expect(classifyDisposition('2021-01-01', '2021-06-01', closeDate)).toBe('qualifying');
  });
  test('disqualifying: <2yr from offering', () => {
    expect(classifyDisposition('2022-06-01', '2023-01-01', closeDate)).toBe('disqualifying');
  });
  test('disqualifying: <1yr from purchase', () => {
    expect(classifyDisposition('2020-01-01', '2023-05-01', closeDate)).toBe('disqualifying');
  });
  test('boundary: exactly 2yr from offering is disqualifying (must be >2yr)', () => {
    expect(classifyDisposition('2021-11-22', '2022-01-01', closeDate)).toBe('disqualifying');
  });
});

describe('lookbackPurchasePrice', () => {
  test('uses min(fmvOffering, fmvPurchase) × 0.85', () => {
    // min(100, 120) × 0.85 = 85
    expect(lookbackPurchasePrice(100, 120, '2020-01-01')).toBe(85);
  });
  test('pre-2016-07-30: unrounded', () => {
    const price = lookbackPurchasePrice(100, 110, '2015-01-01');
    expect(price).toBe(85); // exact, no rounding issue here
  });
  test('post-2016-07-30: rounded to cent', () => {
    // min(87, 90) × 0.85 = 73.95 — exact
    const price = lookbackPurchasePrice(87, 90, '2017-06-01');
    expect(price).toBe(73.95);
  });
  test('post-2016: fractional is rounded', () => {
    // min(89.89, 95) × 0.85 = 76.4065 → rounds to 76.41
    const price = lookbackPurchasePrice(89.89, 95, '2017-02-01');
    expect(price).toBeCloseTo(76.41, 2);
  });
});

describe('computeEsppBasis — disqualifying', () => {
  const input = {
    offeringDate: '2023-01-01',
    purchaseDate: '2023-06-01',
    shares: 10,
    fmvOffering: 130,
    fmvPurchase: 135,
    election: 'stock',
  };

  test('status is disqualifying', () => {
    expect(computeEsppBasis(input).status).toBe('disqualifying');
  });
  test('ordinary income = (fmvPurchase - purchasePrice) × shares', () => {
    const r = computeEsppBasis(input);
    const pp = lookbackPurchasePrice(130, 135, '2023-06-01');
    const expected = Math.round((135 - pp) * 10 * 100) / 100;
    expect(r.ordinaryIncome).toBeCloseTo(expected, 2);
  });
  test('adjustedBasis = purchaseTotal + ordinaryIncome', () => {
    const r = computeEsppBasis(input);
    expect(r.adjustedBasis).toBeCloseTo(r.purchaseTotal + r.ordinaryIncome, 2);
  });
  test('auto purchasePriceSource', () => {
    expect(computeEsppBasis(input).purchasePriceSource).toBe('auto');
  });
});

describe('computeEsppBasis — qualifying', () => {
  const input = {
    offeringDate: '2021-01-01',
    purchaseDate: '2021-06-01',
    shares: 10,
    fmvOffering: 100,
    fmvPurchase: 120,
    election: 'stock',
  };

  test('status is qualifying', () => {
    expect(computeEsppBasis(input).status).toBe('qualifying');
  });
  test('ordinary income <= 15% × fmvOffering × shares', () => {
    const r = computeEsppBasis(input);
    const cap = Math.round(0.15 * 100 * 10 * 100) / 100;
    expect(r.ordinaryIncome).toBeLessThanOrEqual(cap + 0.01);
  });
  test('ordinary income >= 0', () => {
    expect(computeEsppBasis(input).ordinaryIncome).toBeGreaterThanOrEqual(0);
  });
});

describe('computeEsppBasis — manual purchase price', () => {
  test('entered purchasePriceSource when purchasePrice is provided', () => {
    const r = computeEsppBasis({
      offeringDate: '2021-01-01', purchaseDate: '2021-06-01',
      shares: 10, purchasePrice: 80,
      fmvOffering: 100, fmvPurchase: 120, election: 'stock',
    });
    expect(r.purchasePriceSource).toBe('entered');
    expect(r.purchasePrice).toBe(80);
  });
});
