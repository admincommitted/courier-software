'use client';

import { useState } from 'react';
import Shell from '@/components/Shell';
import { Badge, ButtonLink, Card, ErrorBox, Input, Label, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useApi } from '@/components/ui';
import { fmt } from '@/lib/api';

/** All prepaid wallets, lowest first to chase recharges. */
export default function Wallets() {
  const [q, setQ] = useState('');
  const [all, setAll] = useState(false);
  const r = useApi<any>(`/wallets?${new URLSearchParams({ ...(q ? { q } : {}), ...(all ? { all: 'true' } : {}) })}`);
  const d = r.data;
  const rows = d ? [...d.rows].sort((a: any, b: any) => Number(b.low) - Number(a.low) || Number(a.walletBalance) - Number(b.walletBalance)) : [];
  return (
    <Shell title="Wallets">
      <div className="row" style={{ marginBottom: 12 }}>
        <h1 style={{ margin: 0 }}>Prepaid wallets</h1>
        <div className="spacer" />
        <Input placeholder="Search customer" value={q} onChange={(e) => setQ(e.target.value)} />
        <Label style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />Show all customers</Label>
      </div>
      <ErrorBox error={r.error} />
      {d && (
        <div className="grid3" style={{ marginBottom: 16 }}>
          <Card className="kpi wallet-bal"><span className="muted">Money in wallets</span><b>₹ {fmt.money(d.totals.balance)}</b></Card>
          <Card className="kpi"><span className="muted">Wallet customers</span><b>{d.totals.enabled}</b></Card>
          <Card className="kpi warn-top"><span className="muted">Below alert level</span><b className={d.totals.low ? 'neg' : ''}>{d.totals.low}</b></Card>
        </div>
      )}
      <Card>
        <Table>
          <TableHeader><TableRow><TableHead>Customer</TableHead><TableHead>Wallet</TableHead><TableHead className="r">Balance</TableHead><TableHead className="r">Alert at</TableHead><TableHead>Last entry</TableHead><TableHead /></TableRow></TableHeader>
          <TableBody>
            {rows.map((c: any) => (
              <TableRow key={c.id}>
                <TableCell><b>{c.code}</b> · {c.name}</TableCell>
                <TableCell>{c.walletEnabled ? <Badge value="ACTIVE">ON</Badge> : <Badge value="">OFF</Badge>}{c.low && <> <Badge value="LOW" /></>}</TableCell>
                <TableCell className="r"><b className={Number(c.walletBalance) < 0 || c.low ? 'neg' : ''}>₹ {fmt.money(c.walletBalance)}</b></TableCell>
                <TableCell className="r">{Number(c.walletLowAlert) > 0 ? `₹ ${fmt.money(c.walletLowAlert)}` : '—'}</TableCell>
                <TableCell>{c.last ? `${fmt.dateTime(c.last.createdAt)} · ${c.last.type.toLowerCase()} ₹ ${fmt.money(Math.abs(Number(c.last.amount)))}` : '—'}</TableCell>
                <TableCell><ButtonLink href={`/wallet/${c.id}`}>{c.walletEnabled ? 'Open' : 'Set up'}</ButtonLink></TableCell>
              </TableRow>
            ))}
            {d && !rows.length && <TableRow><TableCell colSpan={6} className="muted">No wallet customers yet. Tick “Show all customers” to switch one on.</TableCell></TableRow>}
          </TableBody>
        </Table>
      </Card>
    </Shell>
  );
}
