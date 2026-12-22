'use client';

import { Fragment, useMemo, useState } from 'react';
import HistoryButton from '@/components/History';
import Shell from '@/components/Shell';
import { Badge, Button, Card, ErrorBox, Input, Label, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { api, can } from '@/lib/api';

type Code = { code: string; from: string };
type Row = {
  serviceId: string; serviceCode: string; serviceName: string; active: boolean; autoBook: boolean;
  vendor: { id: string; code: string; name: string };
  adapter: { code: string; name: string; canTest: boolean; capabilities: { booking: boolean; tracking: boolean } | null };
  carrierServiceCode: string | null; credentialProfile: string | null;
  apiDoxCode: string | null; apiNonDoxCode: string | null; apiEnvelopeCode: string | null;
  vendorCodes: { dox: string | null; nonDox: string | null; envelope: string | null };
  effective: { DOX: Code; NDOX: Code; ENVELOPE: Code; profile: { profile: string; from: string } };
  credentials: { profile: string; ready: boolean; present: string[]; missing: string[] };
};
type Edit = { carrierServiceCode: string; credentialProfile: string; apiDoxCode: string; apiNonDoxCode: string; apiEnvelopeCode: string; autoBook: boolean };
type TestResult = { ok: boolean; message: string; durationMs?: number };

const CodeCell = ({ c }: { c: Code }) => (
  <TableCell title={`From: ${c.from}`}><b>{c.code}</b><div className="muted small">{c.from}</div></TableCell>
);

export default function ApiMapping() {
  const list = useApi<Row[]>('/carriers/mapping');
  const act = useAction();
  const [q, setQ] = useState('');
  const [onlyIssues, setOnlyIssues] = useState(false);
  const [edit, setEdit] = useState<{ id: string; v: Edit } | null>(null);
  const [tests, setTests] = useState<Record<string, TestResult | 'busy'>>({});
  const canEdit = can('services:update');

  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (list.data ?? []).filter((r) => {
      if (onlyIssues && (r.credentials.ready || r.adapter.code === 'manual')) return false;
      if (!t) return true;
      return [r.serviceCode, r.serviceName, r.vendor.code, r.vendor.name, r.adapter.code, r.credentials.profile].some((x) => x?.toLowerCase().includes(t));
    });
  }, [list.data, q, onlyIssues]);

  const api_ = (list.data ?? []).filter((r) => r.adapter.code !== 'manual');
  const ready = api_.filter((r) => r.credentials.ready).length;

  const startEdit = (r: Row) => setEdit({
    id: r.serviceId,
    v: { carrierServiceCode: r.carrierServiceCode ?? '', credentialProfile: r.credentialProfile ?? '', apiDoxCode: r.apiDoxCode ?? '', apiNonDoxCode: r.apiNonDoxCode ?? '', apiEnvelopeCode: r.apiEnvelopeCode ?? '', autoBook: r.autoBook },
  });

  const save = async () => {
    if (!edit) return;
    const saved = await act.run(() => api<Row>(`/carriers/mapping/${edit.id}`, { method: 'PUT', body: edit.v }));
    if (saved) {
      list.setData((list.data ?? []).map((r) => (r.serviceId === saved.serviceId ? saved : r)));
      setEdit(null);
    }
  };

  const test = async (id: string) => {
    setTests((t) => ({ ...t, [id]: 'busy' }));
    const r = await act.run(() => api<TestResult>(`/carriers/mapping/${id}/test`, { method: 'POST', body: {} }));
    setTests((t) => ({ ...t, [id]: r ?? { ok: false, message: 'Test failed' } }));
  };

  const set = (k: keyof Edit, val: string | boolean) => edit && setEdit({ ...edit, v: { ...edit.v, [k]: val } });

  return (
    <Shell title="API mapping">
      <div className="row">
        <h1 style={{ margin: 0 }}>Carrier API mapping</h1>
        <div className="spacer" />
        <span className="muted">{ready} of {api_.length} API services have credentials</span>
      </div>
      <p className="muted small">
        Each service sends the code shown for DOX, non-DOX and envelope (a document up to 0.5 kg). Credentials are read from the server&apos;s
        environment as <code>CARRIER_&lt;PROFILE&gt;_*</code>; this page shows only which variables are set, never their values.
      </p>
      <ErrorBox error={act.error || list.error} />
      <Card>
        <div className="row" style={{ marginBottom: 6 }}>
          <Input placeholder="Search service, vendor, adapter, profile" value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 280 }} />
          <Label className="check-inline"><Input type="checkbox" checked={onlyIssues} onChange={(e) => setOnlyIssues(e.target.checked)} /> Only missing credentials</Label>
        </div>
        <Table className="api-map">
          <TableHeader>
            <TableRow>
              <TableHead>Service</TableHead><TableHead>Vendor</TableHead><TableHead>Adapter</TableHead><TableHead>Credentials profile</TableHead><TableHead>Credentials</TableHead>
              <TableHead>DOX code</TableHead><TableHead>Non-DOX code</TableHead><TableHead>Envelope code</TableHead><TableHead>Auto-book</TableHead><TableHead></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => {
              const t = tests[r.serviceId];
              const manual = r.adapter.code === 'manual';
              return (
                <Fragment key={r.serviceId}>
                  <TableRow className={r.active ? '' : 'muted'}>
                    <TableCell className="nowrap"><b>{r.serviceCode}</b><div className="muted small">{r.serviceName}{r.active ? '' : ' · inactive'}</div></TableCell>
                    <TableCell>{r.vendor.code}<div className="muted small">{r.vendor.name}</div></TableCell>
                    <TableCell>{r.adapter.name}<div className="muted small">{r.adapter.code}</div></TableCell>
                    <TableCell>{manual ? '–' : <><code>CARRIER_{r.credentials.profile.toUpperCase()}_*</code><div className="muted small">{r.effective.profile.from}</div></>}</TableCell>
                    <TableCell>
                      {manual ? <Badge value="">No API</Badge>
                        : r.credentials.ready ? <Badge value="ACTIVE" title={r.credentials.present.join('\n')}>Set</Badge>
                          : <Badge value="FAILED" title={`Missing:\n${r.credentials.missing.join('\n')}`}>Missing {r.credentials.missing.length}</Badge>}
                      {!manual && !r.credentials.ready && <div className="muted small">{r.credentials.missing.map((m) => m.replace(`CARRIER_${r.credentials.profile.toUpperCase()}_`, '')).join(', ')}</div>}
                    </TableCell>
                    <CodeCell c={r.effective.DOX} /><CodeCell c={r.effective.NDOX} /><CodeCell c={r.effective.ENVELOPE} />
                    <TableCell>{r.autoBook ? 'Yes' : 'No'}</TableCell>
                    <TableCell className="api-map-act">
                      {canEdit && <Button variant="link" onClick={() => (edit?.id === r.serviceId ? setEdit(null) : startEdit(r))}>{edit?.id === r.serviceId ? 'Close' : 'Edit'}</Button>}
                      <> · <HistoryButton entity="service" id={r.serviceId} title={`Service ${r.serviceCode}`} /></>
                      {canEdit && !manual && <> · <Button variant="link" disabled={t === 'busy'} onClick={() => test(r.serviceId)}>{t === 'busy' ? 'Testing…' : 'Test connection'}</Button></>}
                      {t && t !== 'busy' && <div className={`small api-map-result ${t.ok ? 'ok-text' : 'bad-text'}`}>{t.ok ? '✓' : '✗'} {t.message}{t.durationMs !== undefined ? ` (${t.durationMs} ms)` : ''}</div>}
                    </TableCell>
                  </TableRow>
                  {edit?.id === r.serviceId && (
                    <TableRow className="api-map-edit">
                      <TableCell colSpan={10}>
                        <div className="grid6">
                          <Label>Carrier product code<Input value={edit.v.carrierServiceCode} onChange={(e) => set('carrierServiceCode', e.target.value)} placeholder={r.serviceCode} /></Label>
                          <Label>Service DOX code<Input value={edit.v.apiDoxCode} onChange={(e) => set('apiDoxCode', e.target.value)} placeholder={r.vendorCodes.dox ? `vendor: ${r.vendorCodes.dox}` : ''} /></Label>
                          <Label>Service non-DOX code<Input value={edit.v.apiNonDoxCode} onChange={(e) => set('apiNonDoxCode', e.target.value)} placeholder={r.vendorCodes.nonDox ? `vendor: ${r.vendorCodes.nonDox}` : ''} /></Label>
                          <Label>Service envelope code<Input value={edit.v.apiEnvelopeCode} onChange={(e) => set('apiEnvelopeCode', e.target.value)} placeholder={r.vendorCodes.envelope ? `vendor: ${r.vendorCodes.envelope}` : 'uses DOX code'} /></Label>
                          <Label>Credentials profile<Input value={edit.v.credentialProfile} onChange={(e) => set('credentialProfile', e.target.value.toUpperCase())} placeholder={r.effective.profile.from === 'Service' ? '' : r.effective.profile.profile.toUpperCase()} pattern="[A-Za-z0-9_]*" title="Letters, digits and _ only" /></Label>
                          <Label className="check-inline" style={{ alignSelf: 'end' }}><Input type="checkbox" checked={edit.v.autoBook} onChange={(e) => set('autoBook', e.target.checked)} /> Book with API on save</Label>
                        </div>
                        <div className="row" style={{ marginTop: 6 }}>
                          <Button variant="primary" disabled={act.busy} onClick={save}>Save</Button>
                          <Button onClick={() => setEdit(null)}>Cancel</Button>
                          <span className="muted small">Order used: service type code → carrier product code → vendor type code → service code. Leave a box empty to fall back.</span>
                        </div>
                      </TableCell>
                    </TableRow>
                  )}
                </Fragment>
              );
            })}
            {!rows.length && <TableRow><TableCell colSpan={10} className="muted">{list.loading ? 'Loading…' : 'No services'}</TableCell></TableRow>}
          </TableBody>
        </Table>
      </Card>
    </Shell>
  );
}
