import { computeSale } from '../src/sale.js';

// Minimal lot + perLot fixtures
const lots = [
  { type: 'RSU', issuanceDate: '2020-01-15', shares: 100 },
  { type: 'ESPP', issuanceDate: '2022-06-01', shares: 50 },
];
const perLot = [
  { avgoShares: 25.20, avgoSharesPostSplit: 252.00, avgoBasisTotal: 4800 },
  { avgoShares: 12.60, avgoSharesPostSplit: 126.00, avgoBasisTotal: 2200 },
];

describe('computeSale — pre-split sale (2023)', () => {
  const r = computeSale(lots, perLot, '2023-12-01', 950);

  test('postSplit is false', () => {
    expect(r.postSplit).toBe(false);
  });
  test('uses pre-split shares', () => {
    expect(r.perLot[0].shares).toBe(25.20);
  });
  test('totalShares = sum of pre-split avgoShares', () => {
    expect(r.totalShares).toBe(25.20 + 12.60);
  });
  test('totalProceeds = totalShares × salePrice', () => {
    expect(r.totalProceeds).toBeCloseTo((25.20 + 12.60) * 950, 1);
  });
  test('totalGain = totalProceeds - totalBasis', () => {
    expect(r.totalGain).toBeCloseTo(r.totalProceeds - r.totalBasis, 2);
  });
});

describe('computeSale — post-split sale (2025)', () => {
  const r = computeSale(lots, perLot, '2025-01-01', 185);

  test('postSplit is true', () => {
    expect(r.postSplit).toBe(true);
  });
  test('uses post-split shares', () => {
    expect(r.perLot[0].shares).toBe(252.00);
  });
});

describe('holding period classification', () => {
  test('long-term if held > 1 year from issuanceDate', () => {
    // issuanceDate 2020-01-15 → ltBoundary 2021-01-15 → saleDate 2023-12-01 > boundary
    const r = computeSale(lots, perLot, '2023-12-01', 950);
    expect(r.perLot[0].term).toBe('long');
  });
  test('short-term if held ≤ 1 year', () => {
    // issuanceDate 2022-06-01 → ltBoundary 2023-06-01 → saleDate 2023-06-01 is NOT >
    const r = computeSale(lots, perLot, '2023-06-01', 950);
    expect(r.perLot[1].term).toBe('short');
  });
  test('anniversary itself is short-term', () => {
    // issuanceDate 2020-01-15 → ltBoundary 2021-01-15 → saleDate exactly 2021-01-15 is short
    const oneLot = [{ type: 'RSU', issuanceDate: '2020-01-15', shares: 100 }];
    const onePerLot = [{ avgoShares: 25.20, avgoSharesPostSplit: 252.00, avgoBasisTotal: 4800 }];
    const r = computeSale(oneLot, onePerLot, '2021-01-15', 950);
    expect(r.perLot[0].term).toBe('short');
  });
  test('longTermGain + shortTermGain = totalGain', () => {
    const r = computeSale(lots, perLot, '2023-12-01', 950);
    expect(r.longTermGain + r.shortTermGain).toBeCloseTo(r.totalGain, 2);
  });
});
