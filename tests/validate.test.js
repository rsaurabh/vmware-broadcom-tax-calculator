import { validateLot, validateEsppLot } from '../src/validate.js';

describe('validateLot (RSU)', () => {
  const valid = { vestDate: '2020-06-15', shares: '100', election: 'prorated' };

  test('valid input passes', () => {
    const r = validateLot(valid);
    expect(r.ok).toBe(true);
    expect(r.errors).toHaveLength(0);
    expect(r.lot.shares).toBe(100);
    expect(r.lot.type).toBe('RSU');
  });

  test('missing vestDate fails', () => {
    expect(validateLot({ ...valid, vestDate: '' }).ok).toBe(false);
  });

  test('future vestDate fails', () => {
    expect(validateLot({ ...valid, vestDate: '2024-01-01' }).ok).toBe(false);
  });

  test('zero shares fails', () => {
    expect(validateLot({ ...valid, shares: '0' }).ok).toBe(false);
  });

  test('invalid election fails', () => {
    expect(validateLot({ ...valid, election: 'unknown' }).ok).toBe(false);
  });

  test('cashFraction out of range fails', () => {
    expect(validateLot({ ...valid, cashFraction: '1.5' }).ok).toBe(false);
  });

  test('negative basis override fails', () => {
    expect(validateLot({ ...valid, basisOverride: '-100' }).ok).toBe(false);
  });

  test('optional fields absent are accepted', () => {
    const r = validateLot(valid);
    expect(r.ok).toBe(true);
    expect(r.lot.cashFraction).toBeNull();
    expect(r.lot.basisOverride).toBeNull();
  });
});

describe('validateEsppLot', () => {
  const valid = {
    offeringDate: '2021-01-01',
    purchaseDate: '2021-06-01',
    shares: '50',
    fmvOffering: '100',
    fmvPurchase: '120',
    election: 'prorated',
  };

  test('valid input passes', () => {
    const r = validateEsppLot(valid);
    expect(r.ok).toBe(true);
    expect(r.input.shares).toBe(50);
    expect(r.input.purchasePrice).toBeUndefined(); // auto-derive
  });

  test('offeringDate > purchaseDate fails', () => {
    const r = validateEsppLot({ ...valid, offeringDate: '2022-01-01' });
    expect(r.ok).toBe(false);
  });

  test('purchaseDate after close fails', () => {
    expect(validateEsppLot({ ...valid, purchaseDate: '2024-01-01' }).ok).toBe(false);
  });

  test('negative fmvOffering fails', () => {
    expect(validateEsppLot({ ...valid, fmvOffering: '-5' }).ok).toBe(false);
  });

  test('purchasePrice provided is parsed', () => {
    const r = validateEsppLot({ ...valid, purchasePrice: '85.00' });
    expect(r.ok).toBe(true);
    expect(r.input.purchasePrice).toBe(85);
  });

  test('blank purchasePrice → undefined (auto-derive)', () => {
    const r = validateEsppLot({ ...valid, purchasePrice: '' });
    expect(r.ok).toBe(true);
    expect(r.input.purchasePrice).toBeUndefined();
  });
});
