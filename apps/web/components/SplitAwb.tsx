'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Badge, Button, Card, ErrorBox, Input, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { api, can } from '@/lib/api';

type Row = { pieces: string; weight: string; forwardingNo: string };

/** ITD "Split AWB": cut one AWB into parts, each bagged and manifested on its own. */
export default function SplitAwb({ s }: { s: any }) {
  const { data, setData } = useApi<any>(`/shipments/${s.id}/parts`);
  const act = useAction();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [fwd, setFwd] = useState<Record<number, string>>({});
  const mayEdit = can('awb:split');
  if (!data) return null;
  const parts: any[] = data.parts;
  if (!parts.length && !mayEdit) return null;
  const bagged = parts.some((p) => p.bagId);
  const closed = ['CANCELLED', 'DELIVERED', 'RTO'].includes(s.status) || !!s.bag;

  function start() {
    const pcs = Number(s.pieces);
    const n = 2;
    const wt = Number(s.actualWeight);
    setRows(
      Array.from({ length: n }, (_, i) => ({
        pieces: String(Math.floor(pcs / n) + (i < pcs % n ? 1 : 0) || 1),
        weight: String(Math.round((wt / n) * 1000) / 1000),
        forwardingNo: '',
      })),
    );
  }
  const set = (i: number, k: keyof Row, v: string) => setRows(rows!.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const sumPcs = rows?.reduce((t, r) => t + (Number(r.pieces) || 0), 0) ?? 0;
  const sumWt = rows?.reduce((t, r) => t + (Number(r.weight) || 0), 0) ?? 0;

  async function save() {
    const r = await act.run(() =>
      api(`/shipments/${s.id}/split`, { body: { parts: rows!.map((x) => ({ pieces: Number(x.pieces), weight: Number(x.weight), forwardingNo: x.forwardingNo || undefined })) } }),
    );
    if (r) { setData(r); setRows(null); }
  }

  return (
    <Card>
      <div className="row">
        <h2 style={{ margin: 0 }}>Split AWB</h2>
        <span className="muted">{parts.length ? `${parts.length} parts, each bagged on its own (scan the part no. at bagging)` : 'cut this AWB into parts that go in different bags / manifests'}</span>
        <div className="spacer" />
        {mayEdit && !rows && !closed && !bagged && <Button onClick={() => (parts.length ? setRows(parts.map((p) => ({ pieces: String(p.pieces), weight: String(Number(p.weight)), forwardingNo: p.forwardingNo ?? '' }))) : start())}>{parts.length ? 'Change split' : 'Split AWB'}</Button>}
        {mayEdit && !rows && parts.length > 0 && !bagged && (
          <Button variant="link" disabled={act.busy} onClick={() => act.run(async () => setData(await api(`/shipments/${s.id}/split`, { method: 'DELETE' })))}>Remove split</Button>
        )}
      </div>
      <ErrorBox error={act.error} />
      {rows && (
        <div style={{ marginTop: 8 }}>
          <Table>
            <TableHeader><TableRow><TableHead>Part</TableHead><TableHead className="r">Pcs</TableHead><TableHead className="r">Weight (kg)</TableHead><TableHead>Forwarding no.</TableHead><TableHead></TableHead></TableRow></TableHeader>
            <TableBody>
              {rows.map((r, i) => (
                <TableRow key={i}>
                  <TableCell>{s.awbNo}-{i + 1}</TableCell>
                  <TableCell className="r"><Input type="number" min={1} value={r.pieces} onChange={(e) => set(i, 'pieces', e.target.value)} style={{ width: 70 }} /></TableCell>
                  <TableCell className="r"><Input type="number" min={0.001} step="0.001" value={r.weight} onChange={(e) => set(i, 'weight', e.target.value)} style={{ width: 90 }} /></TableCell>
                  <TableCell><Input value={r.forwardingNo} onChange={(e) => set(i, 'forwardingNo', e.target.value)} style={{ width: 150 }} /></TableCell>
                  <TableCell>{rows.length > 2 && <Button variant="link" onClick={() => setRows(rows.filter((_, j) => j !== i))}>Remove</Button>}</TableCell>
                </TableRow>
              ))}
              <TableRow>
                <TableCell className="muted">Total</TableCell>
                <TableCell className="r" style={{ color: sumPcs === Number(s.pieces) ? undefined : 'var(--bad)' }}>{sumPcs} / {s.pieces}</TableCell>
                <TableCell className="r muted">{Math.round(sumWt * 1000) / 1000} / {Number(s.actualWeight)}</TableCell>
                <TableCell colSpan={2}></TableCell>
              </TableRow>
            </TableBody>
          </Table>
          <div className="row" style={{ marginTop: 8 }}>
            <Button onClick={() => setRows([...rows, { pieces: '1', weight: '', forwardingNo: '' }])}>Add part</Button>
            <div className="spacer" />
            <Button onClick={() => setRows(null)}>Cancel</Button>
            <Button variant="primary" disabled={act.busy || sumPcs !== Number(s.pieces) || rows.some((r) => !(Number(r.weight) > 0))} onClick={save}>Save split</Button>
          </div>
        </div>
      )}
      {!rows && parts.length > 0 && (
        <Table style={{ marginTop: 8 }}>
          <TableHeader><TableRow><TableHead>Part no.</TableHead><TableHead className="r">Pcs</TableHead><TableHead className="r">Weight</TableHead><TableHead>Forwarding no.</TableHead><TableHead>Bag</TableHead><TableHead>Manifest</TableHead><TableHead>Run no.</TableHead></TableRow></TableHeader>
          <TableBody>
            {parts.map((p) => (
              <TableRow key={p.id}>
                <TableCell><b>{p.pcNo}</b></TableCell>
                <TableCell className="r">{p.pieces}</TableCell>
                <TableCell className="r">{Number(p.weight)} kg</TableCell>
                <TableCell>
                  {mayEdit ? (
                    <span className="row" style={{ gap: 4 }}>
                      <Input value={fwd[p.partNo] ?? p.forwardingNo ?? ''} onChange={(e) => setFwd({ ...fwd, [p.partNo]: e.target.value })} style={{ width: 140 }} />
                      {fwd[p.partNo] !== undefined && fwd[p.partNo] !== (p.forwardingNo ?? '') && (
                        <Button variant="link" disabled={act.busy} onClick={() => act.run(async () => { setData(await api(`/shipments/${s.id}/parts/${p.partNo}`, { method: 'PATCH', body: { forwardingNo: fwd[p.partNo] || null } })); setFwd({}); })}>Save</Button>
                      )}
                    </span>
                  ) : (p.forwardingNo ?? '–')}
                </TableCell>
                <TableCell>{p.bag ? <Link href={`/bags/${p.bag.bagNo}`}>{p.bag.bagNo}</Link> : <span className="muted">not bagged</span>}</TableCell>
                <TableCell>{p.bag?.manifest ? <>{p.bag.manifest.manifestNo} <Badge value={p.bag.manifest.status} /></> : '–'}</TableCell>
                <TableCell>{p.bag?.manifest?.runNo ?? '–'}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Card>
  );
}
