'use client';

import { useState } from 'react';
import { Button, Card, ErrorBox, Input, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useApi } from '@/components/ui';
import { CHANNEL_LABEL } from '@/lib/alerts';
import { qs } from '@/lib/reports';

const PERIODS = [['today', 'Today'], ['7d', 'Last 7 days'], ['30d', 'Last 30 days'], ['month', 'This month'], ['custom', 'Dates']] as const;

/** ITD notifications dashboard: messages per channel and status, by event and by day. */
export default function AlertDashboard() {
  const [period, setPeriod] = useState<string>('today');
  const [range, setRange] = useState({ from: '', to: '' });
  const ready = period !== 'custom' || (range.from && range.to);
  const d = useApi<any>(ready ? `/notifications/dashboard?${qs({ period, ...(period === 'custom' ? range : {}) })}` : null);
  const max = Math.max(1, ...(d.data?.days ?? []).map((x: any) => x.total));

  return (
    <Card>
      <div className="row" style={{ marginBottom: 10 }}>
        <h2 style={{ margin: 0 }}>Dashboard</h2>
        <div className="seg">
          {PERIODS.map(([k, l]) => <Button key={k} type="button" className={period === k ? 'on' : ''} onClick={() => setPeriod(k)}>{l}</Button>)}
        </div>
        {period === 'custom' && (
          <>
            <Input type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} />
            <Input type="date" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} />
          </>
        )}
        <div className="spacer" />
        {d.data && <span className="muted">{d.data.from === d.data.to ? d.data.from : `${d.data.from} to ${d.data.to}`}</span>}
      </div>
      <ErrorBox error={d.error} />
      {d.data && (
        <>
          <div className="nd-grid">
            {Object.entries(d.data.channels).map(([ch, c]: [string, any]) => (
              <div key={ch} className="nd-card">
                <div className="muted">{CHANNEL_LABEL[ch] ?? ch}</div>
                <div className="nd-total">{c.total}</div>
                <div className="nd-split">
                  <span>Sent <b>{c.SENT}</b></span><span>Queued <b>{c.QUEUED}</b></span><span className={c.FAILED ? 'neg' : ''}>Failed <b>{c.FAILED}</b></span><span>Skipped <b>{c.SKIPPED}</b></span>
                </div>
              </div>
            ))}
          </div>
          {d.data.days.length > 1 && (
            <div title="Messages per day">
              <div className="nd-bars">{d.data.days.map((x: any) => <span key={x.date} title={`${x.date}: ${x.total}`} style={{ height: `${(x.total / max) * 100}%` }} />)}</div>
            </div>
          )}
          {d.data.events.length > 0 && (
            <Table className="dense" style={{ marginTop: 10 }}>
              <TableHeader><TableRow><TableHead>Event</TableHead><TableHead className="r">Email</TableHead><TableHead className="r">SMS</TableHead><TableHead className="r">WhatsApp</TableHead><TableHead className="r">Total</TableHead></TableRow></TableHeader>
              <TableBody>{d.data.events.map((e: any) => <TableRow key={e.event}><TableCell>{e.label}</TableCell><TableCell className="r">{e.EMAIL}</TableCell><TableCell className="r">{e.SMS}</TableCell><TableCell className="r">{e.WHATSAPP}</TableCell><TableCell className="r"><b>{e.total}</b></TableCell></TableRow>)}</TableBody>
            </Table>
          )}
          {!d.data.events.length && <p className="muted" style={{ margin: 0 }}>No messages in this period.</p>}
        </>
      )}
    </Card>
  );
}
