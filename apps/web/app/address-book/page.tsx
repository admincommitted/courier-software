'use client';

import { FormEvent, useState } from 'react';
import Shell from '@/components/Shell';
import { Button, Card, ErrorBox, Input, Label, NativeSelect, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { api, can, openFile, upload } from '@/lib/api';

const KYC = ['GSTIN', 'AADHAAR', 'PAN', 'PASSPORT', 'VOTER_ID', 'EORI', 'OTHER'];
const blank = { kind: 'CONSIGNEE', code: '', name: '', company: '', phone: '', email: '', line1: '', line2: '', city: '', state: '', pincode: '', country: 'IN', taxId: '', kycType: '', kycNumber: '' };
type F = typeof blank;

/** Saved shippers and consignees of a customer, with KYC; the booking form suggests from here. */
export default function AddressBook() {
  const customers = useApi<{ items: { id: string; code: string; name: string }[] }>('/customers?pageSize=200');
  const [customerId, setCustomerId] = useState('');
  const [kind, setKind] = useState('');
  const [q, setQ] = useState('');
  const list = useApi<any[]>(customerId ? `/customers/${customerId}/address-book?${new URLSearchParams({ ...(kind ? { kind } : {}), ...(q ? { q } : {}) })}` : null);
  const act = useAction();
  const [f, setF] = useState<F>(blank);
  const [editId, setEditId] = useState<string | null>(null);
  const set = (k: keyof F) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  async function save(e: FormEvent) {
    e.preventDefault();
    const body = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v === '' && !['name', 'phone', 'line1', 'city', 'code', 'country', 'kind'].includes(k) ? (k.startsWith('kyc') ? null : undefined) : v]));
    const r = await act.run(() => (editId ? api(`/address-book/${editId}`, { method: 'PATCH', body }) : api(`/customers/${customerId}/address-book`, { body })));
    if (r) {
      setF(blank);
      setEditId(null);
      await list.reload();
    }
  }
  async function kycFile(id: string, file?: File) {
    if (file && (await act.run(() => upload(`/address-book/${id}/kyc-file`, file)))) await list.reload();
  }
  const input = (k: keyof F, label: string, req = false, max = 120) => <Label>{label}<Input required={req} maxLength={max} value={f[k]} onChange={set(k)} /></Label>;

  return (
    <Shell title="Address book">
      <h1>Address book</h1>
      <Card className="row">
        <Label>Customer<NativeSelect value={customerId} onChange={(e) => setCustomerId(e.target.value)}><option value="">Pick a customer</option>{customers.data?.items.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}</NativeSelect></Label>
        <Label>Type<NativeSelect value={kind} onChange={(e) => setKind(e.target.value)}><option value="">Shippers and consignees</option><option value="SHIPPER">Shippers</option><option value="CONSIGNEE">Consignees</option></NativeSelect></Label>
        <Label>Search<Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="code, name, phone, city" /></Label>
      </Card>
      <ErrorBox error={act.error || list.error} />
      {customerId && can('awb:create') && (
        <form className="panel" onSubmit={save}>
          <h2>{editId ? `Edit ${f.code}` : 'New address'}</h2>
          <div className="grid4">
            <Label>Type<NativeSelect value={f.kind} onChange={set('kind')}><option value="SHIPPER">Shipper</option><option value="CONSIGNEE">Consignee</option></NativeSelect></Label>
            {input('code', 'Code', true, 20)}
            {input('name', 'Name', true)}
            {input('company', 'Company')}
            {input('phone', 'Phone', true, 30)}
            {input('email', 'Email')}
            {input('line1', 'Address line 1', true, 60)}
            {input('line2', 'Address line 2', false, 60)}
            {input('city', 'City', true, 80)}
            {input('state', 'State', false, 80)}
            {input('pincode', 'Pincode', false, 20)}
            {input('country', 'Country (2 letters)', true, 2)}
            {input('taxId', 'Tax ID', false, 40)}
            <Label>KYC type<NativeSelect value={f.kycType} onChange={set('kycType')}><option value="">None</option>{KYC.map((k) => <option key={k} value={k}>{k.replace('_', ' ')}</option>)}</NativeSelect></Label>
            {input('kycNumber', 'KYC number', false, 40)}
          </div>
          <div className="row" style={{ marginTop: 8 }}>
            <div className="spacer" />
            {editId && <Button type="button" onClick={() => { setEditId(null); setF(blank); }}>Cancel</Button>}
            <Button type="submit" variant="primary" disabled={act.busy}>{editId ? 'Save' : 'Add address'}</Button>
          </div>
        </form>
      )}
      {customerId && (
        <Card>
          <Table>
            <TableHeader><TableRow><TableHead>Type</TableHead><TableHead>Code</TableHead><TableHead>Name</TableHead><TableHead>Phone</TableHead><TableHead>City</TableHead><TableHead>Country</TableHead><TableHead>KYC</TableHead><TableHead className="r">Used</TableHead><TableHead /></TableRow></TableHeader>
            <TableBody>
              {(list.data ?? []).map((a) => (
                <TableRow key={a.id}>
                  <TableCell>{a.kind === 'SHIPPER' ? 'Shipper' : 'Consignee'}</TableCell><TableCell><b>{a.code}</b></TableCell><TableCell>{a.name}{a.company ? <span className="muted"> · {a.company}</span> : ''}</TableCell>
                  <TableCell>{a.phone}</TableCell><TableCell>{a.city}</TableCell><TableCell>{a.country}</TableCell>
                  <TableCell>{a.kycType ? `${a.kycType.replace('_', ' ')} ${a.kycNumber}` : '–'}{a.kycFile && <> · <Button variant="link" onClick={() => act.run(() => openFile(`/address-book/${a.id}/kyc-file`))}>file</Button></>}</TableCell>
                  <TableCell className="r">{a.useCount}</TableCell>
                  <TableCell>
                    {can('awb:update') && <Button variant="link" onClick={() => { setEditId(a.id); setF(Object.fromEntries(Object.keys(blank).map((k) => [k, a[k] ?? ''])) as F); window.scrollTo(0, 0); }}>Edit</Button>}
                    {can('awb:update') && <Label className="link" style={{ display: 'inline', marginLeft: 8, cursor: 'pointer' }}>KYC file<Input type="file" accept=".pdf,.jpg,.jpeg" hidden onChange={(e) => kycFile(a.id, e.target.files?.[0])} /></Label>}
                  </TableCell>
                </TableRow>
              ))}
              {!list.data?.length && !list.loading && <TableRow><TableCell colSpan={9} className="muted">No saved addresses. Tick "save to address book" on the booking form, or add one here.</TableCell></TableRow>}
            </TableBody>
          </Table>
        </Card>
      )}
    </Shell>
  );
}
