'use client';

import Link from 'next/link';
import { useState } from 'react';
import Shell from '@/components/Shell';
import { Badge, Button, Card, ErrorBox, Input, Label, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { api, can, fmt } from '@/lib/api';
import { istToday, qs } from '@/lib/reports';

const minus30 = () => new Date(Date.now() - 30 * 86_400_000 + 330 * 60_000).toISOString().slice(0, 10);
const kg = (v: unknown) => (v === null || v === undefined ? '' : Number(v).toLocaleString('en-IN', { maximumFractionDigits: 3 }));

/** ITD Manifest > Weight Bags: bags weighed again (airport / mobile app) vs the manifest weight. */
export default function WeightBags() {
  const [f, setF] = useState({ from: minus30(), to: istToday(), q: '' });
  const [applied, setApplied] = useState(f);
  const list = useApi<any[]>(`/weight-bags?${qs(applied)}`);
  const [openId, setOpenId] = useState('');
  const m = useApi<any>(openId ? `/weight-bags/${openId}` : null);
  const [w, setW] = useState<Record<string, string>>({});
  const act = useAction();
  const open = (id: string) => { setOpenId(id); setW({}); };
  const val = (b: any) => w[b.id] ?? (b.scaleWeight === null ? '' : String(Number(b.scaleWeight)));
  const save = async () => {
    const bags = m.data.bags.filter((b: any) => w[b.id] !== undefined).map((b: any) => ({ id: b.id, scaleWeight: w[b.id] === '' ? null : Number(w[b.id]) }));
    if (!bags.length) return;
    const r = await act.run(() => api(`/weight-bags/${openId}`, { method: 'PATCH', body: { bags } }));
    if (r) { m.setData(r); setW({}); void list.reload(); }
  };

  return (
    <Shell title="Weight bags">
      <h1>Weight bags</h1>
      <form className="panel row compact" onSubmit={(e) => { e.preventDefault(); setApplied(f); }}>
        <Label>From<Input type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></Label>
        <Label>To<Input type="date" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></Label>
        <Label>Manifest / run / master no.<Input value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} /></Label>
        <Button type="submit" variant="primary">Show</Button>
      </form>
      <ErrorBox error={list.error || m.error || act.error} />
      <div className="fr" style={{ gridTemplateColumns: openId ? '1fr 480px' : '1fr' }}>
        <Card style={{ minWidth: 0 }}>
          <div className="table-scroll">
            <Table className="dense">
              <TableHeader><TableRow><TableHead>Manifest no.</TableHead><TableHead>Run no.</TableHead><TableHead>Master no.</TableHead><TableHead>Hub</TableHead><TableHead>Vendor</TableHead><TableHead className="r">Bags</TableHead><TableHead className="r">Weighed</TableHead><TableHead className="r">AWB wt</TableHead><TableHead className="r">Manifest wt</TableHead><TableHead className="r">Mobile app wt</TableHead><TableHead className="r">Difference</TableHead><TableHead>Status</TableHead><TableHead>Created</TableHead></TableRow></TableHeader>
              <TableBody>
                {list.data?.map((x) => (
                  <TableRow key={x.id} className={openId === x.id ? 'sel' : ''} onClick={() => open(x.id)} style={{ cursor: 'pointer' }}>
                    <TableCell><b>{x.manifestNo}</b></TableCell><TableCell>{x.runNo ?? ''}</TableCell><TableCell>{x.mawbNo ?? ''}</TableCell><TableCell>{x.hub}</TableCell><TableCell>{x.vendor}</TableCell><TableCell className="r">{x.totalBags}</TableCell><TableCell className="r">{x.weighedBags}</TableCell>
                    <TableCell className="r">{kg(x.awbWeight)}</TableCell><TableCell className="r">{kg(x.manifestWeight)}</TableCell><TableCell className="r">{kg(x.scaleWeight)}</TableCell>
                    <TableCell className={`r ${x.difference > 0 ? 'neg' : ''}`}>{x.difference === null ? '' : `${x.difference > 0 ? '+' : ''}${kg(x.difference)}`}</TableCell>
                    <TableCell><Badge value={x.status} /></TableCell><TableCell>{fmt.date(x.createdAt)}</TableCell>
                  </TableRow>
                ))}
                {list.data && !list.data.length && <TableRow><TableCell colSpan={13} className="muted">No manifests in these dates.</TableCell></TableRow>}
              </TableBody>
            </Table>
          </div>
        </Card>
        {openId && m.data && (
          <Card>
            <div className="row"><h2 style={{ margin: 0 }}>{m.data.manifestNo}</h2><Link href={`/manifests/${m.data.id}`}>Open manifest</Link><div className="spacer" /><Button variant="link" onClick={() => setOpenId('')}>Close</Button></div>
            <Table className="dense" style={{ marginTop: 8 }}>
              <TableHeader><TableRow><TableHead>Bag</TableHead><TableHead>Dest.</TableHead><TableHead className="r">AWBs</TableHead><TableHead className="r">PCS</TableHead><TableHead className="r">AWB wt</TableHead><TableHead className="r">Bag wt</TableHead><TableHead className="r">Weighed (kg)</TableHead><TableHead className="r">Diff</TableHead></TableRow></TableHeader>
              <TableBody>
                {m.data.bags.map((b: any) => {
                  const v = val(b);
                  const diff = v === '' || b.weight === null ? null : Number(v) - Number(b.weight);
                  return (
                    <TableRow key={b.id}>
                      <TableCell>{b.bagNo}</TableCell><TableCell>{b.destination ?? ''}</TableCell><TableCell className="r">{b.awbs}</TableCell><TableCell className="r">{b.pieces}</TableCell><TableCell className="r">{kg(b.awbWeight)}</TableCell><TableCell className="r">{kg(b.weight)}</TableCell>
                      <TableCell className="r"><Input type="number" step="0.001" min={0} value={v} disabled={!can('manifest:update')} onChange={(e) => setW({ ...w, [b.id]: e.target.value })} style={{ width: 90, textAlign: 'right' }} /></TableCell>
                      <TableCell className={`r ${diff !== null && diff > 0 ? 'neg' : ''}`}>{diff === null ? '' : `${diff > 0 ? '+' : ''}${kg(Math.round(diff * 1000) / 1000)}`}</TableCell>
                    </TableRow>
                  );
                })}
                {!m.data.bags.length && <TableRow><TableCell colSpan={8} className="muted">No bags on this manifest.</TableCell></TableRow>}
              </TableBody>
            </Table>
            {can('manifest:update') && <Button variant="primary" style={{ marginTop: 10 }} disabled={act.busy || !Object.keys(w).length} onClick={save}>Save weights</Button>}
          </Card>
        )}
      </div>
    </Shell>
  );
}
