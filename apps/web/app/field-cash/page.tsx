'use client';

import { Fragment, type ReactNode, useState } from 'react';
import Shell from '@/components/Shell';
import { Badge, Button, Card, ErrorBox, Input, Label, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { api, can, fmt, openFile } from '@/lib/api';
import { istToday, qs } from '@/lib/reports';

const KIND: Record<string, string> = { TOPAY: 'To-pay', PICKUP: 'Pickup', OTHER: 'Other' };
const time = (d: string) => new Date(d).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
const rs = (v: unknown) => `₹ ${fmt.money(v as any)}`;

/** A total tile: caption, amount, optional extra line. */
function Kpi({ label, value, className, children }: { label: string; value: unknown; className?: string; children?: ReactNode }) {
  return <Card className={className ? `kpi ${className}` : 'kpi'}><span className="muted">{label}</span><b>{rs(value)}</b>{children}</Card>;
}

/** Office: cash the field staff collected, what they handed over, and counting it in. */
export default function FieldCashReport() {
  const [f, setF] = useState({ date: istToday(), to: istToday() });
  const r = useApi<any>(`/field/cash-report?${qs(f)}`);
  const [open, setOpen] = useState<string | null>(null);
  const staff = useApi<any>(open ? `/field/cash-report/${open}/day?date=${f.to}` : null);
  const [count, setCount] = useState<{ id: string; amount: string; remarks: string } | null>(null);
  const act = useAction();
  const d = r.data;

  const receive = () => act.run(async () => {
    if (!count) return;
    await api(`/field/handovers/${count.id}/receive`, { body: { receivedAmt: Number(count.amount), remarks: count.remarks || undefined } });
    setCount(null);
    await r.reload();
  });
  const short = count ? Number(count.amount) < Number(d?.pending.find((p: any) => p.id === count.id)?.amount ?? 0) : false;

  return (
    <Shell title="Field cash">
      <div className="row" style={{ marginBottom: 12 }}>
        <h1 style={{ margin: 0 }}>Field cash &amp; day report</h1>
        <div className="spacer" />
        <Label>From<Input type="date" value={f.date} max={istToday()} onChange={(e) => setF({ date: e.target.value, to: e.target.value > f.to ? e.target.value : f.to })} /></Label>
        <Label>To<Input type="date" value={f.to} max={istToday()} onChange={(e) => setF({ ...f, to: e.target.value })} /></Label>
        {can('accounts:export') && <Button onClick={() => act.run(() => openFile(`/field/cash-report.csv?${qs(f)}`, `field-cash-${f.date}.csv`))}>Download CSV</Button>}
      </div>
      <ErrorBox error={r.error || act.error} />
      {d && (
        <>
          <div className="grid4" style={{ marginBottom: 16 }}>
            <Kpi label="Cash collected" value={d.totals.cash} />
            <Kpi label="UPI" value={d.totals.upi} />
            <Kpi label="Received in office" value={d.totals.received}>{Number(d.totals.short) > 0 && <span className="neg">Short {rs(d.totals.short)}</span>}</Kpi>
            <Kpi label="Still with staff (now)" value={d.totals.inHand} className="warn-top" />
          </div>

          {d.pending.length > 0 && (
            <Card style={{ marginBottom: 16 }}>
              <h2>Hand-overs to count ({d.pending.length})</h2>
              <Table>
                <TableHeader><TableRow><TableHead>No.</TableHead><TableHead>Staff</TableHead><TableHead>Given at</TableHead><TableHead className="num">Amount</TableHead><TableHead>Note</TableHead><TableHead /></TableRow></TableHeader>
                <TableBody>
                  {d.pending.map((h: any) => (
                    <Fragment key={h.id}>
                      <TableRow>
                        <TableCell>{h.handoverNo}</TableCell><TableCell>{h.name}</TableCell><TableCell>{new Date(h.createdAt).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' })}</TableCell>
                        <TableCell className="num"><b>{rs(h.amount)}</b></TableCell><TableCell>{h.remarks ?? ''}</TableCell>
                        <TableCell>{can('accounts:update') && count?.id !== h.id && <Button variant="primary" onClick={() => setCount({ id: h.id, amount: String(Number(h.amount)), remarks: '' })}>Count &amp; receive</Button>}</TableCell>
                      </TableRow>
                      {count && count.id === h.id && (
                        <TableRow className="sel">
                          <TableCell colSpan={6}>
                            <div className="row" style={{ gap: 10, alignItems: 'flex-end' }}>
                              <Label>Cash counted (₹)<Input inputMode="decimal" value={count.amount} onChange={(e) => setCount({ ...count, amount: e.target.value.replace(/[^\d.]/g, '') })} style={{ width: 140 }} /></Label>
                              <Label style={{ flex: 1 }}>{short ? 'Why short? (needed)' : 'Remarks (optional)'}<Input value={count.remarks} onChange={(e) => setCount({ ...count, remarks: e.target.value })} /></Label>
                              {short && <span className="neg">Short by {rs(Number(h.amount) - Number(count.amount))}</span>}
                              <Button variant="primary" disabled={act.busy || count.amount === '' || (short && !count.remarks.trim())} onClick={receive}>{short ? 'Mark short' : 'Mark received'}</Button>
                              <Button onClick={() => setCount(null)}>Cancel</Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      )}
                    </Fragment>
                  ))}
                </TableBody>
              </Table>
            </Card>
          )}

          <Card style={{ marginBottom: 16 }}>
            <h2>Staff-wise</h2>
            <Table>
              <TableHeader><TableRow><TableHead>Staff</TableHead><TableHead className="num">Pickups</TableHead><TableHead className="num">Delivered</TableHead><TableHead className="num">Not delivered</TableHead><TableHead className="num">Cash</TableHead><TableHead className="num">UPI</TableHead><TableHead className="num">Handed over</TableHead><TableHead className="num">Received</TableHead><TableHead className="num">In hand now</TableHead><TableHead /></TableRow></TableHeader>
              <TableBody>
                {d.rows.map((x: any) => (
                  <TableRow key={x.userId} className={open === x.userId ? 'sel' : ''}>
                    <TableCell><b>{x.name}</b><div className="muted" style={{ fontSize: 12 }}>{x.role}</div></TableCell>
                    <TableCell className="num">{x.pickups}</TableCell>
                    <TableCell className="num">{x.delivered}{x.toPayMissingCash > 0 && <div className="neg" style={{ fontSize: 11 }}>{x.toPayMissingCash} to-pay, no cash entry</div>}</TableCell>
                    <TableCell className="num">{x.undelivered}</TableCell>
                    <TableCell className="num">{rs(x.cash)}</TableCell>
                    <TableCell className="num">{rs(x.upi)}</TableCell>
                    <TableCell className="num">{rs(x.handedOver)}</TableCell>
                    <TableCell className="num">{rs(x.received)}{Number(x.short) > 0 && <div className="neg" style={{ fontSize: 11 }}>short {rs(x.short)}</div>}</TableCell>
                    <TableCell className="num"><b className={Number(x.inHand) > 0 ? 'warn' : ''}>{rs(x.inHand)}</b></TableCell>
                    <TableCell><Button onClick={() => setOpen(open === x.userId ? null : x.userId)}>{open === x.userId ? 'Hide' : 'Details'}</Button></TableCell>
                  </TableRow>
                ))}
                {!d.rows.length && <TableRow><TableCell colSpan={10} className="muted">No field activity on these days.</TableCell></TableRow>}
              </TableBody>
            </Table>
          </Card>

          {open && staff.data && (
            <Card style={{ marginBottom: 16 }}>
              <h2>{d.rows.find((x: any) => x.userId === open)?.name} · {f.to}</h2>
              <Table>
                <TableHeader><TableRow><TableHead>Time</TableHead><TableHead>Type</TableHead><TableHead>AWB</TableHead><TableHead>Mode</TableHead><TableHead className="num">Amount</TableHead><TableHead>Status</TableHead><TableHead>Note</TableHead></TableRow></TableHeader>
                <TableBody>
                  {staff.data.entries.map((e: any) => (
                    <TableRow key={e.id}><TableCell>{time(e.createdAt)}</TableCell><TableCell>{KIND[e.kind]}</TableCell><TableCell>{e.awbNo ?? ''}</TableCell><TableCell>{e.mode}</TableCell><TableCell className="num">{rs(e.amount)}</TableCell><TableCell>{e.mode === 'UPI' ? 'UPI' : e.handedOver ? 'Handed over' : 'In hand'}</TableCell><TableCell>{e.note ?? ''}</TableCell></TableRow>
                  ))}
                  {!staff.data.entries.length && <TableRow><TableCell colSpan={7} className="muted">No cash entries on {f.to}.</TableCell></TableRow>}
                </TableBody>
              </Table>
              {staff.data.deliveries.some((x: any) => x.toPay !== null && !x.cashEntered && x.result === 'DELIVERED') && (
                <p className="neg">To-pay delivered without cash entry: {staff.data.deliveries.filter((x: any) => x.toPay !== null && !x.cashEntered && x.result === 'DELIVERED').map((x: any) => `${x.awbNo} (${rs(x.toPay)})`).join(', ')}</p>
              )}
            </Card>
          )}

          {d.handovers.length > 0 && (
            <Card>
              <h2>Hand-overs</h2>
              <Table>
                <TableHeader><TableRow><TableHead>No.</TableHead><TableHead>Staff</TableHead><TableHead>Given at</TableHead><TableHead className="num">Amount</TableHead><TableHead className="num">Received</TableHead><TableHead>Status</TableHead><TableHead>Remarks</TableHead></TableRow></TableHeader>
                <TableBody>
                  {d.handovers.map((h: any) => (
                    <TableRow key={h.id}><TableCell>{h.handoverNo}</TableCell><TableCell>{h.name}</TableCell><TableCell>{new Date(h.createdAt).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' })}</TableCell><TableCell className="num">{rs(h.amount)}</TableCell><TableCell className="num">{h.receivedAmt !== null ? rs(h.receivedAmt) : ''}</TableCell><TableCell><Badge value={h.status}>{h.status}</Badge></TableCell><TableCell>{h.remarks ?? ''}</TableCell></TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          )}
        </>
      )}
    </Shell>
  );
}
