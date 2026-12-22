'use client';

import { useEffect, useState } from 'react';
import { Button, ErrorBox, Input, Label, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction } from '@/components/ui';
import { api, can, fmt } from '@/lib/api';

type Line = { name: string; amount: string };
const SOURCE: Record<string, string> = { MANUAL: 'entered by hand', IMPORT: 'CSV import', BILL: 'vendor bill' };

/**
 * Purchase Billing tab (ITD style): rate-card cost, the vendor's actual weight
 * and charges (by hand, CSV import or vendor bill) and the profit on this AWB.
 */
export default function PurchaseBilling({ s, onSaved }: { s: any; onSaved: () => void }) {
  const editable = can('awb.vendor:edit') && s.status !== 'CANCELLED';
  const [editing, setEditing] = useState(false);
  const [weight, setWeight] = useState('');
  const [lines, setLines] = useState<Line[]>([]);
  const act = useAction();
  const purchase = s.rateBreakup?.purchase;

  useEffect(() => {
    setWeight(s.vendorWeight ?? '');
    const v = (s.vendorCharges as { name: string; amount: number }[] | null) ?? [];
    setLines(v.length ? v.map((c) => ({ name: c.name, amount: String(c.amount) })) : [{ name: 'Freight', amount: '' }, { name: 'Fuel surcharge', amount: '' }]);
  }, [s]);

  const actual = s.vendorCost !== null && s.vendorCost !== undefined ? Number(s.vendorCost) : null;
  const cost = actual ?? (s.purchaseAmount ? Number(s.purchaseAmount) : null);
  const profit = cost === null ? null : Number(s.taxableAmount) - cost;
  const wDiff = s.vendorWeight ? Number(s.vendorWeight) - Number(s.chargeableWeight) : null;
  const total = lines.reduce((t, l) => t + Number(l.amount || 0), 0);

  async function save(clear = false) {
    const charges = clear ? [] : lines.filter((l) => l.name.trim() && l.amount !== '').map((l) => ({ name: l.name.trim(), amount: Number(l.amount) }));
    const r = await act.run(() => api(`/shipments/${s.id}/vendor-cost`, { method: 'PUT', body: { vendorWeight: clear || weight === '' ? null : Number(weight), charges } }));
    if (r) {
      setEditing(false);
      onSaved();
    }
  }

  return (
    <div className="billing-tab">
      <ErrorBox error={act.error} />
      <Table className="bill">
        <TableBody>
          <TableRow><TableCell>Vendor / service</TableCell><TableCell className="r">{s.service?.vendor?.name ?? '–'} · {s.service?.code}</TableCell></TableRow>
          <TableRow><TableCell>Rate card cost</TableCell><TableCell className="r">{s.purchaseAmount ? fmt.money(s.purchaseAmount) : '–'}{purchase ? ` (FSC ${Number(purchase.fscPercent)}%)` : ''}</TableCell></TableRow>
          <TableRow><TableCell>Vendor weight</TableCell><TableCell className="r">{s.vendorWeight ? <>{fmt.kg(s.vendorWeight)} {wDiff ? <span className={wDiff > 0 ? 'neg' : 'muted'}>({wDiff > 0 ? '+' : ''}{wDiff.toFixed(3)} kg)</span> : null}</> : '–'}</TableCell></TableRow>
          {!editing && ((s.vendorCharges as any[]) ?? []).map((c, i) => <TableRow key={i}><TableCell>{c.name}</TableCell><TableCell className="r">{fmt.money(c.amount)}</TableCell></TableRow>)}
          <TableRow className="b"><TableCell>Actual cost</TableCell><TableCell className="r">{actual !== null ? `${fmt.money(actual)} · ${SOURCE[s.vendorCostSource] ?? ''}` : 'Not entered (using rate card)'}</TableCell></TableRow>
          <TableRow><TableCell>Sale (taxable)</TableCell><TableCell className="r">{fmt.money(s.taxableAmount)}</TableCell></TableRow>
          <TableRow className="b total"><TableCell>Profit</TableCell><TableCell className={`r ${profit !== null && profit < 0 ? 'neg' : ''}`}>{profit === null ? '–' : `₹ ${fmt.money(profit)}`}{profit !== null && Number(s.taxableAmount) > 0 ? ` (${((profit / Number(s.taxableAmount)) * 100).toFixed(1)}%)` : ''}</TableCell></TableRow>
        </TableBody>
      </Table>
      {purchase === null && <p className="muted">No vendor rate contract found for this service and destination.</p>}

      {editing && (
        <>
          <div className="bill-edit"><Label>Vendor weight (kg)<Input type="number" min={0} step="0.001" value={weight} onChange={(e) => setWeight(e.target.value)} /></Label></div>
          <Table className="dims bill-lines">
            <TableHeader><TableRow><TableHead>Charge</TableHead><TableHead>Amount</TableHead><TableHead /></TableRow></TableHeader>
            <TableBody>
              {lines.map((l, i) => (
                <TableRow key={i}>
                  <TableCell><Input value={l.name} maxLength={40} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} /></TableCell>
                  <TableCell><Input type="number" step="0.01" value={l.amount} onChange={(e) => setLines(lines.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))} /></TableCell>
                  <TableCell><Button type="button" variant="link" onClick={() => setLines(lines.filter((_, j) => j !== i))}>Remove</Button></TableCell>
                </TableRow>
              ))}
              <TableRow className="b"><TableCell>Total</TableCell><TableCell className="r">{fmt.money(total)}</TableCell><TableCell /></TableRow>
            </TableBody>
          </Table>
          <div className="row" style={{ marginTop: 6 }}>
            <Button type="button" onClick={() => setLines([...lines, { name: '', amount: '' }])}>+ Add line</Button>
          </div>
        </>
      )}
      {editable && (
        <div className="row" style={{ marginTop: 10 }}>
          {!editing && <Button type="button" onClick={() => setEditing(true)}>Enter vendor cost</Button>}
          {editing && <Button type="button" variant="primary" disabled={act.busy} onClick={() => save()}>Save</Button>}
          {editing && <Button type="button" onClick={() => setEditing(false)}>Cancel</Button>}
          {!editing && actual !== null && s.vendorCostSource !== 'BILL' && <Button type="button" disabled={act.busy} onClick={() => save(true)}>Clear actual cost</Button>}
        </div>
      )}
    </div>
  );
}
