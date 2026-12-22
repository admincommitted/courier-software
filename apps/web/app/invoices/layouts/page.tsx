'use client';

import { useState } from 'react';
import Shell from '@/components/Shell';
import { Button, Card, ErrorBox, Input, Label, NativeSelect, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, Textarea, useAction, useApi } from '@/components/ui';
import { api, can } from '@/lib/api';

type Opt = { key: string; label: string };
type Catalog = { columns: Opt[]; company: Opt[]; options: Opt[]; customer: Opt[] };
type Col = { key: string; width: number };
type Layout = {
  id?: string; code: string; name: string; description?: string; prefix?: string; suffix?: string; isSystemDefault: boolean; isNtd: boolean; isVat: boolean;
  companyNameColor?: string; paymentInfo?: string; active: boolean; columns: Col[]; charges: { code: string; width: number }[]; company: string[]; options: string[]; customer: string[];
};
const blank = (): Layout => ({
  code: '', name: 'Tax Invoice', isSystemDefault: false, isNtd: false, isVat: false, active: true, companyNameColor: '#1f2937',
  columns: ['sr_no', 'awb_no', 'booking_date', 'destination', 'service', 'pcs', 'ch_weight', 'freight', 'fsc', 'total_other_charge', 'taxable'].map((key) => ({ key, width: 80 })),
  charges: [], company: ['dis_company_name', 'dis_company_address', 'dis_company_gst', 'dis_bank_detail', 'dis_sac_code'], options: ['dis_taxa_amt', 'dis_igst_total', 'dis_cgst_total', 'dis_sgst_total', 'dis_gst_per'], customer: ['dis_customer_gst'],
});

/** ITD Custom Invoice: invoice print layouts (columns, charge columns, what to show). */
export default function InvoiceLayouts() {
  const cat = useApi<Catalog>('/custom-invoices/catalog');
  const list = useApi<Layout[]>('/custom-invoices');
  const charges = useApi<{ code: string; name: string }[]>('/charge-master');
  const act = useAction();
  const [f, setF] = useState<Layout | null>(null);
  const [q, setQ] = useState('');
  const canEdit = can('invoice:update');
  const labels = Object.fromEntries((cat.data?.columns ?? []).map((c) => [c.key, c.label]));

  async function save() {
    if (!f) return;
    const r = await act.run(() => api<Layout>(f.id ? `/custom-invoices/${f.id}` : '/custom-invoices', { method: f.id ? 'PUT' : 'POST', body: { ...f, id: undefined } }));
    if (r) { setF(r); list.reload(); }
  }
  const toggle = (sec: 'company' | 'options' | 'customer', k: string) => f && setF({ ...f, [sec]: f[sec].includes(k) ? f[sec].filter((x) => x !== k) : [...f[sec], k] });
  const move = (i: number, d: number) => {
    if (!f) return;
    const c = [...f.columns];
    const j = i + d;
    if (j < 0 || j >= c.length) return;
    [c[i], c[j]] = [c[j], c[i]];
    setF({ ...f, columns: c });
  };
  const flagGrid = (sec: 'company' | 'options' | 'customer', title: string) => (
    <fieldset className="sw">
      <legend>{title} ({f![sec].length}/{cat.data![sec].length})</legend>
      <div className="sw-grid">
        {cat.data![sec].filter((o) => !q || o.label.toLowerCase().includes(q.toLowerCase())).map((o) => (
          <Label key={o.key} className="sf-check"><Input type="checkbox" checked={f![sec].includes(o.key)} disabled={!canEdit} onChange={() => toggle(sec, o.key)} /> {o.label}</Label>
        ))}
      </div>
    </fieldset>
  );

  return (
    <Shell title="Custom invoice">
      <div className="row" style={{ marginBottom: 8 }}>
        <h1 style={{ margin: 0 }}>Custom invoice</h1>
        <div className="spacer" />
        {canEdit && <Button variant="primary" onClick={() => setF(blank())}>New layout</Button>}
      </div>
      <ErrorBox error={list.error || cat.error || act.error} />
      <Card>
        <Table>
          <TableHeader><TableRow><TableHead>Code</TableHead><TableHead>Invoice header</TableHead><TableHead>Columns</TableHead><TableHead>Default</TableHead><TableHead>Status</TableHead><TableHead></TableHead></TableRow></TableHeader>
          <TableBody>
            {(list.data ?? []).map((l) => (
              <TableRow key={l.id}>
                <TableCell><b>{l.code}</b></TableCell><TableCell>{l.name}</TableCell><TableCell>{l.columns.length} + {l.charges.length} charges</TableCell><TableCell>{l.isSystemDefault ? 'System default' : ''}</TableCell><TableCell>{l.active ? 'Active' : 'Inactive'}</TableCell>
                <TableCell><Button variant="link" onClick={() => setF(l)}>{canEdit ? 'Edit' : 'View'}</Button></TableCell>
              </TableRow>
            ))}
            {list.data?.length === 0 && <TableRow><TableCell colSpan={6} className="muted">No layouts yet. Invoices print in the built-in layout.</TableCell></TableRow>}
          </TableBody>
        </Table>
        <p className="muted" style={{ fontSize: 11.5 }}>A customer prints with the layout picked in Customer form &gt; Options &gt; Custom invoice, else the system default, else the built-in invoice.</p>
      </Card>
      {f && cat.data && (
        <Card className="sec tone-blue">
          <div className="row"><h2 style={{ margin: 0 }}>{f.id ? `Layout ${f.code}` : 'New layout'}</h2><div className="spacer" />
            <Button onClick={() => setF(null)}>Close</Button>{canEdit && <Button variant="primary" disabled={act.busy} onClick={save}>{act.busy ? 'Saving…' : 'Save'}</Button>}</div>
          <div className="addr-grid dense-grid" style={{ marginTop: 8 }}>
            <Label>Code *<Input value={f.code} maxLength={20} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} /></Label>
            <Label>Invoice header *<Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Label>
            <Label>Invoice no. prefix<Input value={f.prefix ?? ''} onChange={(e) => setF({ ...f, prefix: e.target.value || undefined })} /></Label>
            <Label>Invoice no. suffix<Input value={f.suffix ?? ''} onChange={(e) => setF({ ...f, suffix: e.target.value || undefined })} /></Label>
            <Label>Company name colour<Input type="color" value={f.companyNameColor ?? '#1f2937'} onChange={(e) => setF({ ...f, companyNameColor: e.target.value })} /></Label>
            <Label className="inline-check"><Input type="checkbox" checked={f.isSystemDefault} onChange={(e) => setF({ ...f, isSystemDefault: e.target.checked })} /> System default</Label>
            <Label className="inline-check"><Input type="checkbox" checked={f.isNtd} onChange={(e) => setF({ ...f, isNtd: e.target.checked })} /> NTD invoice</Label>
            <Label className="inline-check"><Input type="checkbox" checked={f.isVat} onChange={(e) => setF({ ...f, isVat: e.target.checked })} /> VAT invoice</Label>
            <Label className="inline-check"><Input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> Active</Label>
            <Label className="span2">Description<Textarea rows={2} value={f.description ?? ''} onChange={(e) => setF({ ...f, description: e.target.value || undefined })} /></Label>
            <Label className="span2">Payment info (printed at the bottom)<Textarea rows={2} value={f.paymentInfo ?? ''} onChange={(e) => setF({ ...f, paymentInfo: e.target.value || undefined })} /></Label>
          </div>
          <h3 style={{ margin: '10px 0 4px', fontSize: 13 }}>Invoice columns (order and width in px)</h3>
          <div className="ci-cols">
            <Table>
              <TableHeader><TableRow><TableHead>#</TableHead><TableHead>Column</TableHead><TableHead>Width</TableHead><TableHead></TableHead></TableRow></TableHeader>
              <TableBody>
                {f.columns.map((c, i) => (
                  <TableRow key={c.key}>
                    <TableCell>{i + 1}</TableCell><TableCell>{labels[c.key] ?? c.key}</TableCell>
                    <TableCell><Input type="number" min={10} max={600} value={c.width} style={{ width: 70 }} onChange={(e) => setF({ ...f, columns: f.columns.map((x, j) => (j === i ? { ...x, width: Number(e.target.value) } : x)) })} /></TableCell>
                    <TableCell><Button variant="link" onClick={() => move(i, -1)}>↑</Button> <Button variant="link" onClick={() => move(i, 1)}>↓</Button> <Button variant="link" onClick={() => setF({ ...f, columns: f.columns.filter((_, j) => j !== i) })}>Remove</Button></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <div>
              <Label>Add column<NativeSelect value="" onChange={(e) => e.target.value && setF({ ...f, columns: [...f.columns, { key: e.target.value, width: 80 }] })}>
                <option value="">Pick a column…</option>
                {cat.data.columns.filter((c) => !f.columns.some((x) => x.key === c.key)).map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
              </NativeSelect></Label>
              <Label>Add charge column<NativeSelect value="" onChange={(e) => e.target.value && setF({ ...f, charges: [...f.charges, { code: e.target.value, width: 80 }] })}>
                <option value="">Pick a charge…</option>
                {(charges.data ?? []).filter((c) => !f.charges.some((x) => x.code === c.code)).map((c) => <option key={c.code} value={c.code}>{c.code} · {c.name}</option>)}
              </NativeSelect></Label>
              {f.charges.map((c, i) => (
                <div key={c.code} className="row" style={{ gap: 6, marginTop: 4 }}>
                  <span style={{ minWidth: 80 }}>{c.code}</span>
                  <Input type="number" min={10} max={600} value={c.width} style={{ width: 70 }} onChange={(e) => setF({ ...f, charges: f.charges.map((x, j) => (j === i ? { ...x, width: Number(e.target.value) } : x)) })} />
                  <Button variant="link" onClick={() => setF({ ...f, charges: f.charges.filter((_, j) => j !== i) })}>Remove</Button>
                </div>
              ))}
            </div>
          </div>
          <div className="row" style={{ margin: '10px 0 4px' }}><Input placeholder="Find a setting" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 240 }} /></div>
          {flagGrid('company', 'Company details')}
          {flagGrid('options', 'Invoice options')}
          {flagGrid('customer', 'Customer details')}
        </Card>
      )}
    </Shell>
  );
}
