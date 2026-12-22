'use client';

import Link from 'next/link';
import PortalShell from '@/components/PortalShell';
import SpotRateForm from '@/components/SpotRateForm';
import { Badge, Button, Card, ErrorBox, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { api, fmt } from '@/lib/api';

/** Customer asks for a one-off rate; office quotes; customer accepts and books with the request no. */
export default function PortalSpotRates() {
  const list = useApi<any[]>('/portal/spot-rates');
  const act = useAction();
  const decide = async (id: string, what: 'accept' | 'reject') => { if (await act.run(() => api(`/portal/spot-rates/${id}/${what}`, { method: 'POST' }))) void list.reload(); };
  return (
    <PortalShell title="Spot rates">
      <h1>Spot rate requests</h1>
      <ErrorBox error={list.error || act.error} />
      <SpotRateForm busy={act.busy} onSubmit={async (body) => { const r = await act.run(() => api('/portal/spot-rates', { body })); if (r) void list.reload(); return !!r; }} />
      <Card>
        <h2>My requests</h2>
        <div className="table-scroll">
          <Table className="dense">
            <TableHeader><TableRow><TableHead>Request no.</TableHead><TableHead>To</TableHead><TableHead className="r">PCS</TableHead><TableHead className="r">Chg. wt</TableHead><TableHead className="r">Freight / kg</TableHead><TableHead className="r">FSC %</TableHead><TableHead className="r">Other</TableHead><TableHead className="r">Total incl. GST</TableHead><TableHead>Valid till</TableHead><TableHead>Note</TableHead><TableHead>Status</TableHead><TableHead></TableHead></TableRow></TableHeader>
            <TableBody>
              {list.data?.map((r) => (
                <TableRow key={r.id}>
                  <TableCell><b>{r.requestNo}</b></TableCell><TableCell>{[r.destCity, r.destCountry].filter(Boolean).join(', ')}</TableCell><TableCell className="r">{r.pieces}</TableCell><TableCell className="r">{Number(r.chargeableWeight)}</TableCell>
                  <TableCell className="r">{r.freightPerKg ? fmt.money(r.freightPerKg) : ''}</TableCell><TableCell className="r">{r.fscPercent ?? ''}</TableCell><TableCell className="r">{r.otherCharges ? fmt.money(r.otherCharges) : ''}</TableCell>
                  <TableCell className="r">{r.quotedTotal ? <b>₹ {fmt.money(r.quotedTotal)}</b> : <span className="muted">waiting</span>}</TableCell><TableCell>{r.validTill ? fmt.date(r.validTill) : ''}</TableCell><TableCell>{r.quoteNote ?? ''}</TableCell>
                  <TableCell><Badge value={r.status} />{r.awbNo ? ` ${r.awbNo}` : ''}</TableCell>
                  <TableCell style={{ whiteSpace: 'nowrap' }}>
                    {r.status === 'QUOTED' && <><Button variant="link" onClick={() => decide(r.id, 'accept')}>Accept</Button> · <Button variant="link" onClick={() => decide(r.id, 'reject')}>Reject</Button></>}
                    {r.status === 'ACCEPTED' && <Link href={`/portal/book?spot=${r.requestNo}`}>Book now →</Link>}
                  </TableCell>
                </TableRow>
              ))}
              {list.data && !list.data.length && <TableRow><TableCell colSpan={12} className="muted">No requests yet.</TableCell></TableRow>}
            </TableBody>
          </Table>
        </div>
      </Card>
    </PortalShell>
  );
}
