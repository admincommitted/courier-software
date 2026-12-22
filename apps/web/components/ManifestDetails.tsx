'use client';

import { FormEvent, useState } from 'react';
import { Button, Card, ErrorBox, Input, Label, NativeSelect, Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { api, can, fmt } from '@/lib/api';

const local = (d?: string | null) => (d ? new Date(new Date(d).getTime() + 330 * 60_000).toISOString().slice(0, 16) : '');
const FIELDS: [string, string, 'text' | 'datetime' | 'date' | 'number' | 'hub' | 'vendor' | 'dispatch' | 'company' | 'mtype'][] = [
  ['manifestDate', 'Manifest date', 'date'],
  ['flightNo', 'Flight no.', 'text'],
  ['airline', 'Airline', 'text'],
  ['mawbNo', 'MAWB / master no.', 'text'],
  ['runNo', 'Run no.', 'text'],
  ['masterEdiBagNo', 'Master EDI bag no.', 'text'],
  ['vehicleNo', 'Vehicle no.', 'text'],
  ['lineHaulVendorId', 'Line haul vendor', 'vendor'],
  ['destHubId', 'Destination hub', 'hub'],
  ['destination', 'Destination', 'text'],
  ['forwarder', 'Forwarder', 'text'],
  ['iataAgent', 'IATA agent', 'text'],
  ['cdNo', 'Vendor CD no.', 'text'],
  ['departureAt', 'Departure', 'datetime'],
  ['arrivalAt', 'Arrival', 'datetime'],
  ['vendorWeight', 'Vendor weight (kg)', 'number'],
  ['noOfBoxes', 'No. of boxes', 'number'],
  ['dispatchedBy', 'Load sent by', 'dispatch'],
  ['transporterCnote', 'AWB / RR / CNote no.', 'text'],
  ['manifestType', 'Manifest type', 'mtype'],
  ['companyId', 'Company', 'company'],
  ['licenseNo', 'License', 'text'],
  ['awbServiceType', 'AWB service type', 'text'],
  ['apiManifestId', 'API manifest ID', 'text'],
  ['unitValue', 'Unit value', 'number'],
  ['cflTotalWeight', 'CFL total weight', 'number'],
  ['cflTotalBags', 'CFL total bags', 'number'],
  ['cftEntryDate', 'CFT entry date', 'date'],
  ['volumeCapacity', 'Volume capacity', 'number'],
  ['weightCapacity', 'Actual wt capacity', 'number'],
  ['remarks', 'Remarks', 'text'],
  ['comment', 'Comment', 'text'],
];

const init = (m: any) =>
  Object.fromEntries(FIELDS.map(([k, , kind]) => [k, kind === 'datetime' ? local(m[k]) : kind === 'date' ? (m[k] ? local(m[k]).slice(0, 10) : '') : m[k] != null ? String(m[k]) : '']));

/** ITD "New Manifest" header fields, editable in any status (arrival, CD no. and vendor weight come later). */
export default function ManifestDetails({ m, onSaved }: { m: any; onSaved: (m: any) => void }) {
  const hubs = useApi<any[]>('/hubs');
  const vendors = useApi<any[]>('/vendors');
  const companies = useApi<any[]>(can('companies:view') ? '/companies' : null);
  const [f, setF] = useState<Record<string, string>>(() => init(m));
  const act = useAction();
  const edit = can('manifest:update');

  async function save(e: FormEvent) {
    e.preventDefault();
    const body: Record<string, unknown> = {};
    for (const [k, , kind] of FIELDS) {
      const v = f[k];
      if (kind === 'datetime') body[k] = v ? new Date(v + ':00+05:30').toISOString() : null;
      else if (kind === 'number') body[k] = v === '' ? (k === 'vendorWeight' ? null : undefined) : Number(v);
      else body[k] = v === '' ? undefined : v;
    }
    const r = await act.run(() => api(`/manifests/${m.id}`, { method: 'PATCH', body }));
    if (r) {
      onSaved(r);
      setF(init(r));
    }
  }

  return (
    <form onSubmit={save}>
      <div className="grid6">
        {FIELDS.map(([k, label, kind]) => (
          <Label key={k}>{label}
            {kind === 'hub' || kind === 'vendor' ? (
              <NativeSelect value={f[k]} disabled={!edit} onChange={(e) => setF({ ...f, [k]: e.target.value })}>
                <option value="">–</option>
                {(kind === 'hub' ? hubs.data : vendors.data)?.map((x) => <option key={x.id} value={x.id}>{x.code}</option>)}
              </NativeSelect>
            ) : kind === 'company' || kind === 'mtype' ? (
              <NativeSelect value={f[k]} disabled={!edit} onChange={(e) => setF({ ...f, [k]: e.target.value })}>
                <option value="">–</option>
                {kind === 'company' ? companies.data?.map((x) => <option key={x.id} value={x.id}>{x.name}</option>) : ['EXPORT', 'IMPORT', 'DOMESTIC', 'TRANSFER'].map((x) => <option key={x}>{x}</option>)}
              </NativeSelect>
            ) : kind === 'dispatch' ? (
              <NativeSelect value={f[k]} disabled={!edit} onChange={(e) => setF({ ...f, [k]: e.target.value })}>
                <option value="">–</option>
                {['FLIGHT', 'TRAIN', 'BUS', 'VEHICLE'].map((x) => <option key={x}>{x}</option>)}
              </NativeSelect>
            ) : (
              <Input type={kind === 'datetime' ? 'datetime-local' : kind === 'date' ? 'date' : kind === 'number' ? 'number' : 'text'} step={kind === 'number' ? 'any' : undefined} min={kind === 'number' ? 0 : undefined} value={f[k]} disabled={!edit} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
            )}
          </Label>
        ))}
        {edit && <Label className="btn-cell"><Button variant="primary" type="submit" disabled={act.busy}>Save details</Button></Label>}
      </div>
      <ErrorBox error={act.error} />
    </form>
  );
}

/** Vendor charges on the manifest (ITD "Add Charge"), names from the Manifest charge master. */
export function ManifestCharges({ m, onSaved }: { m: any; onSaved: (m: any) => void }) {
  const master = useApi<{ items: any[] }>('/masters/manifest-charge?pageSize=200');
  const [row, setRow] = useState({ name: '', amount: '', gstPercent: '18', remarks: '' });
  const act = useAction();
  const edit = can('manifest:update');
  const call = (path: string, method: string, body?: unknown) => act.run(async () => onSaved(await api(`/manifests/${m.id}/charges${path}`, { method, body })));
  const total = m.charges.reduce((t: number, c: any) => t + Number(c.amount), 0);
  const gst = m.charges.reduce((t: number, c: any) => t + (Number(c.amount) * Number(c.gstPercent)) / 100, 0);

  async function add(e: FormEvent) {
    e.preventDefault();
    if (await call('', 'POST', { name: row.name, amount: Number(row.amount), gstPercent: Number(row.gstPercent || 0), remarks: row.remarks || undefined })) setRow({ ...row, name: '', amount: '', remarks: '' });
  }

  return (
    <Card>
      <h2>Manifest charges</h2>
      <ErrorBox error={act.error} />
      <Table className="dense mf-charges">
        <TableHeader><TableRow><TableHead>Charge</TableHead><TableHead className="r">Amount</TableHead><TableHead className="r">GST %</TableHead><TableHead className="r">GST</TableHead><TableHead className="r">Total</TableHead><TableHead>Remarks</TableHead>{edit && <TableHead></TableHead>}</TableRow></TableHeader>
        <TableBody>
          {m.charges.map((c: any) => (
            <TableRow key={c.id}>
              <TableCell>{c.name}</TableCell>
              <TableCell className="r">{edit ? <Input type="number" step="0.01" defaultValue={Number(c.amount)} style={{ width: 100 }} onBlur={(e) => Number(e.target.value) !== Number(c.amount) && void call(`/${c.id}`, 'PATCH', { amount: Number(e.target.value) })} /> : fmt.money(c.amount)}</TableCell>
              <TableCell className="r">{Number(c.gstPercent)}</TableCell>
              <TableCell className="r">{fmt.money((Number(c.amount) * Number(c.gstPercent)) / 100)}</TableCell>
              <TableCell className="r">{fmt.money(Number(c.amount) * (1 + Number(c.gstPercent) / 100))}</TableCell>
              <TableCell>{c.remarks}</TableCell>
              {edit && <TableCell><Button variant="link" disabled={act.busy} onClick={() => call(`/${c.id}`, 'DELETE')}>Remove</Button></TableCell>}
            </TableRow>
          ))}
        </TableBody>
        <TableFooter><TableRow><TableCell>Total</TableCell><TableCell className="r">{fmt.money(total)}</TableCell><TableCell /><TableCell className="r">{fmt.money(gst)}</TableCell><TableCell className="r">{fmt.money(total + gst)}</TableCell><TableCell />{edit && <TableCell />}</TableRow></TableFooter>
      </Table>
      {edit && (
        <form className="row" style={{ marginTop: 8 }} onSubmit={add}>
          <Label>Charge<Input list="mf-charge-master" value={row.name} onChange={(e) => setRow({ ...row, name: e.target.value })} required /></Label>
          <datalist id="mf-charge-master">{master.data?.items.filter((x) => x.active).map((x) => <option key={x.id} value={x.name} />)}</datalist>
          <Label>Amount<Input type="number" step="0.01" value={row.amount} onChange={(e) => setRow({ ...row, amount: e.target.value })} required style={{ width: 110 }} /></Label>
          <Label>GST %<Input type="number" min="0" max="28" value={row.gstPercent} onChange={(e) => setRow({ ...row, gstPercent: e.target.value })} style={{ width: 70 }} /></Label>
          <Label>Remarks<Input value={row.remarks} onChange={(e) => setRow({ ...row, remarks: e.target.value })} /></Label>
          <Button variant="primary" type="submit" disabled={act.busy}>Add charge</Button>
        </form>
      )}
    </Card>
  );
}
