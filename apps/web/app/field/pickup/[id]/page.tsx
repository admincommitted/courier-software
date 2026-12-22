'use client';

import { useParams, useRouter } from 'next/navigation';
import { useCallback, useState } from 'react';
import FieldShell, { useField } from '@/components/FieldShell';
import Scanner, { canScan } from '@/components/Scanner';
import { addressLine, inr, mapsUrl, PICKUP_FAIL_REASONS, queue, queueCash, telUrl } from '@/lib/field';
import { Button, Input, Label } from '@/components/ui';

export default function FieldPickup() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const f = useField();
  const p = f.work?.sheets.flatMap((s: any) => s.pickups).find((x: any) => x.id === id);
  const [mode, setMode] = useState<'picked' | 'failed' | null>(null);
  const [pieces, setPieces] = useState('');
  const [weight, setWeight] = useState('');
  const [awb, setAwb] = useState('');
  const [awbs, setAwbs] = useState<string[]>([]);
  const [reason, setReason] = useState('');
  const [cashAmt, setCashAmt] = useState('');
  const [cashMode, setCashMode] = useState<'CASH' | 'UPI'>('CASH');
  const [scan, setScan] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const addAwb = useCallback((v: string) => {
    const a = v.trim().toUpperCase();
    if (a) setAwbs((list) => (list.includes(a) ? list : [...list, a]));
  }, []);

  if (!p) return <FieldShell title="Pickup" back="/field"><p className="f-empty">{f.work ? 'This pickup is no longer assigned to you.' : 'Loading…'}</p></FieldShell>;
  const open = p.status === 'ASSIGNED' && !p.queued;

  async function save() {
    setErr(null);
    const body = mode === 'picked'
      ? { status: 'PICKED', awbNos: awbs, pieces: pieces ? Number(pieces) : undefined, weight: weight ? Number(weight) : undefined }
      : { status: 'FAILED', reason: reason.trim() };
    if (mode === 'failed' && body.reason!.length < 3) return setErr('Pick or type a reason');
    const amount = Number(cashAmt || 0);
    if (cashAmt && !(amount > 0)) return setErr('Enter a valid amount, or leave it empty');
    try {
      queue.add({ kind: 'pickup', ref: p.id, path: `/pickups/${p.id}/result`, body, label: `${p.pickupNo} ${mode === 'picked' ? 'picked' : 'not picked'}` });
      if (mode === 'picked' && amount > 0) queueCash({ kind: 'PICKUP', mode: cashMode, amount, pickupId: p.id, awbNo: awbs[0] }, p.id, `${p.pickupNo} ${cashMode === 'UPI' ? 'UPI' : 'cash'} ${inr(amount)}`);
    } catch (e) {
      return setErr((e as Error).message);
    }
    const r = await f.afterSave();
    setMsg(r.offline ? 'Saved on phone. It will be sent when the network is back.' : 'Done.');
    setTimeout(() => router.push('/field'), 900);
  }

  return (
    <FieldShell title={p.pickupNo} back="/field">
      <div className="f-card static">
        <div className="f-row"><b>{p.customer.name}</b>{p.priority && <span className="f-pill FAILED">Urgent</span>}</div>
        <div>{p.contactName}</div>
        <div className="f-muted">{addressLine(p.address)}</div>
        <div className="f-small" style={{ marginTop: 6 }}>{new Date(p.pickupDate).toLocaleDateString('en-IN')}{p.timeSlot ? ` · ${p.timeSlot}` : ''} · {p.pieces} pcs{p.weight ? ` · ${Number(p.weight)} kg` : ''}</div>
        {p.remarks && <div className="f-note">{p.remarks}</div>}
        <div className="f-actions">
          <a className="f-btn" href={telUrl(p.phone)}>📞 Call</a>
          <a className="f-btn" href={mapsUrl(p.address)} target="_blank" rel="noreferrer">📍 Map</a>
        </div>
      </div>

      {!open && (
        <div className={`f-result ${p.status}`}>
          {p.status === 'PICKED' ? 'Picked up' : p.status === 'FAILED' ? `Not picked: ${p.statusReason ?? ''}` : p.status}
          {p.queued && <div className="f-small">Saved on phone{p.queueError ? `, but the office refused it: ${p.queueError}` : ', sending when online'}</div>}
        </div>
      )}
      {msg && <div className="f-result PICKED">{msg}</div>}

      {open && !msg && !mode && (
        <div className="f-big-actions">
          <Button className="f-btn ok big" onClick={() => { setMode('picked'); setPieces(String(p.pieces)); }}>Picked up</Button>
          <Button className="f-btn bad big" onClick={() => setMode('failed')}>Could not pick</Button>
        </div>
      )}

      {open && !msg && mode === 'picked' && (
        <div className="f-card static">
          <div className="f-grid2">
            <Label>Pieces<Input inputMode="numeric" value={pieces} onChange={(e) => setPieces(e.target.value.replace(/\D/g, ''))} /></Label>
            <Label>Weight (kg)<Input inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value)} placeholder="optional" /></Label>
          </div>
          <Label style={{ marginTop: 10 }}>AWB numbers collected (optional)</Label>
          <div className="f-row" style={{ gap: 6 }}>
            <Input value={awb} onChange={(e) => setAwb(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addAwb(awb); setAwb(''); } }} placeholder="Type AWB" style={{ flex: 1 }} />
            <Button type="button" className="f-btn" onClick={() => { addAwb(awb); setAwb(''); }}>Add</Button>
            {canScan() && <Button type="button" className="f-btn" onClick={() => setScan(true)}>Scan</Button>}
          </div>
          {scan && <Scanner onCode={addAwb} onClose={() => setScan(false)} />}
          <div className="f-chips">{awbs.map((a) => <Button key={a} type="button" className="f-chip" onClick={() => setAwbs(awbs.filter((x) => x !== a))}>{a} ✕</Button>)}</div>
          <div className="f-cash">
            <b>Cash / UPI taken (cash customer)</b>
            <div className="f-row" style={{ gap: 8, marginTop: 6 }}>
              <Input inputMode="decimal" value={cashAmt} onChange={(e) => setCashAmt(e.target.value.replace(/[^\d.]/g, ''))} placeholder="Leave empty if none" aria-label="Amount taken" style={{ flex: 1 }} />
              <div className="f-chips" style={{ margin: 0 }}>{(['CASH', 'UPI'] as const).map((m) => <Button key={m} type="button" className={`f-chip ${cashMode === m ? 'on' : ''}`} onClick={() => setCashMode(m)}>{m === 'CASH' ? 'Cash' : 'UPI'}</Button>)}</div>
            </div>
          </div>
          {err && <div className="f-err">{err}</div>}
          <div className="f-actions"><Button className="f-btn" onClick={() => setMode(null)}>Back</Button><Button className="f-btn ok" onClick={save}>Save pickup</Button></div>
        </div>
      )}

      {open && !msg && mode === 'failed' && (
        <div className="f-card static">
          <div className="f-chips">{PICKUP_FAIL_REASONS.map((r) => <Button key={r} type="button" className={`f-chip ${reason === r ? 'on' : ''}`} onClick={() => setReason(r)}>{r}</Button>)}</div>
          <Label style={{ marginTop: 10 }}>Reason<Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Or type the reason" /></Label>
          {err && <div className="f-err">{err}</div>}
          <div className="f-actions"><Button className="f-btn" onClick={() => setMode(null)}>Back</Button><Button className="f-btn bad" onClick={save}>Save</Button></div>
        </div>
      )}
    </FieldShell>
  );
}
