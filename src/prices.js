/**
 * VMW Price Reference editor page controller.
 * Impure: reads DOM, localStorage, price JSON.
 */

import { loadPriceBundle, saveOverride, clearOverrides, OVERRIDE_KEY } from './priceStore.js';
import { lookupVmwPrice } from './priceLookup.js';

let bundle = { base: {}, overrides: {}, table: {} };

function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}

// ---------------------------------------------------------------------------
// Custom DD/MM/YYYY date field helpers (same pattern as app.js)
// ---------------------------------------------------------------------------

function initDateField(containerId, onComplete) {
  const container = document.getElementById(containerId);
  if (!container) return;
  const ddEl = container.querySelector('.date-dd');
  const mmEl = container.querySelector('.date-mm');
  const yyyyEl = container.querySelector('.date-yyyy');

  function onlyDigits(e) { e.target.value = e.target.value.replace(/\D/g, ''); }

  function advanceOnFull(srcEl, nextEl, maxLen) {
    srcEl.addEventListener('input', e => {
      onlyDigits(e);
      if (srcEl.value.length >= maxLen && nextEl) nextEl.focus();
      if (srcEl === yyyyEl && srcEl.value.length === 4) {
        const iso = getDateValue(containerId);
        if (iso && onComplete) onComplete(iso);
      }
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
}

function getDateValue(containerId) {
  const c = document.getElementById(containerId);
  if (!c) return '';
  const dd = c.querySelector('.date-dd').value.padStart(2, '0');
  const mm = c.querySelector('.date-mm').value.padStart(2, '0');
  const yyyy = c.querySelector('.date-yyyy').value;
  if (!dd || !mm || yyyy.length !== 4) return '';
  return `${yyyy}-${mm}-${dd}`;
}

function setDateValue(containerId, iso) {
  const c = document.getElementById(containerId);
  if (!c || !iso) return;
  const [yyyy, mm, dd] = iso.split('-');
  c.querySelector('.date-dd').value = dd || '';
  c.querySelector('.date-mm').value = mm || '';
  c.querySelector('.date-yyyy').value = yyyy || '';
}

// ---------------------------------------------------------------------------
// Price table render
// ---------------------------------------------------------------------------

function renderTable() {
  const tbody = document.getElementById('price-tbody');
  tbody.innerHTML = '';

  const allDates = Array.from(new Set([
    ...Object.keys(bundle.base),
    ...Object.keys(bundle.overrides),
  ])).sort().reverse();

  for (const date of allDates) {
    const isOverride = bundle.overrides[date] != null;
    const tr = el('tr', isOverride ? 'overridden' : '');

    tr.appendChild(el('td', null, date));
    tr.appendChild(el('td', null,
      bundle.base[date] != null ? `$${bundle.base[date].toFixed(2)}` : '—'));
    tr.appendChild(el('td', 'override-cell',
      isOverride ? `$${bundle.overrides[date].toFixed(2)}` : ''));

    const input = document.createElement('input');
    input.type = 'number'; input.step = '0.01'; input.min = '0';
    input.placeholder = 'Override price'; input.className = 'price-input';
    if (isOverride) input.value = bundle.overrides[date];

    const saveBtn = el('button', 'btn-sm', 'Save');
    saveBtn.addEventListener('click', () => {
      const val = parseFloat(input.value);
      if (isNaN(val) || val <= 0) { input.classList.add('error'); return; }
      input.classList.remove('error');
      saveOverride(date, val);
      reload();
    });

    const actionTd = el('td', 'price-action');
    actionTd.appendChild(input);
    actionTd.appendChild(saveBtn);

    if (isOverride) {
      const revertBtn = el('button', 'btn-sm btn-danger', 'Revert');
      revertBtn.addEventListener('click', () => {
        const overrides = JSON.parse(localStorage.getItem(OVERRIDE_KEY) || '{}');
        delete overrides[date];
        localStorage.setItem(OVERRIDE_KEY, JSON.stringify(overrides));
        reload();
      });
      actionTd.appendChild(revertBtn);
    }

    tr.appendChild(actionTd);
    tbody.appendChild(tr);
  }
}

// ---------------------------------------------------------------------------
// Forms
// ---------------------------------------------------------------------------

initDateField('lookup-date');
initDateField('new-price-date');

document.getElementById('lookup-form').addEventListener('submit', e => {
  e.preventDefault();
  const resultEl = document.getElementById('lookup-result');
  const date = getDateValue('lookup-date');
  if (!date) { resultEl.textContent = 'Please enter a complete date (DD/MM/YYYY)'; return; }
  const r = lookupVmwPrice(date, bundle.table);
  if (r.matchType === 'missing') {
    resultEl.textContent = `No price found for ${date} or any prior date.`;
  } else if (r.matchType === 'exact') {
    resultEl.textContent = `${date}: $${r.price.toFixed(2)} (exact match)`;
  } else {
    resultEl.textContent = `${date}: $${r.price.toFixed(2)} (nearest prior: ${r.sourceDate})`;
  }
});

document.getElementById('add-price-form').addEventListener('submit', e => {
  e.preventDefault();
  const errEl = document.getElementById('add-price-error');
  const date = getDateValue('new-price-date');
  const price = parseFloat(document.getElementById('new-price-value').value);

  errEl.textContent = '';
  const errs = [];
  if (!date) errs.push('Enter a complete date (DD/MM/YYYY)');
  if (isNaN(price) || price <= 0) errs.push('Price must be a positive number');
  if (errs.length) { errEl.textContent = errs.join('; '); return; }

  saveOverride(date, price);
  // Clear the date field
  const c = document.getElementById('new-price-date');
  c.querySelectorAll('input').forEach(i => { i.value = ''; });
  document.getElementById('new-price-value').value = '';
  reload();
});

document.getElementById('clear-overrides-btn').addEventListener('click', () => {
  if (!confirm('Revert all price overrides to seed data?')) return;
  clearOverrides();
  reload();
});

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------

async function reload() {
  bundle = await loadPriceBundle();
  const banner = document.getElementById('price-error');
  if (bundle.error) {
    banner.textContent = bundle.error;
    banner.style.display = '';
  } else {
    banner.style.display = 'none';
  }
  renderTable();
}

reload();
