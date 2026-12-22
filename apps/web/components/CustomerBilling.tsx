'use client';

import { FormEvent, useEffect, useState } from 'react';
import { Button, Card, ErrorBox, Input, Label, NativeSelect, useAction, useApi } from '@/components/ui';
import { api, can, fmt } from '@/lib/api';

const CYCLES: [string, string][] = [['NONE', 'No fixed cycle'], ['WEEKLY', 'Weekly (Mon–Sun)'], ['FORTNIGHTLY', 'Fortnightly (1–15, 16–end)'], ['MONTHLY', 'Monthly']];

type Settings = { invoiceCycle: string; autoInvoice: boolean; seriesId: string | null; agingLimitDays: number; limitAction: string; emailOutstanding: boolean };

/** Staff screen: invoice cycle, auto invoice, credit / aging limits and the weekly outstanding email for one customer. */
export default function CustomerBilling({ customer, onClose }: { customer: { id: string; code: string; name: string }; onClose: () => void }) {
  const s = useApi<Settings & { creditLimit: string; series: { id: string; prefix: string }[]; lastAutoPeriod: string | null }>(`/customers/${customer.id}/billing-settings`);
  const [f, setF] = useState<Settings | null>(null);
  const [saved, setSaved] = useState(false);
  const act = useAction();
  const edit = can('customers:update');
  useEffect(() => {
    if (s.data) {
      const { invoiceCycle, autoInvoice, seriesId, agingLimitDays, limitAction, emailOutstanding } = s.data;
      setF({ invoiceCycle, autoInvoice, seriesId: seriesId ?? null, agingLimitDays, limitAction, emailOutstanding });
    }
  }, [s.data]);
  if (!f) return <Card><ErrorBox error={s.error} />Loading…</Card>;

  async function save(e: FormEvent) {
    e.preventDefault();
    setSaved(false);
    const r = await act.run(() => api(`/customers/${customer.id}/billing-settings`, { method: 'PUT', body: { ...f, seriesId: f!.seriesId || null } }));
    if (r) setSaved(true);
  }
  const check = (k: 'autoInvoice' | 'emailOutstanding', label: string) => (
    <Label style={{ flexDirection: 'row', alignItems: 'center', gap: 6, color: 'var(--text)' }}>
      <Input type="checkbox" disabled={!edit} checked={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.checked })} />{label}
    </Label>
  );

  return (
    <form className="panel" onSubmit={save}>
      <div className="row" style={{ marginBottom: 8 }}>
        <h2 style={{ margin: 0 }}>Billing settings · {customer.code} {customer.name}</h2>
        <div className="spacer" />
        <Button type="button" onClick={onClose}>Close</Button>
      </div>
      <ErrorBox error={act.error || s.error} />
      <h3 className="sub">Invoicing</h3>
      <div className="grid4">
        <Label>Invoice cycle<NativeSelect disabled={!edit} value={f.invoiceCycle} onChange={(e) => setF({ ...f, invoiceCycle: e.target.value, autoInvoice: e.target.value === 'NONE' ? false : f.autoInvoice })}>{CYCLES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</NativeSelect></Label>
        <Label>Invoice series<NativeSelect disabled={!edit} value={f.seriesId ?? ''} onChange={(e) => setF({ ...f, seriesId: e.target.value || null })}><option value="">Company default</option>{s.data?.series.map((x) => <option key={x.id} value={x.id}>{x.prefix}</option>)}</NativeSelect></Label>
        <div style={{ alignSelf: 'end' }}>{check('autoInvoice', 'Raise invoice automatically after each cycle')}</div>
        <div className="muted" style={{ alignSelf: 'end', fontSize: 12 }}>{s.data?.lastAutoPeriod ? `Last auto invoice up to ${fmt.date(s.data.lastAutoPeriod)}` : 'No auto invoice yet'}</div>
      </div>
      <h3 className="sub">Limits</h3>
      <div className="grid4">
        <Label>Credit limit<Input disabled value={Number(s.data?.creditLimit) > 0 ? `₹ ${fmt.money(s.data?.creditLimit)}` : 'No limit'} title="Change it with Edit on the customer" /></Label>
        <Label>Aging limit (days, 0 = off)<Input type="number" min={0} max={365} disabled={!edit} value={f.agingLimitDays} onChange={(e) => setF({ ...f, agingLimitDays: Number(e.target.value) })} /></Label>
        <Label>When a limit is crossed<NativeSelect disabled={!edit} value={f.limitAction} onChange={(e) => setF({ ...f, limitAction: e.target.value })}><option value="BLOCK">Stop the booking</option><option value="HOLD">Book it, but put the AWB on hold</option><option value="CONFIRM">Ask the booking person to confirm</option></NativeSelect></Label>
      </div>
      <h3 className="sub">Statements</h3>
      <div className="row">{check('emailOutstanding', 'Email the outstanding statement every Monday, 10 AM')}</div>
      <p className="muted" style={{ fontSize: 12 }}>Users with credit override (managers) are never stopped by these limits.</p>
      {edit && <div className="row"><div className="spacer" />{saved && <span className="muted">Saved.</span>}<Button variant="primary" type="submit" disabled={act.busy}>Save</Button></div>}
    </form>
  );
}
