'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { type ReactNode, useState } from 'react';
import Shell from '@/components/Shell';
import { Badge, Button, Card, ErrorBox, Input, Label, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { api, can, fmt } from '@/lib/api';

const ORDER = ['HIGHER', 'DUPLICATE', 'NOT_FOUND', 'NO_COST', 'LOWER', 'MATCHED'];

/** A figure tile: caption, big value, small note under it. */
function Kpi({ label, valueClass, note, children }: { label: string; valueClass?: string; note: ReactNode; children: ReactNode }) {
  return <Card className="kpi"><div className="muted">{label}</div><b className={valueClass}>{children}</b><div className="muted">{note}</div></Card>;
}

export default function BillReco() {
  const { id } = useParams<{ id: string }>();
  const [tolerance, setTolerance] = useState('1');
  const [only, setOnly] = useState('');
  const { data, error, reload } = useApi<any>(`/purchase-bills/${id}/reco?tolerance=${Number(tolerance) || 0}`);
  const act = useAction();
  if (!data) return <Shell><ErrorBox error={error} /></Shell>;
  const { bill } = data;
  const rows = data.rows.filter((r: any) => !only || r.status === only).sort((a: any, b: any) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status));
  return (
    <Shell title={`Bill ${bill.billNo}`}>
      <div className="row" style={{ marginBottom: 12 }}>
        <h1 style={{ margin: 0 }}>{bill.vendor.name} · bill {bill.billNo}</h1>
        <Badge value={bill.status} />
        <div className="spacer" />
        {can('purchase:delete') && bill.status === 'ACTIVE' && (
          <Button variant="danger" disabled={act.busy} onClick={() => {
            const reason = window.prompt('Reason for cancelling this bill?');
            if (reason) void act.run(async () => { await api(`/purchase-bills/${id}/cancel`, { body: { reason } }); await reload(); });
          }}>Cancel bill</Button>
        )}
      </div>
      <ErrorBox error={act.error} />
      {(bill.mawbNo || bill.jobNo || bill.portOfDeparture || bill.items?.length > 0) && (
        <Card>
          <div className="row" style={{ flexWrap: "wrap", gap: "6px 18px" }}>
            {([['MAWB', bill.mawbNo], ['Flight', bill.flightNo], ['Gross weight', bill.grossWeight && Number(bill.grossWeight)], ['Port of departure', bill.portOfDeparture], ['Port of arrival', bill.portOfArrival],
              ['Job no.', bill.jobNo], ['Sub agent', bill.subAgent], ['Shipper', bill.shipperName], ['Goods', bill.goodsDescription], ['Due date', bill.dueDate && fmt.date(bill.dueDate)]] as [string, any][])
              .filter(([, v]) => v).map(([k, v]) => <div key={k}><span className="muted">{k}</span> <b>{v}</b></div>)}
          </div>
          {bill.items?.length > 0 && (
            <Table style={{ marginTop: 8 }}>
              <TableHeader><TableRow><TableHead>MAWB</TableHead><TableHead>Description</TableHead><TableHead className="r">Weight</TableHead><TableHead className="r">Unit rate</TableHead><TableHead className="r">Rate</TableHead><TableHead>GST</TableHead><TableHead className="r">IGST</TableHead><TableHead className="r">CGST</TableHead><TableHead className="r">SGST</TableHead><TableHead className="r">Total</TableHead></TableRow></TableHeader>
              <TableBody>{bill.items.map((i: any, n: number) => (
                <TableRow key={n}><TableCell>{i.mawb ?? ''}</TableCell><TableCell>{i.description}</TableCell><TableCell className="r">{i.weight}</TableCell><TableCell className="r">{fmt.money(i.unitRate)}</TableCell><TableCell className="r">{fmt.money(i.rate)}</TableCell><TableCell>{i.gstType} {i.taxPercent}%</TableCell>
                  <TableCell className="r">{fmt.money(i.igst)}</TableCell><TableCell className="r">{fmt.money(i.cgst)}</TableCell><TableCell className="r">{fmt.money(i.sgst)}</TableCell><TableCell className="r">{fmt.money(i.total)}</TableCell></TableRow>
              ))}</TableBody>
            </Table>
          )}
        </Card>
      )}
      <div className="grid4" style={{ marginBottom: 16 }}>
        <Kpi label="Bill total" note={<>taxable {fmt.money(bill.taxableAmount)} + GST {fmt.money(bill.gstAmount)}</>}>₹ {fmt.money(bill.total)}</Kpi>
        <Kpi label="AWB lines" note={<>sum ₹ {fmt.money(bill.linesTotal)}</>}>{bill.lineCount}</Kpi>
        <Kpi label="Over-billed" valueClass={Number(data.overBilled) > 0 ? 'neg' : ''} note="claim this back from the vendor">₹ {fmt.money(data.overBilled)}</Kpi>
        <Kpi label="Our AWBs not on this bill" note={bill.periodFrom ? `${fmt.date(bill.periodFrom)} – ${fmt.date(bill.periodTo)}` : 'set a bill period to see these'}>{data.notBilled.length}</Kpi>
      </div>
      <Card>
        <div className="row" style={{ marginBottom: 8, alignItems: 'center' }}>
          {Object.entries(data.summary).map(([k, v]: [string, any]) => (
            <Button key={k} variant={only === k ? 'primary' : 'default'} onClick={() => setOnly(only === k ? '' : k)}>{k.replace('_', ' ')} · {v.count}</Button>
          ))}
          <div className="spacer" />
          <Label>Tolerance ₹<Input type="number" min="0" step="0.5" value={tolerance} onChange={(e) => setTolerance(e.target.value)} style={{ width: 90 }} /></Label>
        </div>
        <Table>
          <TableHeader><TableRow><TableHead>Billed ref</TableHead><TableHead>Our AWB</TableHead><TableHead>Booked</TableHead><TableHead className="r">Our wt</TableHead><TableHead className="r">Billed wt</TableHead><TableHead className="r">Expected</TableHead><TableHead className="r">Billed</TableHead><TableHead className="r">Diff</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
          <TableBody>
            {rows.map((r: any) => (
              <TableRow key={r.id}>
                <TableCell>{r.ref}</TableCell><TableCell>{r.awbNo ? <Link href={`/shipments/${r.awbNo}`}>{r.awbNo}</Link> : '–'}</TableCell><TableCell>{fmt.date(r.bookingDate)}</TableCell>
                <TableCell className="r">{r.ourWeight ?? '–'}</TableCell><TableCell className="r">{r.billedWeight ?? '–'}</TableCell>
                <TableCell className="r">{r.expected === null ? '–' : fmt.money(r.expected)}</TableCell><TableCell className="r">{fmt.money(r.billed)}</TableCell>
                <TableCell className={`r ${Number(r.diff) > 0 ? 'neg' : ''}`}>{r.diff === null ? '–' : fmt.money(r.diff)}</TableCell>
                <TableCell><Badge value={r.status} />{r.alsoOnBill && <div className="muted">also on {r.alsoOnBill}</div>}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
      {data.notBilled.length > 0 && (
        <Card>
          <h2>Our AWBs in this period that the vendor has not billed</h2>
          <Table>
            <TableHeader><TableRow><TableHead>AWB</TableHead><TableHead>Forwarding no.</TableHead><TableHead>Booked</TableHead><TableHead className="r">Expected cost</TableHead></TableRow></TableHeader>
            <TableBody>{data.notBilled.map((s: any) => <TableRow key={s.id}><TableCell><Link href={`/shipments/${s.awbNo}`}>{s.awbNo}</Link></TableCell><TableCell>{s.forwardingNo ?? '–'}</TableCell><TableCell>{fmt.date(s.bookingDate)}</TableCell><TableCell className="r">{s.purchaseAmount ? fmt.money(s.purchaseAmount) : '–'}</TableCell></TableRow>)}</TableBody>
          </Table>
        </Card>
      )}
    </Shell>
  );
}
