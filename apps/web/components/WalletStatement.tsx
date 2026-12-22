'use client';

import { useState } from 'react';
import { Badge, Button, Card, ErrorBox, Input, Label, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { fmt, openFile } from '@/lib/api';
import { istToday } from '@/lib/reports';

const monthAgo = () => new Date(Date.now() + 330 * 60_000 - 30 * 86_400_000).toISOString().slice(0, 10);
const signed = (v: unknown) => {
  const n = Number(v);
  return <span className={n < 0 ? 'neg' : 'pos'}>{n < 0 ? '−' : '+'} ₹ {fmt.money(Math.abs(n))}</span>;
};

/** Wallet balance cards and the statement table; used by staff and on the portal. */
export default function WalletStatement({ base, csv, reloadKey = 0, canCsv = true }: { base: string; csv: string; reloadKey?: number; canCsv?: boolean }) {
  const [range, setRange] = useState({ from: monthAgo(), to: istToday() });
  const st = useApi<any>(`${base}?from=${range.from}&to=${range.to}&k=${reloadKey}`);
  const act = useAction();
  const d = st.data;
  return (
    <>
      <ErrorBox error={st.error || act.error} />
      {d && (
        <div className="grid4" style={{ marginBottom: 16 }}>
          <Card className={`kpi wallet-bal ${d.low ? 'low' : ''}`}><span className="muted">Wallet balance</span><b className={Number(d.balance) < 0 ? 'neg' : ''}>₹ {fmt.money(d.balance)}</b>{d.low && <span className="neg">Below alert level ₹ {fmt.money(d.lowAlert)}</span>}{!d.walletEnabled && <span className="muted">Wallet is switched off</span>}</Card>
          <Card className="kpi"><span className="muted">Added ({fmt.date(d.from)} – {fmt.date(d.to)})</span><b className="pos">₹ {fmt.money(d.added)}</b></Card>
          <Card className="kpi"><span className="muted">Spent / taken out</span><b>₹ {fmt.money(d.spent)}</b></Card>
          <Card className="kpi"><span className="muted">Low balance alert at</span><b>{Number(d.lowAlert) > 0 ? `₹ ${fmt.money(d.lowAlert)}` : 'Off'}</b></Card>
        </div>
      )}
      <Card>
        <div className="row" style={{ marginBottom: 8, alignItems: 'flex-end' }}>
          <h2 style={{ margin: 0 }}>Statement</h2>
          <div className="spacer" />
          <Label>From<Input type="date" value={range.from} max={range.to} onChange={(e) => e.target.value && setRange({ ...range, from: e.target.value })} /></Label>
          <Label>To<Input type="date" value={range.to} max={istToday()} onChange={(e) => e.target.value && setRange({ ...range, to: e.target.value })} /></Label>
          {canCsv && <Button onClick={() => act.run(() => openFile(`${csv}?from=${range.from}&to=${range.to}`, `wallet-${range.from}-to-${range.to}.csv`))}>Download CSV</Button>}
        </div>
        <Table>
          <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Txn no.</TableHead><TableHead>Type</TableHead><TableHead>AWB</TableHead><TableHead>Details</TableHead><TableHead className="r">Amount</TableHead><TableHead className="r">Balance</TableHead></TableRow></TableHeader>
          <TableBody>
            {d && <TableRow className="muted-row"><TableCell>{fmt.date(d.from)}</TableCell><TableCell colSpan={5}>Opening balance</TableCell><TableCell className="r">₹ {fmt.money(d.opening)}</TableCell></TableRow>}
            {d?.entries.map((e: any) => (
              <TableRow key={e.id}>
                <TableCell>{new Date(e.createdAt).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' })}</TableCell>
                <TableCell>{e.txnNo}</TableCell>
                <TableCell><Badge value={`W-${e.type}`}>{e.label}</Badge></TableCell>
                <TableCell>{e.awbNo ?? ''}</TableCell>
                <TableCell>{e.remarks ?? ''}</TableCell>
                <TableCell className="r">{signed(e.amount)}</TableCell>
                <TableCell className="r"><b>₹ {fmt.money(e.balanceAfter)}</b></TableCell>
              </TableRow>
            ))}
            {d && !d.entries.length && <TableRow><TableCell colSpan={7} className="muted">No wallet entries in these days.</TableCell></TableRow>}
            {d && <TableRow className="muted-row"><TableCell>{fmt.date(d.to)}</TableCell><TableCell colSpan={5}>Closing balance</TableCell><TableCell className="r"><b>₹ {fmt.money(d.closing)}</b></TableCell></TableRow>}
          </TableBody>
        </Table>
      </Card>
    </>
  );
}
