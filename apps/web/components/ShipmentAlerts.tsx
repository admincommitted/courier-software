'use client';

import Link from 'next/link';
import { Badge, Card, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useApi } from '@/components/ui';
import { fmt } from '@/lib/api';
import { CHANNEL_LABEL, RECIPIENT_LABEL } from '@/lib/alerts';

/** Alerts sent for one AWB (shown on the AWB page). */
export default function ShipmentAlerts({ shipmentId }: { shipmentId: string }) {
  const { data } = useApi<{ items: any[] }>(`/notifications?shipmentId=${shipmentId}&pageSize=50`);
  if (!data?.items.length) return null;
  return (
    <Card>
      <div className="row" style={{ marginBottom: 8 }}><h2 style={{ margin: 0 }}>Alerts sent</h2><div className="spacer" /><Link href="/alerts">Alert log</Link></div>
      <Table>
        <TableHeader><TableRow><TableHead>When</TableHead><TableHead>Alert</TableHead><TableHead>Channel</TableHead><TableHead>To</TableHead><TableHead>Result</TableHead></TableRow></TableHeader>
        <TableBody>
          {data.items.map((n) => (
            <TableRow key={n.id}>
              <TableCell>{fmt.dateTime(n.createdAt)}</TableCell><TableCell>{n.event.replace(/_/g, ' ').toLowerCase()}</TableCell><TableCell>{CHANNEL_LABEL[n.channel]} · {RECIPIENT_LABEL[n.recipient]}</TableCell><TableCell>{n.to}</TableCell>
              <TableCell><Badge value={n.status} />{n.error && <span className="muted" style={{ fontSize: 12 }}> {n.error}</span>}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Card>
  );
}
