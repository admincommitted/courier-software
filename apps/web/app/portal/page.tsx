'use client';

import Link from 'next/link';
import PortalShell from '@/components/PortalShell';
import { Badge, ButtonLink, Card, ErrorBox, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useApi } from '@/components/ui';
import { fmt } from '@/lib/api';

const STATUS_TILES: [string, string][] = [['BOOKED', 'Booked'], ['PICKED_UP', 'Picked up'], ['IN_TRANSIT', 'In transit'], ['OUT_FOR_DELIVERY', 'Out for delivery'], ['DELIVERED', 'Delivered'], ['RTO', 'Returned']];

export default function PortalHome() {
  const me = useApi<any>('/portal/me');
  const recent = useApi<{ items: any[] }>('/portal/shipments?pageSize=8');
  const m = me.data;
  return (
    <PortalShell title="Dashboard">
      <div className="row" style={{ marginBottom: 12 }}>
        <h1 style={{ margin: 0 }}>Welcome, {m?.customer.name ?? '…'}</h1>
        <div className="spacer" />
        {m?.features?.allowBooking !== false && <ButtonLink href="/portal/book" look="btn" variant="primary">Book a shipment</ButtonLink>}
        {m?.features?.allowPickupRequest !== false && <ButtonLink href="/portal/pickups" look="btn">Request pickup</ButtonLink>}
      </div>
      <ErrorBox error={me.error} />
      {m && (
        <>
          {m.customer.walletEnabled && (
            <Link href="/portal/wallet" className={`panel kpi wallet-bal wallet-home ${Number(m.customer.walletLowAlert) > 0 && Number(m.customer.walletBalance) < Number(m.customer.walletLowAlert) ? 'low' : ''}`}>
              <span className="muted">Wallet balance</span>
              <b>₹ {fmt.money(m.customer.walletBalance)}</b>
              {Number(m.customer.walletLowAlert) > 0 && Number(m.customer.walletBalance) < Number(m.customer.walletLowAlert) ? <span className="neg">Low balance: please recharge to keep booking</span> : <span className="muted">Bookings are paid from this balance · see statement</span>}
            </Link>
          )}
          <div className="grid4">
            {Number(m.account?.balance) < 0
              ? <Card className="kpi"><span className="muted">Advance paid (invoices not raised yet)</span><b className="pos">₹ {fmt.money(-Number(m.account.balance))}</b></Card>
              : <Card className="kpi"><span className="muted">Outstanding balance</span><b className={Number(m.account?.balance) > 0 ? 'neg' : ''}>₹ {fmt.money(m.account?.balance)}</b></Card>}
            <Card className="kpi"><span className="muted">Booked, not yet billed</span><b>₹ {fmt.money(m.account?.unbilled)}</b></Card>
            <Card className="kpi"><span className="muted">Open complaints</span><b>{m.openTickets}</b></Card>
            <Card className="kpi"><span className="muted">Pickups pending</span><b>{m.pendingPickups}</b></Card>
          </div>
          {m.totals && (
            <>
              <h2>All time</h2>
              <div className="tiles">
                <Link href="/portal/shipments" className="panel tile"><div className="muted">Total AWBs</div><div className="stat">{Object.entries(m.totals).filter(([k]) => k !== 'CANCELLED').reduce((a, [, n]) => a + Number(n), 0)}</div></Link>
                {STATUS_TILES.map(([s, l]) => (
                  <Link key={s} href={`/portal/shipments?status=${s}`} className={`panel tile ${s}`}><div className="muted">{l}</div><div className="stat">{m.totals[s] ?? 0}</div></Link>
                ))}
              </div>
            </>
          )}
          <h2>Last 30 days</h2>
          <div className="tiles">
            {STATUS_TILES.map(([s, l]) => (
              <Link key={s} href={`/portal/shipments?status=${s}`} className={`panel tile ${s}`}>
                <div className="muted">{l}</div>
                <div className="stat">{m.last30[s] ?? 0}</div>
              </Link>
            ))}
          </div>
        </>
      )}
      <Card>
        <div className="row" style={{ marginBottom: 8 }}><h2 style={{ margin: 0 }}>Recent shipments</h2><div className="spacer" /><Link href="/portal/shipments">View all</Link></div>
        <Table>
          <TableHeader><TableRow><TableHead>AWB</TableHead><TableHead>Date</TableHead><TableHead>Consignee</TableHead><TableHead>Destination</TableHead><TableHead>Service</TableHead><TableHead className="r">Chg Wt</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
          <TableBody>
            {recent.data?.items.map((s) => (
              <TableRow key={s.id}>
                <TableCell><Link href={`/portal/shipments/${s.awbNo}`}>{s.awbNo}</Link></TableCell><TableCell>{fmt.date(s.bookingDate)}</TableCell><TableCell>{s.consignee?.name}</TableCell>
                <TableCell>{s.destCity}, {s.destCountry}</TableCell><TableCell>{s.service?.name}</TableCell><TableCell className="r">{Number(s.chargeableWeight)}</TableCell><TableCell><Badge value={s.status} /></TableCell>
              </TableRow>
            ))}
            {recent.data && !recent.data.items.length && <TableRow><TableCell colSpan={7} className="muted">No shipments yet. <Link href="/portal/book">Book your first one</Link>.</TableCell></TableRow>}
          </TableBody>
        </Table>
      </Card>
    </PortalShell>
  );
}
