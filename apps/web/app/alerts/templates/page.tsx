'use client';

import Link from 'next/link';
import { Fragment, useState } from 'react';
import Shell from '@/components/Shell';
import { Button, ButtonLink, Card, ErrorBox, Input, Label, Table, TableBody, TableCell, TableRow, Textarea, useAction, useApi } from '@/components/ui';
import { api, can } from '@/lib/api';
import { CHANNEL_LABEL, RECIPIENT_LABEL } from '@/lib/alerts';

function Editor({ t, vars, onSaved, onClose }: { t: any; vars: string[]; onSaved: (t: any) => void; onClose: () => void }) {
  const [f, setF] = useState({ subject: t.subject ?? '', body: t.body, providerTemplateId: t.providerTemplateId ?? '' });
  const [to, setTo] = useState('');
  const [sent, setSent] = useState<string | null>(null);
  const act = useAction();
  const insert = (v: string) => setF({ ...f, body: `${f.body}{{${v}}}` });
  async function save() {
    const r = await act.run(() => api(`/notifications/templates/${t.id}`, { method: 'PATCH', body: { body: f.body, providerTemplateId: f.providerTemplateId, ...(t.channel === 'EMAIL' ? { subject: f.subject } : {}) } }));
    if (r) onSaved(r);
  }
  async function test() {
    setSent(null);
    const r = await act.run(() => api(`/notifications/templates/${t.id}/test`, { body: { to } }));
    if (r) setSent(r.testMode ? 'Recorded in test mode (not actually sent).' : 'Sent.');
  }
  return (
    <Card style={{ background: '#f8fbfd', margin: '6px 0 10px' }}>
      <ErrorBox error={act.error} />
      {t.channel === 'EMAIL' && <Label>Subject<Input value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} /></Label>}
      <Label style={{ marginTop: 8 }}>Message<Textarea rows={t.channel === 'EMAIL' ? 7 : 3} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></Label>
      <div className="muted" style={{ fontSize: 12, margin: '6px 0' }}>
        Insert: {vars.map((v) => <Button key={v} type="button" className="chip" onClick={() => insert(v)}>{`{{${v}}}`}</Button>)}
        {t.channel !== 'EMAIL' && <span> · {f.body.length} characters</span>}
      </div>
      {t.channel !== 'EMAIL' && (
        <Label>{t.channel === 'SMS' ? 'MSG91 / DLT template id' : 'Approved WhatsApp template name'}
          <Input value={f.providerTemplateId} onChange={(e) => setF({ ...f, providerTemplateId: e.target.value })} placeholder="Required before real sending" />
          <span className="muted" style={{ fontSize: 12 }}>The approved template must have the same variables in the same order as this message.</span>
        </Label>
      )}
      <div className="row" style={{ marginTop: 10 }}>
        <Input placeholder={t.channel === 'EMAIL' ? 'Send a test to email' : 'Send a test to mobile'} value={to} onChange={(e) => setTo(e.target.value)} style={{ width: 220 }} />
        <Button type="button" disabled={act.busy || !to} onClick={test}>Send test</Button>
        {sent && <span className="muted">{sent}</span>}
        <div className="spacer" />
        <Button type="button" onClick={onClose}>Close</Button>
        <Button variant="primary" disabled={act.busy} onClick={save}>Save</Button>
      </div>
    </Card>
  );
}

export default function AlertTemplates() {
  const { data, error, setData } = useApi<any>('/notifications/templates');
  const status = useApi<any>('/notifications/status');
  const [open, setOpen] = useState<string | null>(null);
  const act = useAction();
  const edit = can('notifications:update');
  const replace = (t: any) => setData({ ...data, templates: data.templates.map((x: any) => (x.id === t.id ? t : x)) });
  const chOn = (c: string) => status.data?.channels.find((x: any) => x.channel === c)?.on;

  return (
    <Shell title="Alert templates">
      <div className="row" style={{ marginBottom: 12 }}>
        <h1 style={{ margin: 0 }}>Message templates</h1>
        <div className="spacer" />
        <ButtonLink href="/alerts" look="btn">Alert log</ButtonLink>
      </div>
      <p className="muted" style={{ marginTop: 0 }}>Switch on the alerts you want. SMS needs a DLT-approved template and WhatsApp an approved template before real sending; email works as soon as the mail server is set up.</p>
      <ErrorBox error={error || act.error} />
      {data && Object.entries(data.events).map(([event, e]: [string, any]) => (
        <Card key={event}>
          <h2>{e.label}</h2>
          <Table>
            <TableBody>
              {data.templates.filter((t: any) => t.event === event).map((t: any) => (
                <Fragment key={t.id}>
                  <TableRow key={t.id}>
                    <TableCell style={{ width: 150 }}>
                      <Label style={{ flexDirection: 'row', alignItems: 'center', gap: 8, color: 'var(--text)' }}>
                        <Input type="checkbox" checked={t.active} disabled={!edit || act.busy} onChange={(ev) => act.run(async () => replace(await api(`/notifications/templates/${t.id}`, { method: 'PATCH', body: { active: ev.target.checked } })))} />
                        <b>{CHANNEL_LABEL[t.channel]}</b>
                      </Label>
                      {!chOn(t.channel) && <span className="muted" style={{ fontSize: 11 }}>channel off on server</span>}
                    </TableCell>
                    <TableCell style={{ width: 110 }}>to {RECIPIENT_LABEL[t.recipient]}</TableCell>
                    <TableCell className="muted" style={{ whiteSpace: 'pre-wrap' }}>{t.subject ? <b style={{ color: 'var(--text)' }}>{t.subject}<br /></b> : null}{t.body.length > 180 ? t.body.slice(0, 180) + '…' : t.body}</TableCell>
                    <TableCell style={{ width: 70 }}>{edit && <Button variant="link" onClick={() => setOpen(open === t.id ? null : t.id)}>{open === t.id ? 'Close' : 'Edit'}</Button>}</TableCell>
                  </TableRow>
                  {open === t.id && <TableRow key={t.id + '-e'}><TableCell colSpan={4}><Editor t={t} vars={e.vars} onSaved={(x) => { replace(x); setOpen(null); }} onClose={() => setOpen(null)} /></TableCell></TableRow>}
                </Fragment>
              ))}
            </TableBody>
          </Table>
        </Card>
      ))}
    </Shell>
  );
}
