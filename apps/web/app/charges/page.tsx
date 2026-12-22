'use client';

import { FormEvent, useState } from 'react';
import Shell from '@/components/Shell';
import { Button, Card, ErrorBox, Input, Label, NativeSelect, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { api, can, fmt } from '@/lib/api';

const FLAGS = [
  ['applyFsc', 'FSC applies - sales'], ['applyFscPurchase', 'FSC applies - purchase'], ['taxable', 'GST applies'], ['isManual', 'Is manual'], ['isDefault', 'Is default'],
  ['customerOptional', 'Is customer optional'], ['vendorOptional', 'Is vendor optional'], ['specialService', 'Is special service'], ['editableName', 'Edit name on AWB'],
  ['hideInInvoice', 'Hide in invoice'], ['showOnAwb', 'Display in AWB applied charges'], ['showInDutyInvoice', 'Show in duty invoice'], ['drsAttemptCharge', 'Apply DRS attempt charge'],
] as const;
type FlagKey = (typeof FLAGS)[number][0];
type Charge = { id: string; code: string; name: string; basis: string; defaultAmount: string; sac: string | null; active: boolean; sortOrder: number } & Record<FlagKey, boolean>;
const BASIS: Record<string, string> = { FIXED: 'Fixed ₹ per AWB', PER_KG: '₹ per kg', PERCENT: '% of freight' };
const blank: { code: string; name: string; basis: string; defaultAmount: string; sac: string } & Record<FlagKey, boolean> = {
  code: '', name: '', basis: 'FIXED', defaultAmount: '0', sac: '',
  applyFsc: false, applyFscPurchase: false, taxable: true, isManual: false, isDefault: false, customerOptional: false, vendorOptional: false,
  specialService: false, editableName: false, hideInInvoice: false, showOnAwb: true, showInDutyInvoice: false, drsAttemptCharge: false,
};

/** Charge master: the extra charges staff can add on an AWB's Sales Billing tab. */
export default function Charges() {
  const list = useApi<Charge[]>('/charge-master');
  const act = useAction();
  const [f, setF] = useState(blank);
  const [editId, setEditId] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const canAdd = can('contracts:create');
  const canEdit = can('contracts:update');

  async function save(e: FormEvent) {
    e.preventDefault();
    const body = { ...f, defaultAmount: Number(f.defaultAmount || 0), sac: f.sac || null };
    const r = await act.run(() => (editId ? api(`/charge-master/${editId}`, { method: 'PATCH', body }) : api('/charge-master', { body })));
    if (r) {
      setF(blank);
      setEditId(null);
      await list.reload();
    }
  }
  async function toggle(c: Charge) {
    if (await act.run(() => api(`/charge-master/${c.id}`, { method: 'PATCH', body: { active: !c.active } }))) await list.reload();
  }
  async function defaults() {
    const r = await act.run(() => api<{ added: number }>('/charge-master/load-defaults', { method: 'POST' }));
    if (r) await list.reload();
  }
  const rows = (list.data ?? []).filter((c) => !q || `${c.code} ${c.name}`.toLowerCase().includes(q.toLowerCase()));

  return (
    <Shell title="Charge master">
      <div className="row" style={{ marginBottom: 12 }}>
        <h1 style={{ margin: 0 }}>Charge master</h1>
        <div className="spacer" />
        {canAdd && <Button onClick={defaults}>Add common charges</Button>}
      </div>
      <ErrorBox error={act.error || list.error} />
      {(canAdd || (canEdit && editId)) && (
        <form className="panel" onSubmit={save}>
          <h2>{editId ? `Edit ${f.code}` : 'New charge'}</h2>
          <div className="grid4">
            <Label>Code<Input required maxLength={20} value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} /></Label>
            <Label>Name<Input required maxLength={100} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Label>
            <Label>Basis<NativeSelect value={f.basis} onChange={(e) => setF({ ...f, basis: e.target.value })}>{Object.entries(BASIS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</NativeSelect></Label>
            <Label>Default amount<Input type="number" min={0} step="0.01" value={f.defaultAmount} onChange={(e) => setF({ ...f, defaultAmount: e.target.value })} /></Label>
            <Label>SAC<Input maxLength={10} value={f.sac} onChange={(e) => setF({ ...f, sac: e.target.value })} /></Label>
          </div>
          <div className="checks" style={{ marginTop: 8, display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '4px 12px' }}>
            {FLAGS.map(([k, l]) => (
              <Label key={k} className="check"><Input type="checkbox" checked={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.checked })} />{l}</Label>
            ))}
          </div>
          <div className="row" style={{ marginTop: 8 }}>
            <div className="spacer" />
            {editId && <Button type="button" onClick={() => { setEditId(null); setF(blank); }}>Cancel</Button>}
            <Button type="submit" variant="primary" disabled={act.busy}>{editId ? 'Save' : 'Add charge'}</Button>
          </div>
        </form>
      )}
      <Card>
        <div className="row" style={{ marginBottom: 8 }}>
          <Input placeholder="Search code or name" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 240 }} />
          <span className="muted">{rows.length} charges</span>
        </div>
        <Table>
          <TableHeader><TableRow><TableHead>Code</TableHead><TableHead>Name</TableHead><TableHead>Basis</TableHead><TableHead className="r">Default</TableHead><TableHead>SAC</TableHead><TableHead>FSC sale / buy</TableHead><TableHead>GST</TableHead><TableHead>Manual</TableHead><TableHead>Default</TableHead><TableHead>In invoice</TableHead><TableHead>Status</TableHead><TableHead /></TableRow></TableHeader>
          <TableBody>
            {rows.map((c) => (
              <TableRow key={c.id} className={c.active ? '' : 'muted'}>
                <TableCell><b>{c.code}</b></TableCell><TableCell>{c.name}</TableCell><TableCell>{BASIS[c.basis] ?? c.basis}</TableCell><TableCell className="r">{fmt.money(c.defaultAmount)}</TableCell>
                <TableCell>{c.sac ?? '–'}</TableCell><TableCell>{c.applyFsc ? 'Yes' : '–'} / {c.applyFscPurchase ? 'Yes' : '–'}</TableCell><TableCell>{c.taxable ? 'Yes' : 'Outside GST'}</TableCell>
                <TableCell>{c.isManual ? 'Yes' : '–'}</TableCell><TableCell>{c.isDefault ? 'Yes' : '–'}</TableCell><TableCell>{c.hideInInvoice ? 'Hidden' : 'Shown'}</TableCell><TableCell>{c.active ? 'Active' : 'Off'}</TableCell>
                <TableCell>
                  {canEdit && <Button variant="link" onClick={() => { setEditId(c.id); setF({ ...blank, ...Object.fromEntries(FLAGS.map(([k]) => [k, c[k]])), code: c.code, name: c.name, basis: c.basis, defaultAmount: String(c.defaultAmount), sac: c.sac ?? '' }); window.scrollTo(0, 0); }}>Edit</Button>}
                  {canEdit && <> · <Button variant="link" onClick={() => toggle(c)}>{c.active ? 'Switch off' : 'Switch on'}</Button></>}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </Shell>
  );
}
