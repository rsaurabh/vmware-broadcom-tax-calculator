/**
 * Data access layer: fetch seed JSON + localStorage overrides.
 * This module is impure (fetch + localStorage).
 */

export const OVERRIDE_KEY = 'vmw-price-overrides';

/**
 * Read current overrides from localStorage.
 * @returns {Object} { YYYY-MM-DD: number }
 */
export function readOverrides() {
  try {
    const raw = localStorage.getItem(OVERRIDE_KEY);
    if (!raw) return {};
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

/**
 * Save a single price override.
 * @param {string} date - YYYY-MM-DD
 * @param {number} price
 */
export function saveOverride(date, price) {
  const overrides = readOverrides();
  overrides[date] = price;
  localStorage.setItem(OVERRIDE_KEY, JSON.stringify(overrides));
}

/**
 * Clear all overrides (revert to seed).
 */
export function clearOverrides() {
  localStorage.removeItem(OVERRIDE_KEY);
}

/**
 * Load seed price JSON and merge with localStorage overrides.
 * @returns {Promise<{base, overrides, table, meta, error}>}
 */
export async function loadPriceBundle() {
  let base = {};
  let meta = {};
  let error = null;

  try {
    const resp = await fetch('./data/vmw-prices.json');
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();
    base = data.prices || {};
    meta = data.meta || {};
  } catch (e) {
    error = `Could not load price data: ${e.message}. Serve over HTTP (not file://).`;
  }

  const overrides = readOverrides();
  const table = { ...base, ...overrides };

  return { base, overrides, table, meta, error };
}
