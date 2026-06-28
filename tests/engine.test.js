import { convertLot, aggregatePortfolio, considerationPerShare } from '../src/engine.js';

describe('considerationPerShare', () => {
  test('all-cash election', () => {
    expect(considerationPerShare('cash')).toBe(142.50);
  });
  test('all-stock election', () => {
    // 0.2520 AVGO × $979.50 FMV
    expect(considerationPerShare('stock')).toBe(246.83);
  });
  test('prorated default (47.9% cash)', () => {
    // 0.479*142.50 + 0.521*0.2520*979.50
    const expected = Math.round((0.479 * 142.50 + 0.521 * 0.2520 * 979.50) * 100) / 100;
    expect(considerationPerShare('prorated')).toBe(expected);
  });
});

describe('convertLot — all-stock election', () => {
  const lot = {
    issuanceDate: '2020-01-15',
    shares: 100,
    adjustedBasis: 5000,
    election: 'stock',
  };

  test('avgoShares = trunc2(100 × 0.2520)', () => {
    const r = convertLot(lot);
    expect(r.avgoShares).toBe(25.20);
  });
  test('avgoSharesPostSplit = avgoShares × 10', () => {
    const r = convertLot(lot);
    expect(r.avgoSharesPostSplit).toBe(252.00);
  });
  test('no cash → recognizedGain = 0', () => {
    const r = convertLot(lot);
    expect(r.recognizedGain).toBe(0);
  });
  test('cashInLieu = 0 when rawAvgo is exact to 2dp', () => {
    const r = convertLot(lot);
    expect(r.cashInLieu).toBe(0);
  });
});

describe('convertLot — all-cash election', () => {
  const lot = {
    shares: 10,
    adjustedBasis: 1000,
    election: 'cash',
  };

  test('avgoShares = 0 for all-cash', () => {
    expect(convertLot(lot).avgoShares).toBe(0);
  });
  test('recognizedGain = max(0, min(totalCash, realizedGain))', () => {
    // cash = 10 × 142.50 = 1425; realizedGain = 1425 − 1000 = 425
    // recognizedGain = min(1425, 425) = 425
    expect(convertLot(lot).recognizedGain).toBe(425);
  });
  test('loss not recognized (basis > total consideration)', () => {
    const highBasis = { ...lot, adjustedBasis: 2000 };
    expect(convertLot(highBasis).recognizedGain).toBe(0);
  });
});

describe('convertLot — prorated default', () => {
  const lot = {
    shares: 100,
    adjustedBasis: 10000,
    election: 'prorated',
  };

  test('recognizedGain is non-negative', () => {
    expect(convertLot(lot).recognizedGain).toBeGreaterThanOrEqual(0);
  });
  test('avgoShares > 0', () => {
    expect(convertLot(lot).avgoShares).toBeGreaterThan(0);
  });
});

describe('dual basis (ROC vs no-ROC)', () => {
  test('with and without ROC give different basis totals when they differ', () => {
    const lot = {
      shares: 100,
      adjustedBasis: 8000,
      adjustedBasisNoRoc: 9000,
      election: 'stock',
    };
    const r = convertLot(lot);
    expect(r.avgoBasisTotal).not.toBe(r.avgoBasisTotalNoRoc);
    expect(r.avgoBasisTotalNoRoc).toBeGreaterThan(r.avgoBasisTotal);
  });
  test('when noRoc absent, both basis sets are equal', () => {
    const lot = { shares: 50, adjustedBasis: 3000, election: 'stock' };
    const r = convertLot(lot);
    expect(r.avgoBasisTotal).toBe(r.avgoBasisTotalNoRoc);
  });
});

describe('aggregatePortfolio', () => {
  const lots = [
    { shares: 100, adjustedBasis: 5000, election: 'stock' },
    { shares: 50, adjustedBasis: 2000, election: 'cash' },
  ];

  test('perLot length matches lots length', () => {
    expect(aggregatePortfolio(lots).perLot).toHaveLength(2);
  });
  test('totalAvgoShares is sum of per-lot', () => {
    const r = aggregatePortfolio(lots);
    const expected = Math.round((r.perLot[0].avgoShares + r.perLot[1].avgoShares) * 100) / 100;
    expect(r.totalAvgoShares).toBe(expected);
  });
  test('totalRecognizedGain is sum of per-lot', () => {
    const r = aggregatePortfolio(lots);
    const expected = Math.round(
      (r.perLot[0].recognizedGain + r.perLot[1].recognizedGain) * 100) / 100;
    expect(r.totalRecognizedGain).toBe(expected);
  });
});
