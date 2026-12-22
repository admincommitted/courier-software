import { customerSection } from '../masters/party-settings';
import { swOn } from '../notifications/switch-map';
import type { InvoiceDetail } from './invoices.service';

export const esc = (v: unknown) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
/** Indian money format with 2 decimals (1,23,456.00). */
export const inr = (v: unknown) => Number(v ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export type IrnBlock = { irn: string; ackNo: string; ackDate: Date; qrSvg: string; sandbox: boolean } | null;

/** The built-in invoice print (HTML). */
export function invoiceHtml(inv: InvoiceDetail, irn: IrnBlock = null) {
  // Customer switches for the invoice PDF.
  const st = inv.customer.settings;
  const hideFreight = swOn(st, 'hide_freight_in_invoice_pdf');
  const hideRef = swOn(st, 'hide_ref_in_invoice_pdf');
  const fwdForRef = swOn(st, 'show_forwarding_no_instead_of_reference_no_in_invoice_pdf');
  const refOf = (s: { referenceNo: string | null; forwardingNo: string | null }) => (fwdForRef ? s.forwardingNo : s.referenceNo) ?? '';
  const opts = customerSection(st, 'options');
  const custom = swOn(st, 'display_custom_billing_details_in_invoice') && opts.placeOfSupplyName
    ? `<br><b>Place of supply</b><br>${esc(opts.placeOfSupplyName)}<br>${esc(opts.placeOfSupplyAddress ?? '')} ${esc(opts.placeOfSupplyState ?? '')}` : '';
  const taxNote = inv.taxMode === 'LUT' ? 'Supply meant for SEZ / export under LUT without payment of IGST' : inv.taxMode === 'SEZ_IGST' ? 'Supply to SEZ with payment of IGST' : inv.taxMode === 'RCM' ? 'Tax payable on reverse charge: Yes' : inv.taxMode === 'NONE' ? 'GST not charged' : '';
  const rows = inv.shipments
    .map(
      (s, i) => `<tr><td>${i + 1}</td><td>${esc(s.awbNo)}</td>${hideRef ? '' : `<td>${esc(refOf(s))}</td>`}<td>${s.bookingDate.toISOString().slice(0, 10)}</td><td>${esc(s.service.code)}</td><td>${esc(s.destCity ?? '')} ${esc(s.destCountry)}</td><td class=r>${s.pieces}</td><td class=r>${esc(s.chargeableWeight)}</td>${hideFreight ? '' : `<td class=r>${inr(s.freight)}</td>`}<td class=r>${inr(s.fuelSurcharge)}</td><td class=r>${inr(s.otherCharges)}</td><td class=r>${Number(s.discount) ? inr(s.discount) : ''}</td><td class=r>${inr(s.taxableAmount)}</td></tr>`,
    )
    .join('');
  const c = inv.company;
  const cu = inv.customer;
  return `<!doctype html><html><head><meta charset=utf-8><title>${esc(inv.invoiceNo)}</title><style>
body{font:12px/1.4 system-ui,sans-serif;margin:24px;color:#111}h1{font-size:18px;margin:0}table{border-collapse:collapse;width:100%;margin-top:12px}
th,td{border:1px solid #bbb;padding:4px 6px;text-align:left}th{background:#f2f2f2}.r{text-align:right}.grid{display:flex;justify-content:space-between;gap:24px;margin-top:12px}
.cancel{color:#b00;font-weight:700;font-size:16px}.irn{display:flex;gap:10px;align-items:flex-start;font-size:11px;max-width:420px;word-break:break-all}.irn .cancel{font-size:11px}.qr svg{width:110px;height:110px}@media print{body{margin:8mm}}</style></head><body>
<h1>${esc(c.name)}</h1><div>${esc(c.address ?? '')}<br>GSTIN: ${esc(c.gstin ?? '-')} · State: ${esc(c.state)}</div>
${inv.status === 'CANCELLED' ? '<p class=cancel>CANCELLED</p>' : ''}
<div class=grid><div><b>Bill to</b><br>${esc(cu.name)} (${esc(cu.code)})<br>${esc(cu.address ?? '')} ${esc(cu.city ?? '')}<br>GSTIN: ${esc(cu.gstin ?? '-')} · State: ${esc(cu.state ?? '-')}${custom}</div>
${irn ? `<div class=irn><div class=qr>${irn.qrSvg}</div><div>IRN: <b>${esc(irn.irn)}</b><br>Ack no.: ${esc(irn.ackNo)} · Ack date: ${irn.ackDate.toISOString().slice(0, 10)}${irn.sandbox ? '<br><b class=cancel>SANDBOX IRN: test only, not reported to GST</b>' : ''}</div></div>` : ''}
<div><b>Tax Invoice</b><br>No: ${esc(inv.invoiceNo)}<br>Date: ${inv.invoiceDate.toISOString().slice(0, 10)}<br>Period: ${inv.periodFrom.toISOString().slice(0, 10)} to ${inv.periodTo.toISOString().slice(0, 10)}<br>SAC: 996812 (courier services)</div></div>
<table><thead><tr><th>#</th><th>AWB</th>${hideRef ? '' : `<th>${fwdForRef ? 'Forwarding no.' : 'Ref no.'}</th>`}<th>Date</th><th>Service</th><th>Destination</th><th class=r>Pcs</th><th class=r>Chg Wt</th>${hideFreight ? '' : '<th class=r>Freight</th>'}<th class=r>FSC</th><th class=r>Other</th><th class=r>Disc.</th><th class=r>Taxable</th></tr></thead><tbody>${rows}</tbody></table>
<table style="width:40%;margin-left:auto"><tr><td>Taxable value</td><td class=r>${inr(inv.taxableAmount)}</td></tr>
${Number(inv.igst) > 0 ? `<tr><td>IGST @ ${esc(inv.gstRate)}%</td><td class=r>${inr(inv.igst)}</td></tr>` : `<tr><td>CGST @ ${Number(inv.gstRate) / 2}%</td><td class=r>${inr(inv.cgst)}</td></tr><tr><td>SGST @ ${Number(inv.gstRate) / 2}%</td><td class=r>${inr(inv.sgst)}</td></tr>`}
${Number(inv.nonTaxableAmount) > 0 ? `<tr><td>Non-taxable charges (duty / reimbursements)</td><td class=r>${inr(inv.nonTaxableAmount)}</td></tr>` : ''}
${Number(inv.roundOff) ? `<tr><td>Round off</td><td class=r>${inr(inv.roundOff)}</td></tr>` : ''}
<tr><th>Total</th><th class=r>₹ ${inr(inv.total)}</th></tr></table>${taxNote ? `<p><b>${taxNote}</b></p>` : ''}
${c.bankName ? `<p>Bank: ${esc(c.bankName)} · A/c ${esc(c.bankAccNo)} · IFSC ${esc(c.bankIfsc)}</p>` : ''}
<p style="margin-top:40px;text-align:right">For ${esc(c.name)}<br><br>Authorised signatory</p></body></html>`;
}
