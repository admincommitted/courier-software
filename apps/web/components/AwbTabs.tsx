'use client';

import { useRouter } from 'next/navigation';
import { FormEvent, useState } from 'react';
import { Button, Card, ErrorBox, Input, Label, NativeSelect, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { api, can, fmt, openFile, upload } from '@/lib/api';

const KINDS: [string, string][] = [['INVOICE', 'Invoice'], ['PACKING_LIST', 'Packing list'], ['KYC', 'KYC copy'], ['PHOTO', 'Photo'], ['OTHER', 'Other']];
const kindLabel = (k: string) => KINDS.find(([v]) => v === k)?.[1] ?? k;
const size = (b: number) => (b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

function Attachments({ s }: { s: any }) {
  const { data, setData } = useApi<{ rows: any[] }>(`/shipments/${s.id}/attachments`);
  const act = useAction();
  const [kind, setKind] = useState('INVOICE');
  const [shared, setShared] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [formKey, setFormKey] = useState(0);
  const edit = can('awb:update') && s.status !== 'CANCELLED';

  async function add(e: FormEvent) {
    e.preventDefault();
    if (!file) return;
    const r = await act.run(() => upload(`/shipments/${s.id}/attachments`, file, { kind, visibleToCustomer: String(shared) }));
    if (r) {
      setData(r);
      setFile(null);
      setFormKey((k) => k + 1);
    }
  }

  return (
    <>
      <ErrorBox error={act.error} />
      {edit && (
        <form key={formKey} className="row tab-form" onSubmit={add}>
          <Label>Type<NativeSelect value={kind} onChange={(e) => setKind(e.target.value)}>{KINDS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</NativeSelect></Label>
          <Label style={{ flex: 1 }}>File (PDF, JPG, PNG, up to 5 MB)<Input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></Label>
          <Label className="check"><Input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} /> Show to customer</Label>
          <Button type="submit" disabled={act.busy || !file}>Upload</Button>
        </form>
      )}
      {data && data.rows.length === 0 && <p className="muted">No documents on this AWB yet.</p>}
      {data && data.rows.length > 0 && (
        <Table>
          <TableHeader><TableRow><TableHead>Type</TableHead><TableHead>File</TableHead><TableHead className="r">Size</TableHead><TableHead>Customer</TableHead><TableHead>Uploaded</TableHead><TableHead /></TableRow></TableHeader>
          <TableBody>
            {data.rows.map((a) => (
              <TableRow key={a.id}>
                <TableCell>{kindLabel(a.kind)}</TableCell>
                <TableCell><a href="#" onClick={(e) => { e.preventDefault(); void act.run(() => openFile(`/shipments/${s.id}/attachments/${a.id}`)); }}>{a.name}</a></TableCell>
                <TableCell className="r">{size(a.size)}</TableCell>
                <TableCell>{a.visibleToCustomer ? 'Shown' : <span className="muted">Staff only</span>}</TableCell>
                <TableCell className="muted">{fmt.dateTime(a.createdAt)} · {a.uploadedBy ?? '–'}</TableCell>
                <TableCell className="r">{edit && <Button variant="link-danger" disabled={act.busy} onClick={() => { if (window.confirm(`Remove ${a.name}?`)) void act.run(async () => setData(await api(`/shipments/${s.id}/attachments/${a.id}`, { method: 'DELETE' }))); }}>Remove</Button>}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </>
  );
}

function Comments({ s }: { s: any }) {
  const { data, setData } = useApi<{ rows: any[] }>(`/shipments/${s.id}/comments`);
  const act = useAction();
  const [text, setText] = useState('');
  const [shared, setShared] = useState(false);

  async function add(e: FormEvent) {
    e.preventDefault();
    const r = await act.run(() => api(`/shipments/${s.id}/comments`, { body: { text, internal: !shared } }));
    if (r) {
      setData(r as any);
      setText('');
      setShared(false);
    }
  }

  return (
    <>
      <ErrorBox error={act.error} />
      <form className="row tab-form" onSubmit={add}>
        <Label style={{ flex: 1 }}>Comment<Input value={text} onChange={(e) => setText(e.target.value)} required minLength={2} maxLength={1000} placeholder="e.g. Consignee asked for delivery after 2 PM" /></Label>
        <Label className="check"><Input type="checkbox" checked={shared} onChange={(e) => setShared(e.target.checked)} /> Show to customer</Label>
        <Button type="submit" disabled={act.busy}>Add</Button>
      </form>
      {data && data.rows.length === 0 && <p className="muted">No comments yet.</p>}
      <ul className="comments">
        {data?.rows.map((c) => (
          <li key={c.id} className={c.internal ? '' : 'shared'}>
            <div>{c.text}</div>
            <span className="muted">{c.by ?? 'Customer'} · {fmt.dateTime(c.createdAt)} · {c.internal ? 'internal' : 'shown to customer'}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

function Pod({ s, onSaved }: { s: any; onSaved: (x: any) => void }) {
  const act = useAction();
  const delivered = s.status === 'DELIVERED';
  const [file, setFile] = useState<File | null>(null);
  const [receiver, setReceiver] = useState('');
  const [at, setAt] = useState('');
  const [formKey, setFormKey] = useState(0);
  const allowed = can('drs:pod_upload') && s.status !== 'CANCELLED';

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!file) return;
    const r = await act.run(() => upload(`/shipments/${s.id}/pod`, file, {
      receiverName: receiver || undefined,
      deliveredAt: at ? new Date(at).toISOString() : undefined,
      markDelivered: delivered ? undefined : 'true',
    }));
    if (r) {
      onSaved(r);
      setFile(null);
      setFormKey((k) => k + 1);
    }
  }

  return (
    <>
      <ErrorBox error={act.error} />
      <div className="kv" style={{ marginBottom: 10 }}>
        <div>Status</div><div>{delivered ? <>Delivered {fmt.dateTime(s.deliveredAt)}{s.receiverName ? ` · received by ${s.receiverName}` : ''}</> : s.status.replace(/_/g, ' ').toLowerCase()}</div>
        <div>POD</div><div>{s.podPath ? <a href="#" onClick={(e) => { e.preventDefault(); void act.run(() => openFile(`/shipments/${s.id}/pod`)); }}>View POD</a> : <span className="muted">Not uploaded</span>}</div>
      </div>
      {allowed && (
        <form key={formKey} className="row tab-form" onSubmit={save}>
          <Label style={{ flex: 1 }}>{s.podPath ? 'Replace POD' : 'POD file'} (PDF, JPG, PNG)<Input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></Label>
          {!delivered && <Label>Received by<Input value={receiver} onChange={(e) => setReceiver(e.target.value)} style={{ width: 150 }} /></Label>}
          {!delivered && <Label>Delivered at<Input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} /></Label>}
          <Button type="submit" variant={delivered ? undefined : 'primary'} disabled={act.busy || !file}>{delivered ? 'Upload' : 'Mark delivered + upload'}</Button>
        </form>
      )}
    </>
  );
}

function Clone({ s }: { s: any }) {
  const router = useRouter();
  const act = useAction();
  const [reason, setReason] = useState('');
  const [copyBoxes, setCopyBoxes] = useState(true);
  const [askLimit, setAskLimit] = useState<string | null>(null);

  async function go(confirmOverLimit?: boolean) {
    setAskLimit(null);
    try {
      const r: any = await api(`/shipments/${s.id}/clone`, { body: { reason, copyBoxes, confirmOverLimit } });
      router.push(`/shipments/${r.id}`);
    } catch (e: any) {
      if (e?.status === 409 && (e?.details as any)?.code === 'CONFIRM_OVER_LIMIT') setAskLimit(e.message);
      else await act.run(() => Promise.reject(e));
    }
  }

  return (
    <>
      <ErrorBox error={act.error} />
      <p className="muted" style={{ marginTop: 0 }}>
        Makes a new AWB for the same customer with the same service, shipper, consignee, items and export details. Forwarding / MAWB / e-way bill / invoice numbers are not copied and the price is worked out again.
      </p>
      <form className="row tab-form" onSubmit={(e) => { e.preventDefault(); void go(); }}>
        <Label style={{ flex: 1 }}>Reason for cloning<Input value={reason} onChange={(e) => setReason(e.target.value)} required minLength={3} maxLength={200} placeholder="e.g. Second carton for the same consignee" /></Label>
        <Label className="check"><Input type="checkbox" checked={copyBoxes} onChange={(e) => setCopyBoxes(e.target.checked)} /> Copy boxes and weight</Label>
        <Button variant="primary" type="submit" disabled={act.busy || reason.trim().length < 3}>Clone AWB</Button>
      </form>
      {askLimit && (
        <div className="hold-banner">
          {askLimit} <Button variant="primary" onClick={() => void go(true)}>Book anyway</Button> <Button onClick={() => setAskLimit(null)}>Cancel</Button>
        </div>
      )}
      {s.clonedFromId && <p className="muted">This AWB is itself a clone{s.cloneReason ? `: ${s.cloneReason}` : ''}.</p>}
    </>
  );
}

type Tab = 'docs' | 'comments' | 'pod' | 'clone';

/** ITD edit-page tabs: documents, comments, POD and clone. */
export default function AwbTabs({ s, onSaved }: { s: any; onSaved: (x: any) => void }) {
  const [tab, setTab] = useState<Tab>('docs');
  const tabs: [Tab, string, boolean][] = [
    ['docs', 'Documents', true],
    ['comments', 'Comments', true],
    ['pod', 'POD', true],
    ['clone', 'Clone', can('awb:create')],
  ];
  return (
    <Card>
      <div className="tabs-inline">
        {tabs.filter(([, , show]) => show).map(([k, l]) => (
          <Button key={k} type="button" className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</Button>
        ))}
      </div>
      {tab === 'docs' && <Attachments s={s} />}
      {tab === 'comments' && <Comments s={s} />}
      {tab === 'pod' && <Pod s={s} onSaved={onSaved} />}
      {tab === 'clone' && <Clone s={s} />}
    </Card>
  );
}
