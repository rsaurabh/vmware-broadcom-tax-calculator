/**
 * Calculator page controller — orchestrates form input, state, rendering, export.
 * Impure: reads DOM, localStorage, price JSON.
 */

import { loadPriceBundle, OVERRIDE_KEY } from './priceStore.js';
import { validateLot, validateEsppLot } from './validate.js';
import { deriveOriginalBasis, lookupVmwPrice } from './priceLookup.js';
import { applyRocAdjustments } from './rocAdjust.js';
import { computeEsppBasis } from './espp.js';
import { aggregatePortfolio } from './engine.js';
import { computeSale } from './sale.js';
import { exportXls, exportPdf } from './export.js';

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

const state = {
  priceTable: {},
  lots: [],
  lastResult: null,
  editing: { RSU: null, ESPP: null },
  sale: null,
};

// ---------------------------------------------------------------------------
// Utilities
// ---------------------------------------------------------------------------

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}

function usd(n) {
  if (n == null) return '—';
  return '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function sh(n) {
  if (n == null) return '—';
  return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function showErrors(containerId, errors) {
  const c = document.getElementById(containerId);
  if (!c) return;
  c.innerHTML = '';
  for (const e of errors) {
    c.appendChild(el('p', 'error-msg', e));
  }
}

function clearErrors(containerId) {
  const c = document.getElementById(containerId);
  if (c) c.innerHTML = '';
}

// ---------------------------------------------------------------------------
// Custom DD/MM/YYYY date field helpers
// ---------------------------------------------------------------------------

/**
 * Wire auto-advance behaviour for a .date-field div.
 * DD → MM after 2 digits; MM → YYYY after 2 digits.
 * Fires a custom 'date-change' event on the container when YYYY is complete.
 * @param {string} containerId
 * @param {Function} [onComplete] called with ISO date when YYYY reaches 4 digits
 */
function initDateField(containerId, onComplete) {
  const container = document.getElementById(containerId);
  if (!container) return;
  const ddEl = container.querySelector('.date-dd');
  const mmEl = container.querySelector('.date-mm');
  const yyyyEl = container.querySelector('.date-yyyy');

  function onlyDigits(e) {
    const input = e.target;
    input.value = input.value.replace(/\D/g, '');
  }

  function advanceOnFull(srcEl, nextEl, maxLen) {
    srcEl.addEventListener('input', e => {
      onlyDigits(e);
      if (srcEl.value.length >= maxLen && nextEl) nextEl.focus();
      // Notify when YYYY is 4 digits
      if (srcEl === yyyyEl && srcEl.value.length === 4) {
        const iso = getDateValue(containerId);
        if (iso && onComplete) onComplete(iso);
      }
    });
    // Allow backspace from next field to return to prev field
    if (nextEl) {
      nextEl.addEventListener('keydown', e => {
        if (e.key === 'Backspace' && nextEl.value === '') srcEl.focus();
      });
    }
  }

  advanceOnFull(ddEl, mmEl, 2);
  advanceOnFull(mmEl, yyyyEl, 2);
  advanceOnFull(yyyyEl, null, 4);

  // Also allow typing / or - as separator to advance
  ddEl.addEventListener('keydown', e => {
    if ((e.key === '/' || e.key === '-') && ddEl.value.length > 0) { e.preventDefault(); mmEl.focus(); }
  });
  mmEl.addEventListener('keydown', e => {
    if ((e.key === '/' || e.key === '-') && mmEl.value.length > 0) { e.preventDefault(); yyyyEl.focus(); }
  });
}

/**
 * Build a standalone segmented DD/MM/YYYY date field (same auto-advance
 * behaviour as initDateField) that works on element references rather than an
 * id — used for dynamically-created cells (e.g. per-lot sale date in Results).
 * @param {string} [iso] initial YYYY-MM-DD value
 * @param {Function} [onChange] called (with current ISO or '') whenever a segment changes
 * @returns {{ container: HTMLElement, getValue: () => string }}
 */
function buildDateField(iso, onChange) {
  const container = el('div', 'date-field date-field-compact');
  const ddEl = document.createElement('input');
  const mmEl = document.createElement('input');
  const yyyyEl = document.createElement('input');
  ddEl.className = 'date-dd'; ddEl.maxLength = 2; ddEl.placeholder = 'DD'; ddEl.inputMode = 'numeric';
  mmEl.className = 'date-mm'; mmEl.maxLength = 2; mmEl.placeholder = 'MM'; mmEl.inputMode = 'numeric';
  yyyyEl.className = 'date-yyyy'; yyyyEl.maxLength = 4; yyyyEl.placeholder = 'YYYY'; yyyyEl.inputMode = 'numeric';

  if (iso) {
    const [yyyy, mm, dd] = iso.split('-');
    ddEl.value = dd || ''; mmEl.value = mm || ''; yyyyEl.value = yyyy || '';
  }

  function getValue() {
    const dd = ddEl.value.padStart(2, '0');
    const mm = mmEl.value.padStart(2, '0');
    const yyyy = yyyyEl.value;
    if (!ddEl.value || !mmEl.value || yyyy.length !== 4) return '';
    return `${yyyy}-${mm}-${dd}`;
  }

  function advanceOnFull(srcEl, nextEl, maxLen) {
    srcEl.addEventListener('input', () => {
      srcEl.value = srcEl.value.replace(/\D/g, '');
      if (srcEl.value.length >= maxLen && nextEl) nextEl.focus();
      if (onChange) onChange(getValue());
    });
    if (nextEl) {
      nextEl.addEventListener('keydown', e => {
        if (e.key === 'Backspace' && nextEl.value === '') srcEl.focus();
      });
    }
  }
  advanceOnFull(ddEl, mmEl, 2);
  advanceOnFull(mmEl, yyyyEl, 2);
  advanceOnFull(yyyyEl, null, 4);
  ddEl.addEventListener('keydown', e => {
    if ((e.key === '/' || e.key === '-') && ddEl.value.length > 0) { e.preventDefault(); mmEl.focus(); }
  });
  mmEl.addEventListener('keydown', e => {
    if ((e.key === '/' || e.key === '-') && mmEl.value.length > 0) { e.preventDefault(); yyyyEl.focus(); }
  });

  container.appendChild(ddEl);
  container.appendChild(el('span', 'date-sep', '/'));
  container.appendChild(mmEl);
  container.appendChild(el('span', 'date-sep', '/'));
  container.appendChild(yyyyEl);
  return { container, getValue };
}

/**
 * Read the ISO YYYY-MM-DD value from a date-field div.
 * @param {string} containerId
 * @returns {string} ISO date or ''
 */
function getDateValue(containerId) {
  const c = document.getElementById(containerId);
  if (!c) return '';
  const dd = c.querySelector('.date-dd').value.padStart(2, '0');
  const mm = c.querySelector('.date-mm').value.padStart(2, '0');
  const yyyy = c.querySelector('.date-yyyy').value;
  if (!dd || !mm || yyyy.length !== 4) return '';
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Set a date-field div from an ISO YYYY-MM-DD string.
 * @param {string} containerId
 * @param {string} iso
 */
function setDateValue(containerId, iso) {
  const c = document.getElementById(containerId);
  if (!c || !iso) return;
  const [yyyy, mm, dd] = iso.split('-');
  c.querySelector('.date-dd').value = dd || '';
  c.querySelector('.date-mm').value = mm || '';
  c.querySelector('.date-yyyy').value = yyyy || '';
}

/**
 * Clear a date-field div.
 */
function clearDateValue(containerId) {
  const c = document.getElementById(containerId);
  if (!c) return;
  c.querySelectorAll('input').forEach(i => { i.value = ''; });
}

// ---------------------------------------------------------------------------
// Price loading
// ---------------------------------------------------------------------------

async function loadPrices() {
  const bundle = await loadPriceBundle();
  state.priceTable = bundle.table;
  const banner = document.getElementById('price-error');
  if (bundle.error) {
    banner.textContent = bundle.error;
    banner.style.display = '';
  } else {
    banner.style.display = 'none';
  }
}

// ---------------------------------------------------------------------------
// Build lot objects from validated inputs
// ---------------------------------------------------------------------------

function buildRsuLot(validated) {
  const { issuanceDate, shares, election, cashFraction, basisOverride } = validated;
  let adjustedBasis, adjustedBasisNoRoc, display;

  if (basisOverride != null) {
    const { adjustedBasis: rocBasis, applied } =
      applyRocAdjustments(basisOverride, issuanceDate, shares);
    adjustedBasis = rocBasis;
    adjustedBasisNoRoc = basisOverride;
    display = { fmv: null, sourceDate: null, matchType: 'override', basisOverride, rocApplied: applied };
  } else {
    const { originalBasis, fmv, price } = deriveOriginalBasis(issuanceDate, shares, state.priceTable);
    if (originalBasis == null) {
      return { error: `No VMW price found for ${issuanceDate}. Add the price on the Price Reference page or enter a basis override.` };
    }
    const { adjustedBasis: rocBasis, applied } =
      applyRocAdjustments(originalBasis, issuanceDate, shares);
    adjustedBasis = rocBasis;
    adjustedBasisNoRoc = originalBasis;
    display = { fmv, sourceDate: price.sourceDate, matchType: price.matchType, rocApplied: applied };
  }

  return { type: 'RSU', issuanceDate, shares, election, cashFraction, adjustedBasis, adjustedBasisNoRoc, display };
}

function buildEsppLot(input) {
  const { offeringDate, purchaseDate, shares, purchasePrice,
    fmvOffering: fmvOfferingRaw, fmvPurchase: fmvPurchaseRaw, election, cashFraction } = input;

  const fmvOffering = fmvOfferingRaw != null ? fmvOfferingRaw
    : (lookupVmwPrice(offeringDate, state.priceTable).price || 0);
  const fmvPurchase = fmvPurchaseRaw != null ? fmvPurchaseRaw
    : (lookupVmwPrice(purchaseDate, state.priceTable).price || 0);

  const esppResult = computeEsppBasis({
    offeringDate, purchaseDate, shares, purchasePrice, fmvOffering, fmvPurchase, election, cashFraction,
  });

  const { adjustedBasis: rocBasis, applied } =
    applyRocAdjustments(esppResult.adjustedBasis, purchaseDate, shares);

  return {
    type: 'ESPP', issuanceDate: purchaseDate, shares, election, cashFraction,
    adjustedBasis: rocBasis, adjustedBasisNoRoc: esppResult.adjustedBasis,
    display: {
      status: esppResult.status, ordinaryIncome: esppResult.ordinaryIncome,
      ordinaryIncomePerShare: esppResult.ordinaryIncomePerShare,
      purchasePrice: esppResult.purchasePrice, purchasePriceSource: esppResult.purchasePriceSource,
      fmvOffering, fmvPurchase, rocApplied: applied,
    },
    espp: { offeringDate, purchaseDate, shares, purchasePrice, fmvOffering, fmvPurchase, election, cashFraction },
  };
}

// ---------------------------------------------------------------------------
// Recompute and render everything
// ---------------------------------------------------------------------------

function recomputeAll() {
  if (state.lots.length === 0) {
    renderRsuTable(); renderEsppTable(); renderResults(null); renderSaleResults(null);
    return;
  }
  const result = aggregatePortfolio(state.lots);
  state.lastResult = result;
  renderRsuTable(); renderEsppTable(); renderResults(result);
  const defaults = state.sale || {};
  const saleResult = computeSale(state.lots, result.perLot, defaults.saleDate, defaults.salePrice);
  renderSaleResults(saleResult.perLot.length > 0 ? saleResult : null);
}

/** Build the current sale computation on demand (used by export buttons). */
function currentSaleResult() {
  if (!state.lastResult) return null;
  const defaults = state.sale || {};
  const saleResult = computeSale(state.lots, state.lastResult.perLot, defaults.saleDate, defaults.salePrice);
  return saleResult.perLot.length > 0 ? saleResult : null;
}

/**
 * Recompute + re-render ONLY the sale-results panel. Used by per-lot sale
 * inputs so editing them does not rebuild the Results table (which would
 * destroy the inputs and lose partially-typed values).
 */
function refreshSaleOnly() {
  renderSaleResults(currentSaleResult());
}

// ---------------------------------------------------------------------------
// Bulk RSU import
// ---------------------------------------------------------------------------

document.getElementById('bulk-import-btn').addEventListener('click', () => {
  const raw = document.getElementById('bulk-import-text').value;
  clearErrors('bulk-import-errors');

  const lines = raw.split('\n').map(l => l.trim()).filter(l => l.length > 0);
  if (lines.length === 0) { showErrors('bulk-import-errors', ['Paste at least one lot.']); return; }

  const lineErrors = [];
  const newLots = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    // Accept: DD/MM/YYYY, shares  or  DD/MM/YYYY shares  or  DD-MM-YYYY, shares
    const m = line.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})\s*[,\s]\s*(\d+(?:\.\d+)?)$/);
    if (!m) {
      lineErrors.push(`Line ${i + 1}: unrecognised format — expected "DD/MM/YYYY, shares"`);
      continue;
    }
    const [, dd, mm, yyyy, sharesStr] = m;
    const iso = `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;
    const shares = parseFloat(sharesStr);
    const { ok, errors, lot: validated } = validateLot({ vestDate: iso, shares: sharesStr, election: 'prorated' });
    if (!ok) { lineErrors.push(`Line ${i + 1} (${line}): ${errors.join('; ')}`); continue; }
    const lotOrErr = buildRsuLot(validated);
    if (lotOrErr.error) { lineErrors.push(`Line ${i + 1} (${iso}): ${lotOrErr.error}`); continue; }
    newLots.push(lotOrErr);
  }

  if (lineErrors.length) { showErrors('bulk-import-errors', lineErrors); }

  if (newLots.length > 0) {
    state.lots.push(...newLots);
    recomputeAll();
    document.getElementById('bulk-import-text').value = '';
    document.getElementById('bulk-import-details').open = false;
    if (lineErrors.length === 0) clearErrors('bulk-import-errors');
  }
});

// ---------------------------------------------------------------------------
// RSU form
// ---------------------------------------------------------------------------

initDateField('rsu-vest-date');

function getRsuFormValues() {
  return {
    vestDate: getDateValue('rsu-vest-date'),
    shares: document.getElementById('rsu-shares').value,
    election: document.getElementById('rsu-election').value,
    cashFraction: document.getElementById('rsu-cash-fraction').value,
    basisOverride: document.getElementById('rsu-basis-override').value,
  };
}

function fillRsuForm(lot) {
  setDateValue('rsu-vest-date', lot.issuanceDate);
  document.getElementById('rsu-shares').value = lot.shares;
  document.getElementById('rsu-election').value = lot.election;
  document.getElementById('rsu-cash-fraction').value = lot.cashFraction != null ? lot.cashFraction : '';
  document.getElementById('rsu-basis-override').value =
    lot.display && lot.display.basisOverride != null ? lot.display.basisOverride : '';
}

function clearRsuForm() {
  clearDateValue('rsu-vest-date');
  document.getElementById('rsu-shares').value = '';
  document.getElementById('rsu-election').value = 'prorated';
  document.getElementById('rsu-cash-fraction').value = '';
  document.getElementById('rsu-basis-override').value = '';
  clearErrors('rsu-errors');
}

document.getElementById('rsu-form').addEventListener('submit', e => {
  e.preventDefault();
  const raw = getRsuFormValues();
  const { ok, errors, lot: validated } = validateLot(raw);
  if (!ok) { showErrors('rsu-errors', errors); return; }

  const lotOrErr = buildRsuLot(validated);
  if (lotOrErr.error) { showErrors('rsu-errors', [lotOrErr.error]); return; }

  clearErrors('rsu-errors');
  if (state.editing.RSU) {
    const idx = state.lots.indexOf(state.editing.RSU);
    if (idx >= 0) state.lots[idx] = lotOrErr;
    state.editing.RSU = null;
    document.getElementById('rsu-submit-btn').textContent = 'Add RSU Lot';
    document.getElementById('rsu-cancel-btn').style.display = 'none';
  } else {
    state.lots.push(lotOrErr);
  }
  clearRsuForm();
  recomputeAll();
});

document.getElementById('rsu-cancel-btn').addEventListener('click', () => {
  state.editing.RSU = null;
  clearRsuForm();
  document.getElementById('rsu-submit-btn').textContent = 'Add RSU Lot';
  document.getElementById('rsu-cancel-btn').style.display = 'none';
});

// ---------------------------------------------------------------------------
// ESPP form
// ---------------------------------------------------------------------------

// Auto-fill FMV when date is complete
initDateField('espp-offering-date', iso => {
  const r = lookupVmwPrice(iso, state.priceTable);
  if (r.price != null) document.getElementById('espp-fmv-offering').value = r.price;
});
initDateField('espp-purchase-date', iso => {
  const r = lookupVmwPrice(iso, state.priceTable);
  if (r.price != null) document.getElementById('espp-fmv-purchase').value = r.price;
});

function getEsppFormValues() {
  return {
    offeringDate: getDateValue('espp-offering-date'),
    purchaseDate: getDateValue('espp-purchase-date'),
    shares: document.getElementById('espp-shares').value,
    purchasePrice: document.getElementById('espp-purchase-price').value,
    fmvOffering: document.getElementById('espp-fmv-offering').value,
    fmvPurchase: document.getElementById('espp-fmv-purchase').value,
    election: document.getElementById('espp-election').value,
    cashFraction: document.getElementById('espp-cash-fraction').value,
  };
}

function fillEsppForm(lot) {
  const e = lot.espp;
  setDateValue('espp-offering-date', e.offeringDate);
  setDateValue('espp-purchase-date', e.purchaseDate);
  document.getElementById('espp-shares').value = e.shares;
  document.getElementById('espp-purchase-price').value = e.purchasePrice != null ? e.purchasePrice : '';
  document.getElementById('espp-fmv-offering').value = e.fmvOffering;
  document.getElementById('espp-fmv-purchase').value = e.fmvPurchase;
  document.getElementById('espp-election').value = e.election;
  document.getElementById('espp-cash-fraction').value = e.cashFraction != null ? e.cashFraction : '';
}

function clearEsppForm() {
  clearDateValue('espp-offering-date');
  clearDateValue('espp-purchase-date');
  document.getElementById('espp-shares').value = '';
  document.getElementById('espp-purchase-price').value = '';
  document.getElementById('espp-fmv-offering').value = '';
  document.getElementById('espp-fmv-purchase').value = '';
  document.getElementById('espp-election').value = 'prorated';
  document.getElementById('espp-cash-fraction').value = '';
  clearErrors('espp-errors');
}

document.getElementById('espp-form').addEventListener('submit', e => {
  e.preventDefault();
  const raw = getEsppFormValues();
  const { ok, errors, input: validated } = validateEsppLot(raw);
  if (!ok) { showErrors('espp-errors', errors); return; }

  const lot = buildEsppLot(validated);
  clearErrors('espp-errors');
  if (state.editing.ESPP) {
    const idx = state.lots.indexOf(state.editing.ESPP);
    if (idx >= 0) state.lots[idx] = lot;
    state.editing.ESPP = null;
    document.getElementById('espp-submit-btn').textContent = 'Add ESPP Lot';
    document.getElementById('espp-cancel-btn').style.display = 'none';
  } else {
    state.lots.push(lot);
  }
  clearEsppForm();
  recomputeAll();
});

document.getElementById('espp-cancel-btn').addEventListener('click', () => {
  state.editing.ESPP = null;
  clearEsppForm();
  document.getElementById('espp-submit-btn').textContent = 'Add ESPP Lot';
  document.getElementById('espp-cancel-btn').style.display = 'none';
});

// ---------------------------------------------------------------------------
// Lot actions: edit / delete
// ---------------------------------------------------------------------------

function actionsCell(lot) {
  const td = el('td', 'actions-cell');

  const editBtn = el('button', 'btn-icon', '✎');
  editBtn.title = 'Edit';
  editBtn.addEventListener('click', () => {
    if (lot.type === 'RSU') {
      state.editing.RSU = lot;
      fillRsuForm(lot);
      document.getElementById('rsu-submit-btn').textContent = 'Update RSU Lot';
      document.getElementById('rsu-cancel-btn').style.display = '';
      document.getElementById('rsu-form').scrollIntoView({ behavior: 'smooth' });
    } else {
      state.editing.ESPP = lot;
      fillEsppForm(lot);
      document.getElementById('espp-submit-btn').textContent = 'Update ESPP Lot';
      document.getElementById('espp-cancel-btn').style.display = '';
      document.getElementById('espp-form').scrollIntoView({ behavior: 'smooth' });
    }
  });

  const delBtn = el('button', 'btn-icon btn-delete', '✕');
  delBtn.title = 'Delete';
  delBtn.addEventListener('click', () => {
    const idx = state.lots.indexOf(lot);
    if (idx >= 0) state.lots.splice(idx, 1);
    if (state.editing.RSU === lot) {
      state.editing.RSU = null; clearRsuForm();
      document.getElementById('rsu-submit-btn').textContent = 'Add RSU Lot';
      document.getElementById('rsu-cancel-btn').style.display = 'none';
    }
    if (state.editing.ESPP === lot) {
      state.editing.ESPP = null; clearEsppForm();
      document.getElementById('espp-submit-btn').textContent = 'Add ESPP Lot';
      document.getElementById('espp-cancel-btn').style.display = 'none';
    }
    recomputeAll();
  });

  td.appendChild(editBtn);
  td.appendChild(delBtn);
  return td;
}

/**
 * Build the editable "Sell this lot (AVGO)" cell for a lot row in the Results table.
 * Three inputs — AVGO shares to sell (blank = all), sale date, AVGO $/share.
 * A per-lot override takes priority over the bulk "Sell AVGO" default at the
 * bottom of the page. Edits update lot.sale and refresh ONLY the sale-results
 * panel (not the whole Results table) so partially-typed values are never wiped.
 * @param {object} lot
 */
function saleInputCell(lot) {
  const td = el('td', 'sale-input-cell');
  const s = lot.sale || {};

  const sharesInput = document.createElement('input');
  sharesInput.type = 'number';
  sharesInput.step = '0.01';
  sharesInput.min = '0';
  sharesInput.placeholder = 'AVGO shs (all)';
  sharesInput.title = 'AVGO shares to sell from this lot — leave blank to sell the whole lot';
  sharesInput.className = 'sale-lot-shares';
  if (s.sharesToSell != null) sharesInput.value = s.sharesToSell;

  const dateField = buildDateField(s.saleDate, () => commit());

  const priceInput = document.createElement('input');
  priceInput.type = 'number';
  priceInput.step = '0.01';
  priceInput.min = '0';
  priceInput.placeholder = 'AVGO $/sh';
  priceInput.title = 'AVGO sale price per share for this lot';
  priceInput.className = 'sale-lot-price';
  if (s.salePrice != null) priceInput.value = s.salePrice;

  function commit() {
    const sale = {};
    const iso = dateField.getValue();
    if (iso) sale.saleDate = iso;
    const price = parseFloat(priceInput.value);
    if (!isNaN(price) && price > 0) sale.salePrice = price;
    const shs = parseFloat(sharesInput.value);
    if (!isNaN(shs) && shs > 0) sale.sharesToSell = shs;

    if (Object.keys(sale).length === 0) delete lot.sale;
    else lot.sale = sale;
    refreshSaleOnly();
  }

  for (const input of [sharesInput, priceInput]) {
    input.addEventListener('change', commit);
    input.addEventListener('keydown', e => { if (e.key === 'Enter') { commit(); input.blur(); } });
  }

  td.appendChild(sharesInput);
  td.appendChild(dateField.container);
  td.appendChild(priceInput);
  return td;
}

// ---------------------------------------------------------------------------
// Render tables
// ---------------------------------------------------------------------------

function renderRsuTable() {
  const tbody = document.getElementById('rsu-tbody');
  tbody.innerHTML = '';
  const rsuLots = state.lots.filter(l => l.type === 'RSU');

  if (rsuLots.length === 0) {
    const tr = el('tr');
    const td = el('td', 'empty-msg', 'No RSU lots added yet.');
    td.colSpan = 6; tr.appendChild(td); tbody.appendChild(tr);
    return;
  }

  for (const lot of rsuLots) {
    const d = lot.display || {};
    const fmvText = d.fmv != null ? `FMV: $${d.fmv}` : (d.basisOverride != null ? 'Manual basis' : '');
    const matchWarn = d.matchType === 'nearest' ? ' ⚠ nearest' : '';
    const tr = el('tr');
    tr.appendChild(el('td', null, lot.issuanceDate));
    tr.appendChild(el('td', null, sh(lot.shares)));
    tr.appendChild(el('td', null, lot.election));
    tr.appendChild(el('td', d.matchType === 'nearest' ? 'warn' : null, fmvText + matchWarn));
    tr.appendChild(el('td', null, usd(lot.adjustedBasis)));
    tr.appendChild(actionsCell(lot));
    tbody.appendChild(tr);
  }
}

function renderEsppTable() {
  const tbody = document.getElementById('espp-tbody');
  tbody.innerHTML = '';
  const esppLots = state.lots.filter(l => l.type === 'ESPP');

  if (esppLots.length === 0) {
    const tr = el('tr');
    const td = el('td', 'empty-msg', 'No ESPP lots added yet.');
    td.colSpan = 8; tr.appendChild(td); tbody.appendChild(tr);
    return;
  }

  for (const lot of esppLots) {
    const d = lot.display || {};
    const tr = el('tr');
    tr.appendChild(el('td', null, lot.espp ? lot.espp.offeringDate : ''));
    tr.appendChild(el('td', null, lot.issuanceDate));
    tr.appendChild(el('td', null, sh(lot.shares)));
    tr.appendChild(el('td', d.status === 'disqualifying' ? 'warn' : 'good', d.status || ''));
    tr.appendChild(el('td', null,
      `${usd(d.purchasePrice)}${d.purchasePriceSource === 'auto' ? ' (auto)' : ''}`));
    tr.appendChild(el('td', null, usd(d.ordinaryIncome)));
    tr.appendChild(el('td', null, usd(lot.adjustedBasis)));
    tr.appendChild(actionsCell(lot));
    tbody.appendChild(tr);
  }
}

function renderResults(result) {
  const section = document.getElementById('results-section');
  if (!result) {
    section.innerHTML = '<p class="empty-msg">Add lots above to see results.</p>';
    return;
  }

  const rows = state.lots.map((lot, i) => {
    const r = result.perLot[i];
    const tr = el('tr');
    tr.appendChild(el('td', null, lot.type));
    tr.appendChild(el('td', null, lot.issuanceDate));
    tr.appendChild(el('td', null, sh(lot.shares)));
    tr.appendChild(el('td', null, sh(r.avgoShares)));
    tr.appendChild(el('td', null, sh(r.avgoSharesPostSplit)));
    tr.appendChild(el('td', 'basis-roc', usd(r.avgoBasisTotal)));
    tr.appendChild(el('td', null, usd(r.avgoBasisPerShare)));
    tr.appendChild(el('td', null, usd(r.avgoBasisPerSharePostSplit)));
    tr.appendChild(el('td', 'basis-noroc', usd(r.avgoBasisTotalNoRoc)));
    tr.appendChild(el('td', null, usd(r.avgoBasisPerShareNoRoc)));
    tr.appendChild(el('td', null, usd(r.avgoBasisPerSharePostSplitNoRoc)));
    tr.appendChild(el('td', r.recognizedGain > 0 ? 'warn' : null, usd(r.recognizedGain)));
    tr.appendChild(saleInputCell(lot));
    return tr;
  });

  const table = document.createElement('table');
  table.className = 'results-table';
  table.innerHTML = `
    <thead><tr>
      <th>Type</th><th>Acq. Date</th><th>VMW Shares</th>
      <th>AVGO (pre-split)</th><th>AVGO (post-split)</th>
      <th class="basis-roc">Basis ROC-adj ✓<br><small>(file this)</small></th>
      <th>$/sh pre</th><th>$/sh post</th>
      <th class="basis-noroc">Basis no-ROC<br><small>(broker 1099-B)</small></th>
      <th>$/sh pre</th><th>$/sh post</th>
      <th>Recognized Gain</th>
      <th>Sell this lot<br><small>(AVGO shares · date · AVGO $/sh)</small></th>
    </tr></thead>
    <tbody id="results-tbody"></tbody>
    <tfoot><tr>
      <th colspan="3">TOTAL</th>
      <th>${sh(result.totalAvgoShares)}</th>
      <th>${sh(result.totalAvgoSharesPostSplit)}</th>
      <th class="basis-roc">${usd(result.totalAvgoBasis)}</th>
      <th></th><th></th>
      <th class="basis-noroc">${usd(result.totalAvgoBasisNoRoc)}</th>
      <th></th><th></th>
      <th>${usd(result.totalRecognizedGain)}</th>
      <th></th>
    </tr></tfoot>`;

  const tbody = table.querySelector('#results-tbody');
  for (const tr of rows) tbody.appendChild(tr);

  section.innerHTML = '<h2>Results</h2>';
  section.appendChild(table);
}

// ---------------------------------------------------------------------------
// Sale section
// ---------------------------------------------------------------------------

initDateField('sale-date');

document.getElementById('sale-form').addEventListener('submit', e => {
  e.preventDefault();
  const saleDate = getDateValue('sale-date');
  const salePrice = parseFloat(document.getElementById('sale-price').value);
  clearErrors('sale-errors');

  const errors = [];
  if (!saleDate) errors.push('Sale date must be complete (DD/MM/YYYY)');
  if (isNaN(salePrice) || salePrice <= 0) errors.push('Sale price must be a positive number');
  if (errors.length) { showErrors('sale-errors', errors); return; }
  if (!state.lastResult) { showErrors('sale-errors', ['Add lots first.']); return; }

  // Sets the default applied to any lot without its own per-lot override
  // (see the "Sale Date / Price" column in the Results table above).
  state.sale = { saleDate, salePrice };
  recomputeAll();
});

document.getElementById('sale-clear-btn').addEventListener('click', () => {
  state.sale = null;
  document.getElementById('sale-date') && clearDateValue('sale-date');
  document.getElementById('sale-price').value = '';
  recomputeAll();
});

function renderSaleResults(sale) {
  const div = document.getElementById('sale-results');
  if (!sale) { div.innerHTML = '<p class="empty-msg">Set a sale date/price above (default, or per-lot in the Results table) to see gain.</p>'; return; }

  const rows = sale.perLot.map(r => {
    const tr = el('tr');
    tr.appendChild(el('td', null, r.type));
    tr.appendChild(el('td', null, r.acquisitionDate));
    tr.appendChild(el('td', null, r.saleDate));
    tr.appendChild(el('td', null, usd(r.salePrice)));
    const sharesText = r.partial ? `${sh(r.shares)} of ${sh(r.available)}` : sh(r.shares);
    tr.appendChild(el('td', r.partial ? 'warn' : null, sharesText));
    tr.appendChild(el('td', null, r.postSplit ? 'post-split' : 'pre-split'));
    tr.appendChild(el('td', null, usd(r.proceeds)));
    tr.appendChild(el('td', null, usd(r.basis)));
    tr.appendChild(el('td', r.gain < 0 ? 'neg' : null, usd(r.gain)));
    tr.appendChild(el('td', r.term === 'short' ? 'warn' : 'good',
      r.term === 'long' ? 'Long-term' : 'Short-term'));
    return tr;
  });

  div.innerHTML = `
    <h3>Sale Results — per lot (AVGO)</h3>
    <table class="results-table">
      <thead><tr>
        <th>Type</th><th>Acquisition</th><th>Sale Date</th><th>AVGO Sale Price</th>
        <th>AVGO Shares Sold</th><th>Split</th><th>Proceeds</th>
        <th>Basis (ROC-adj)</th><th>Gain/Loss</th><th>Term</th>
      </tr></thead>
      <tbody id="sale-tbody"></tbody>
      <tfoot>
        <tr>
          <th colspan="4">TOTAL</th>
          <th>${sh(sale.totalShares)}</th>
          <th></th>
          <th>${usd(sale.totalProceeds)}</th>
          <th>${usd(sale.totalBasis)}</th>
          <th>${usd(sale.totalGain)}</th>
          <th></th>
        </tr>
        <tr><th colspan="8">Long-term gain</th>
            <th class="good">${usd(sale.longTermGain)}</th><th></th></tr>
        <tr><th colspan="8">Short-term gain</th>
            <th class="${sale.shortTermGain > 0 ? 'warn' : ''}">${usd(sale.shortTermGain)}</th><th></th></tr>
      </tfoot>
    </table>`;

  const tbody = div.querySelector('#sale-tbody');
  for (const tr of rows) tbody.appendChild(tr);
}

// ---------------------------------------------------------------------------
// Export buttons
// ---------------------------------------------------------------------------

document.getElementById('export-xls-btn').addEventListener('click', () => {
  if (!state.lastResult) return;
  const stamp = new Date().toISOString().slice(0, 10);
  exportXls(state.lastResult, state.lots, stamp, currentSaleResult());
});

document.getElementById('export-pdf-btn').addEventListener('click', () => {
  if (!state.lastResult) return;
  const stamp = new Date().toISOString().slice(0, 10);
  exportPdf(state.lastResult, state.lots, stamp, currentSaleResult());
});

// ---------------------------------------------------------------------------
// Cross-tab price sync
// ---------------------------------------------------------------------------

window.addEventListener('storage', e => {
  if (e.key === OVERRIDE_KEY) {
    loadPrices().then(recomputeAll);
  }
});

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------

(async () => {
  await loadPrices();
  recomputeAll();
})();
