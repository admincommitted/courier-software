'use client';

import { useParams } from 'next/navigation';
import { useState } from 'react';
import Shell from '@/components/Shell';
import { Badge, Button, Card, ErrorBox, Input, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { api, can, fmt } from '@/lib/api';

export default function PickupSheet() {
  const { id } = useParams<{ id: string }>();
  const { data: s, error, setData, reload } = useApi<any>(`/pickup-sheets/${id}`);
  const [awbs, setAwbs] = useState<Record<string, string>>({});
  const [rows, setRows] = useState<Record<string, Record<string, string>>>({});
  const ROW = [['dockets', 'Dockets'], ['awbsReceived', "AWBs rec'd"], ['pcsReceived', "PCS rec'd"], ['volWeight', 'Vol wt'], ['amount', 'Amount']] as const;
  const rowVal = (p: any, k: string) => rows[p.id]?.[k] ?? (p[k] != null ? String(Number(p[k])) : '');
  const saveRow = (p: any) => act.run(async () => {
    const body = Object.fromEntries(ROW.map(([k]) => [k, rowVal(p, k) === '' ? null : Number(rowVal(p, k))]));
    setData(await api(`/pickup-sheets/${s.id}/rows/${p.id}`, { method: 'PATCH', body }));
    setRows((r) => { const n = { ...r }; delete n[p.id]; return n; });
  });
  const act = useAction();
  if (!s) return <Shell><ErrorBox error={error} /></Shell>;

  const picked = (p: any) => act.run(async () => {
    await api(`/pickups/${p.id}/result`, { body: { status: 'PICKED', awbNos: (awbs[p.id] ?? '').split(/[\s,]+/).filter(Boolean) } });
    await reload();
  });
  const failed = (p: any) => {
    const reason = window.prompt('Why could the pickup not be done?');
    if (reason) void act.run(async () => { await api(`/pickups/${p.id}/result`, { body: { status: 'FAILED', reason } }); await reload(); });
  };

  return (
    <Shell title={s.sheetNo}>
      <div className="row" style={{ marginBottom: 12 }}>
        <h1 style={{ margin: 0 }}>Pickup sheet {s.sheetNo}</h1>
        <span className="muted">{fmt.date(s.date)} · {s.hub.name} · {s.assignedTo.name} {s.assignedTo.phone ?? ''}{s.routeName && ` · Route ${s.routeName}`}{s.routeCode && ` (${s.routeCode})`}{s.vehicleNo && ` · Vehicle ${s.vehicleNo}`}{s.vehicleDetail && ` ${s.vehicleDetail}`}{s.driverName && ` · Driver ${s.driverName}`}{s.controller && ` · Controller ${s.controller.name}`}</span>
        <div className="spacer" />
        <Button onClick={() => window.print()}>Print</Button>
        {!s.closed && can('pickup:update') && <Button variant="primary" disabled={act.busy} onClick={() => act.run(async () => setData(await api(`/pickup-sheets/${s.id}/close`, { method: 'POST' })))}>Close sheet</Button>}
      </div>
      <ErrorBox error={act.error} />
      <Card>
        <Table>
          <TableHeader><TableRow><TableHead>Pickup</TableHead><TableHead>Customer</TableHead><TableHead>Contact</TableHead><TableHead>Address</TableHead><TableHead className="r">Pcs</TableHead><TableHead className="r">Wt</TableHead>{ROW.map(([k, l]) => <TableHead key={k} className="r">{l}</TableHead>)}<TableHead>Remarks</TableHead><TableHead>Status</TableHead><TableHead>Result</TableHead></TableRow></TableHeader>
          <TableBody>
            {s.pickups.map((p: any) => (
              <TableRow key={p.id}>
                <TableCell>{p.pickupNo}{p.priority && <Badge value="ON_HOLD">Priority</Badge>}</TableCell>
                <TableCell>{p.customer.name}</TableCell><TableCell>{p.contactName}<br /><a href={`tel:${p.phone}`}>{p.phone}</a></TableCell>
                <TableCell>{p.address.line1}{p.address.line2 ? `, ${p.address.line2}` : ''}, {p.address.city} {p.address.pincode ?? ''}</TableCell>
                <TableCell className="r">{p.pieces}</TableCell><TableCell className="r">{p.weight != null ? Number(p.weight) : ''}</TableCell>
                {ROW.map(([k]) => (
                  <TableCell key={k} className="r">
                    {!s.closed && can('pickup:update')
                      ? <Input type="number" min="0" step="any" value={rowVal(p, k)} onChange={(e) => setRows({ ...rows, [p.id]: { ...rows[p.id], [k]: e.target.value } })} onBlur={() => rows[p.id] && void saveRow(p)} style={{ width: 64 }} />
                      : rowVal(p, k)}
                  </TableCell>
                ))}
                <TableCell>{p.remarks}</TableCell>
                <TableCell><Badge value={p.status} />{p.statusReason && <div className="muted">{p.statusReason}</div>}</TableCell>
                <TableCell>
                  {p.status === 'ASSIGNED' && can('pickup:update') && (
                    <div className="row" style={{ gap: 6 }}>
                      <Input placeholder="AWB nos (optional)" value={awbs[p.id] ?? ''} onChange={(e) => setAwbs({ ...awbs, [p.id]: e.target.value.toUpperCase() })} style={{ width: 160 }} />
                      <Button variant="primary" disabled={act.busy} onClick={() => picked(p)}>Picked</Button>
                      <Button variant="danger" disabled={act.busy} onClick={() => failed(p)}>Failed</Button>
                    </div>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </Shell>
  );
}
