/**
 * CPA-ready Excel and PDF export — impure (DOM, blob download, print window).
 * XLS and PDF share the same buildModel() / saleHtml() logic for consistency.
 */

/** Format number as USD */
function usd(n) {
  if (n == null) return '—';
  return '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Format share count to 2 dp */
function sh(n) {
  if (n == null) return '—';
  return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/**
 * Build the shared report data model from result + lots.
 * @param {object} result - aggregatePortfolio() output
 * @param {Array} lots - state.lots[]
 * @param {string} stamp - ISO date stamp
 * @returns {{ headers, rows, totals, footnotes }}
 */
function buildModel(result, lots) {
  const headers = [
    'Type', 'Acquisition Date', 'Shares (VMW)', 'Election',
    'AVGO Shares (pre-split)', 'AVGO Shares (post-split)',
    'Basis ROC-adj ✓ (file this)', 'Basis/sh pre-split (ROC-adj)',
    'Basis/sh post-split (ROC-adj)',
    'Basis no-ROC (broker 1099-B)', 'Basis/sh pre-split (no-ROC)',
    'Basis/sh post-split (no-ROC)',
    'Recognized Gain (2023)', 'Notes',
  ];

  const rows = lots.map((lot, i) => {
    const r = result.perLot[i];
    const d = lot.display || {};
    const notes = [];
    if (d.matchType === 'nearest') notes.push(`Price from ${d.sourceDate} (nearest prior)`);
    if (d.rocApplied && d.rocApplied.length) notes.push('Dell ROC applied');
    if (lot.type === 'ESPP') {
      notes.push(`ESPP ${d.status || ''}`);
      if (d.ordinaryIncome) notes.push(`Ord. income: ${usd(d.ordinaryIncome)}`);
    }
    return [
      lot.type, lot.issuanceDate, sh(lot.shares), lot.election,
      sh(r.avgoShares), sh(r.avgoSharesPostSplit),
      usd(r.avgoBasisTotal), usd(r.avgoBasisPerShare), usd(r.avgoBasisPerSharePostSplit),
      usd(r.avgoBasisTotalNoRoc), usd(r.avgoBasisPerShareNoRoc), usd(r.avgoBasisPerSharePostSplitNoRoc),
      usd(r.recognizedGain),
      notes.join('; '),
    ];
  });

  const totals = [
    'TOTAL', '', sh(lots.reduce((s, l) => s + l.shares, 0)), '',
    sh(result.totalAvgoShares), sh(result.totalAvgoSharesPostSplit),
    usd(result.totalAvgoBasis), '', '',
    usd(result.totalAvgoBasisNoRoc), '', '',
    usd(result.totalRecognizedGain), '',
  ];

  return { headers, rows, totals };
}

/**
 * Build HTML for the sale section (shared by XLS and PDF).
 * @param {object} sale - computeSale() output merged with {saleDate, salePrice}
 * @returns {string}
 */
function saleHtml(sale) {
  if (!sale) return '';
  const rows = sale.perLot.map(r =>
    `<tr>
      <td>${r.type}</td><td>${r.acquisitionDate}</td>
      <td>${r.saleDate}</td><td>${usd(r.salePrice)}</td>
      <td>${r.partial ? `${sh(r.shares)} of ${sh(r.available)}` : sh(r.shares)}</td>
      <td>${r.postSplit ? 'post-split' : 'pre-split'}</td>
      <td>${usd(r.proceeds)}</td>
      <td>${usd(r.basis)}</td><td>${usd(r.gain)}</td>
      <td>${r.term === 'long' ? 'Long-term' : 'Short-term'}</td>
    </tr>`
  ).join('');
  return `
    <h2>What-If Sale — per lot (AVGO)</h2>
    <table border="1" cellspacing="0" cellpadding="4">
      <thead><tr>
        <th>Type</th><th>Acquisition</th><th>Sale Date</th><th>AVGO Sale Price</th>
        <th>AVGO Shares Sold</th><th>Split</th><th>Proceeds</th>
        <th>Basis (ROC-adj)</th><th>Gain/Loss</th><th>Term</th>
      </tr></thead>
      <tbody>${rows}</tbody>
      <tfoot><tr>
        <th colspan="4">TOTAL</th>
        <th>${sh(sale.totalShares)}</th>
        <th></th>
        <th>${usd(sale.totalProceeds)}</th>
        <th>${usd(sale.totalBasis)}</th>
        <th>${usd(sale.totalGain)}</th>
        <th></th>
      </tr>
      <tr><th colspan="9">Long-term gain</th><th>${usd(sale.longTermGain)}</th></tr>
      <tr><th colspan="9">Short-term gain</th><th>${usd(sale.shortTermGain)}</th></tr>
      </tfoot>
    </table>`;
}

/**
 * Build the full HTML report body (used for both XLS and PDF).
 */
function reportHtml(result, lots, stamp, sale) {
  const { headers, rows, totals } = buildModel(result, lots);
  const thead = `<tr>${headers.map(h => `<th>${h}</th>`).join('')}</tr>`;
  const tbody = rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('');
  const tfoot = `<tr>${totals.map(c => `<th>${c}</th>`).join('')}</tr>`;

  return `
    <h1>VMW &rarr; AVGO Cost Basis Report</h1>
    <p>Generated: ${stamp} &nbsp;|&nbsp;
       <strong>&#9888; Tool-generated estimate, not tax advice.
       Verify against official Form 8937 and a tax professional.</strong></p>
    <h2>Cost Basis by Lot</h2>
    <table border="1" cellspacing="0" cellpadding="4">
      <thead>${thead}</thead>
      <tbody>${tbody}</tbody>
      <tfoot>${tfoot}</tfoot>
    </table>
    ${saleHtml(sale)}
    <hr>
    <h3>Transaction &amp; Tax Notes</h3>
    <table border="0" cellspacing="0" cellpadding="5" style="width:100%;border-collapse:collapse">
      <tr style="background:#f0f4f8">
        <td style="width:30%;font-weight:bold;vertical-align:top;padding:6px 8px;border:1px solid #ccc">
          Transaction
        </td>
        <td style="padding:6px 8px;border:1px solid #ccc">
          Broadcom (AVGO) acquisition of VMware (VMW), closed <strong>2023-11-22</strong>.
        </td>
      </tr>
      <tr>
        <td style="font-weight:bold;vertical-align:top;padding:6px 8px;border:1px solid #ccc">
          Consideration per VMW share
        </td>
        <td style="padding:6px 8px;border:1px solid #ccc">
          <strong>$142.50 cash</strong> OR <strong>0.252 AVGO</strong>; proration applied
          (default 47.9% cash / 52.1% stock). AVGO fair market value at merger
          (IRS Form 8937): <strong>$979.50 per share</strong> (pre-split).
        </td>
      </tr>
      <tr style="background:#f0f4f8">
        <td style="font-weight:bold;vertical-align:top;padding:6px 8px;border:1px solid #ccc">
          Tax treatment
        </td>
        <td style="padding:6px 8px;border:1px solid #ccc">
          IRC &sect;356 reorganization &mdash; gain recognized <em>to the extent of boot (cash)</em>;
          losses are <strong>not</strong> recognized. If the merger is instead treated as fully
          taxable, AVGO basis steps up to the $979.50 FMV &mdash; confirm with your CPA.
        </td>
      </tr>
      <tr>
        <td style="font-weight:bold;vertical-align:top;padding:6px 8px;border:1px solid #ccc">
          Basis-allocation method
        </td>
        <td style="padding:6px 8px;border:1px solid #ccc">
          Figures use the <strong>IRC &sect;356/&sect;358 substituted-basis method</strong>:
          the lot&rsquo;s entire surrendered basis carries to the AVGO shares received
          (<em>basis = old basis &minus; cash received + recognized gain</em>), spread over
          the retained shares.<br><br>
          A broker 1099-B (e.g. eTrade) often instead <strong>bifurcates</strong> the lot &mdash;
          treating the cash portion as a separate sale and carrying only the stock-portion basis
          &mdash; which yields a <em>lower</em> per-share basis
          (&asymp;&nbsp;this figure &times;&nbsp;stock-election fraction).
          The two methods give <strong>different per-share basis but the same total recognized
          gain</strong>.<br><br>
          <strong>CPA:</strong> confirm the intended method against Broadcom&rsquo;s official
          Form 8937.
        </td>
      </tr>
      <tr style="background:#f0f4f8">
        <td style="font-weight:bold;vertical-align:top;padding:6px 8px;border:1px solid #ccc">
          Legend &mdash; two basis columns
        </td>
        <td style="padding:6px 8px;border:1px solid #ccc">
          <strong>&ldquo;ROC-adj ✓ &mdash; file this&rdquo;</strong>: basis
          <em>after</em> Dell return-of-capital reductions
          (<strong>$10.18/sh</strong> in 2018 + <strong>$16.87/sh</strong> in 2021,
          on shares held across those record dates). This is the <strong>tax-correct basis</strong>
          and is generally what to file.<br><br>
          <strong>&ldquo;no-ROC &mdash; broker 1099-B&rdquo;</strong>: basis
          <em>without</em> those reductions. This usually matches the broker/eTrade 1099-B,
          which omits the Dell ROC and therefore <em>overstates basis / understates gain</em>.
          Use this column to reconcile against your broker statement.
        </td>
      </tr>
      <tr>
        <td style="font-weight:bold;vertical-align:top;padding:6px 8px;border:1px solid #ccc">
          10-for-1 forward split
        </td>
        <td style="padding:6px 8px;border:1px solid #ccc">
          Effective <strong>2024-07-15</strong>: post-split share counts and per-share basis
          are shown alongside pre-split figures. Total basis and recognized gain are
          <strong>unaffected</strong> by the split.
        </td>
      </tr>
      <tr style="background:#f0f4f8">
        <td style="font-weight:bold;vertical-align:top;padding:6px 8px;border:1px solid #ccc">
          ESPP lots (IRC &sect;423)
        </td>
        <td style="padding:6px 8px;border:1px solid #ccc">
          Ordinary income is compensation taxable in 2023 (often already on the W-2 for
          disqualifying dispositions &mdash; <strong>do not double-count</strong>). It is added
          to basis; the capital-gain column is computed on that adjusted basis.
        </td>
      </tr>
      <tr>
        <td style="font-weight:bold;vertical-align:top;padding:6px 8px;border:1px solid #ccc;
            color:#991b1b;background:#fef2f2">
          Disclaimer
        </td>
        <td style="padding:6px 8px;border:1px solid #ccc;background:#fef2f2">
          <strong>Tool-generated estimate, not tax advice.</strong>
          Verify all figures against the official IRS Form 8937 and a qualified tax professional
          before filing.
        </td>
      </tr>
    </table>`;
}

/**
 * Export as Excel-readable HTML workbook.
 * @param {object} result - aggregatePortfolio() output
 * @param {Array} lots
 * @param {string} stamp
 * @param {object|null} [sale]
 */
export function exportXls(result, lots, stamp, sale = null) {
  const body = reportHtml(result, lots, stamp, sale);
  const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office"
    xmlns:x="urn:schemas-microsoft-com:office:excel"
    xmlns="http://www.w3.org/TR/REC-html40">
    <head><meta charset="utf-8">
    <style>table{border-collapse:collapse}th,td{padding:4px 8px;border:1px solid #aaa}
    th{background:#f0f0f0}tfoot th{background:#ddd}</style></head>
    <body>${body}</body></html>`;
  const blob = new Blob([html], { type: 'application/vnd.ms-excel' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'vmw-avgo-cost-basis.xls';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Export as print-styled PDF — opens in a new tab via blob URL so the
 * calculator page is never navigated away from and no data is lost.
 * @param {object} result - aggregatePortfolio() output
 * @param {Array} lots
 * @param {string} stamp
 * @param {object|null} [sale]
 */
export function exportPdf(result, lots, stamp, sale = null) {
  const body = reportHtml(result, lots, stamp, sale);
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8">
    <title>VMW→AVGO Cost Basis</title>
    <style>
      body{font-family:Arial,sans-serif;font-size:10px;margin:20px}
      table{border-collapse:collapse;width:100%;margin-bottom:16px}
      th,td{padding:3px 6px;border:1px solid #aaa;white-space:nowrap}
      th{background:#f0f0f0}tfoot th{background:#ddd}
      h1{font-size:16px}h2{font-size:13px}h3{font-size:11px}
      @media print{body{margin:10px}}
    </style>
    <script>window.onload = () => window.print();<\/script>
    </head>
    <body>${body}</body></html>`;
  const blob = new Blob([html], { type: 'text/html' });
  const url = URL.createObjectURL(blob);
  const tab = window.open(url, '_blank');
  if (!tab) {
    alert('Pop-up blocked — please allow pop-ups for this page and try again.');
  }
  // Revoke after a delay to let the new tab load the content
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
