'use client';

import { FormEvent, useState } from 'react';
import HistoryButton from '@/components/History';
import Shell from '@/components/Shell';
import { Badge, Button, Card, ErrorBox, Input, Label, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, Textarea, useAction, useApi } from '@/components/ui';
import { api, can } from '@/lib/api';

type Series = { id: string; prefix: string; suffix: string; name: string | null; code: string | null; invoiceHead: string | null; nextNo: number; width: number; active: boolean };
type Company = Record<string, any> & { id: string; code: string; name: string; active: boolean; series: Series[] };

const FIELDS: [string, string, string?][] = [
  ['code', 'Code *'], ['name', 'Name *'], ['gstin', 'GST number'], ['pan', 'PAN'], ['cin', 'CIN'], ['sacCode', 'SAC code'],
  ['email', 'Email', 'email'], ['phone', 'Contact no.'], ['website', 'Website'], ['city', 'City'], ['state', 'State *'], ['stateCode', 'GST state code'],
  ['pincode', 'Pincode'], ['bankName', 'Bank name'], ['bankAccNo', 'Bank account no.'], ['bankIfsc', 'Bank IFSC'],
];
const blank: Record<string, any> = { active: true };

/** ITD Master > Company, with its invoice ranges (ITD Invoice Range master). */
export default function Companies() {
  const list = useApi<Company[]>('/companies');
  const act = useAction();
  const [f, setF] = useState<Record<string, any> | null>(null);
  const [q, setQ] = useState('');
  const edit = can('companies:update');

  async function save(e: FormEvent) {
    e.preventDefault();
    const { id, series, createdAt, updatedAt, customsSettings, tallySettings, einvoiceSettings, ...body } = f!;
    for (const k of Object.keys(body)) if (body[k] === '') body[k] = null;
    if (await act.run(() => api(id ? `/companies/${id}` : '/companies', { method: id ? 'PATCH' : 'POST', body }))) {
      setF(null);
      await list.reload();
    }
  }
  const rows = (list.data ?? []).filter((c) => !q || `${c.code} ${c.name} ${c.gstin ?? ''}`.toLowerCase().includes(q.toLowerCase()));

  return (
    <Shell title="Companies">
      <div className="row" style={{ marginBottom: 8 }}>
        <h1 style={{ margin: 0 }}>Billing companies</h1>
        <div className="spacer" />
        {can('companies:create') && <Button variant="primary" onClick={() => setF({ ...blank })}>New company</Button>}
      </div>
      <ErrorBox error={act.error || list.error} />
      {f && (
        <form className="panel" onSubmit={save}>
          <h2>{f.id ? `Edit ${f.code}` : 'New company'}</h2>
          <div className="grid4">
            {FIELDS.map(([k, label, type]) => (
              <Label key={k}>{label}<Input type={type ?? 'text'} required={label.endsWith('*')} value={f[k] ?? ''} onChange={(e) => setF({ ...f, [k]: k === 'code' || k === 'gstin' || k === 'pan' || k === 'bankIfsc' ? e.target.value.toUpperCase() : e.target.value })} /></Label>
            ))}
          </div>
          <Label style={{ marginTop: 8 }}>Address<Textarea rows={2} value={f.address ?? ''} onChange={(e) => setF({ ...f, address: e.target.value })} /></Label>
          <div className="row" style={{ marginTop: 8 }}>
            <Label className="check-inline"><Input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} />Active</Label>
            <div className="spacer" />
            <Button type="button" onClick={() => setF(null)}>Cancel</Button>
            <Button type="submit" variant="primary" disabled={act.busy}>Save</Button>
          </div>
        </form>
      )}
      <Card>
        <div className="row" style={{ marginBottom: 8 }}>
          <Input placeholder="Code, name or GST" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 220 }} />
          <span className="muted">{rows.length} companies</span>
        </div>
        <div className="table-scroll"><Table>
          <TableHeader><TableRow><TableHead>Code</TableHead><TableHead>Name</TableHead><TableHead>Email</TableHead><TableHead>Contact</TableHead><TableHead>Website</TableHead><TableHead>City</TableHead><TableHead>State</TableHead><TableHead>PAN</TableHead><TableHead>CIN</TableHead><TableHead>GST</TableHead><TableHead>SAC</TableHead><TableHead>Status</TableHead><TableHead /></TableRow></TableHeader>
          <TableBody>
            {rows.map((c) => (
              <TableRow key={c.id}>
                <TableCell><b>{c.code}</b></TableCell><TableCell>{c.name}</TableCell><TableCell>{c.email ?? ''}</TableCell><TableCell>{c.phone ?? ''}</TableCell><TableCell>{c.website ?? ''}</TableCell><TableCell>{c.city ?? ''}</TableCell><TableCell>{c.state}</TableCell>
                <TableCell>{c.pan ?? ''}</TableCell><TableCell>{c.cin ?? ''}</TableCell><TableCell>{c.gstin ?? ''}</TableCell><TableCell>{c.sacCode ?? ''}</TableCell>
                <TableCell>{c.active ? <Badge value="DELIVERED">Active</Badge> : <Badge value="">Inactive</Badge>}</TableCell>
                <TableCell className="nowrap">{edit && <Button variant="link" onClick={() => setF({ ...c })}>Edit</Button>}<HistoryButton entity="company" id={c.id} title={`Company ${c.code}`} /></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table></div>
      </Card>
      {rows.map((c) => <Ranges key={c.id} c={c} edit={edit} reload={list.reload} />)}
    </Shell>
  );
}

const blankSeries = { prefix: '', suffix: '', name: '', code: '', invoiceHead: '', nextNo: 1, width: 5, active: true };

function Ranges({ c, edit, reload }: { c: Company; edit: boolean; reload: () => Promise<void> }) {
  const act = useAction();
  const [s, setS] = useState<any>(null);
  async function save(e: FormEvent) {
    e.preventDefault();
    const { id, companyId, ...body } = s;
    body.nextNo = Number(body.nextNo);
    body.width = Number(body.width);
    for (const k of ['name', 'code', 'invoiceHead']) if (body[k] === '') body[k] = null;
    if (await act.run(() => api(id ? `/companies/${c.id}/invoice-series/${id}` : `/companies/${c.id}/invoice-series`, { method: id ? 'PATCH' : 'POST', body }))) {
      setS(null);
      await reload();
    }
  }
  const sample = (x: any) => `${x.prefix}${String(x.nextNo).padStart(Number(x.width) || 1, '0')}${x.suffix ?? ''}`;
  return (
    <Card>
      <div className="row">
        <h2 style={{ margin: 0 }}>Invoice ranges · {c.code}</h2>
        <div className="spacer" />
        {edit && <Button onClick={() => setS({ ...blankSeries })}>Add range</Button>}
      </div>
      <ErrorBox error={act.error} />
      {s && (
        <form className="grid4" onSubmit={save} style={{ marginTop: 8 }}>
          <Label>Name<Input value={s.name ?? ''} onChange={(e) => setS({ ...s, name: e.target.value })} /></Label>
          <Label>Code<Input value={s.code ?? ''} onChange={(e) => setS({ ...s, code: e.target.value.toUpperCase() })} /></Label>
          <Label>Prefix *<Input required value={s.prefix} onChange={(e) => setS({ ...s, prefix: e.target.value })} /></Label>
          <Label>Suffix<Input value={s.suffix ?? ''} onChange={(e) => setS({ ...s, suffix: e.target.value })} /></Label>
          <Label>Next number<Input type="number" min={1} value={s.nextNo} onChange={(e) => setS({ ...s, nextNo: e.target.value })} /></Label>
          <Label>Digits<Input type="number" min={1} max={10} value={s.width} onChange={(e) => setS({ ...s, width: e.target.value })} /></Label>
          <Label>Invoice head<Input value={s.invoiceHead ?? ''} onChange={(e) => setS({ ...s, invoiceHead: e.target.value })} /></Label>
          <Label>Next invoice no.<Input disabled value={sample(s)} /></Label>
          <div className="row" style={{ gridColumn: '1 / -1' }}>
            <Label className="check-inline"><Input type="checkbox" checked={s.active} onChange={(e) => setS({ ...s, active: e.target.checked })} />Active</Label>
            <div className="spacer" />
            <Button type="button" onClick={() => setS(null)}>Cancel</Button>
            <Button type="submit" variant="primary" disabled={act.busy}>Save</Button>
          </div>
        </form>
      )}
      <div className="table-scroll"><Table style={{ marginTop: 8 }}>
        <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Code</TableHead><TableHead>Prefix</TableHead><TableHead>Suffix</TableHead><TableHead>Next no.</TableHead><TableHead>Invoice head</TableHead><TableHead>Status</TableHead><TableHead /></TableRow></TableHeader>
        <TableBody>
          {c.series.map((x) => (
            <TableRow key={x.id}>
              <TableCell>{x.name ?? ''}</TableCell><TableCell>{x.code ?? ''}</TableCell><TableCell>{x.prefix}</TableCell><TableCell>{x.suffix}</TableCell><TableCell><b>{sample(x)}</b></TableCell><TableCell>{x.invoiceHead ?? ''}</TableCell>
              <TableCell>{x.active ? 'Active' : 'Inactive'}</TableCell>
              <TableCell className="nowrap">{edit && <Button variant="link" onClick={() => setS({ ...x })}>Edit</Button>}<HistoryButton entity="invoice_series" id={x.id} title={`Invoice range ${x.prefix}`} /></TableCell>
            </TableRow>
          ))}
          {!c.series.length && <TableRow><TableCell colSpan={8} className="muted">No invoice range yet.</TableCell></TableRow>}
        </TableBody>
      </Table></div>
    </Card>
  );
}
