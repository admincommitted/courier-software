'use client';

import { FormEvent, ReactNode, useState } from 'react';
import Shell from '@/components/Shell';
import { Badge, Button, Card, ErrorBox, Input, Label, NativeSelect, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { api, can, fmt } from '@/lib/api';

export type EntryField = {
  key: string; label: string; type?: 'text' | 'number' | 'date' | 'select'; required?: boolean;
  options?: { value: string; label: string }[]; default?: string;
};
export type EntryCol = { label: string; value: (r: any) => ReactNode; num?: boolean };

/**
 * List + add form + cancel for a simple accounts entry (bank transfer, refund,
 * opening balance, vendor note). Cancel asks for a reason.
 */
export default function EntryPage(props: {
  title: string; path: string; listPath?: string; perm: string; fields: EntryField[]; cols: EntryCol[];
  toBody?: (f: Record<string, string>) => Record<string, unknown>; extra?: ReactNode; hint?: string;
}) {
  const list = useApi<any[]>(props.listPath ?? props.path);
  const act = useAction();
  const blank = () => Object.fromEntries(props.fields.map((x) => [x.key, x.default ?? (x.type === 'date' ? new Date().toISOString().slice(0, 10) : '')]));
  const [f, setF] = useState<Record<string, string> | null>(null);
  const [status, setStatus] = useState('ACTIVE');

  async function save(e: FormEvent) {
    e.preventDefault();
    const body: Record<string, unknown> = {};
    for (const x of props.fields) {
      const v = f![x.key];
      if (v === '' || v === undefined) continue;
      body[x.key] = x.type === 'number' ? Number(v) : v;
    }
    if (await act.run(() => api(props.path, { body: props.toBody ? props.toBody(f!) : body }))) {
      setF(null);
      await list.reload();
    }
  }
  async function cancel(id: string) {
    const reason = prompt('Reason for cancelling');
    if (!reason) return;
    if (await act.run(() => api(`${props.path}/${id}/cancel`, { body: { reason } }))) await list.reload();
  }
  const rows = (list.data ?? []).filter((r) => !status || r.status === status);

  return (
    <Shell title={props.title}>
      <div className="row" style={{ marginBottom: 8 }}>
        <h1 style={{ margin: 0 }}>{props.title}</h1>
        {props.hint && <span className="muted">{props.hint}</span>}
        <div className="spacer" />
        {can(`${props.perm}:create`) && <Button variant="primary" onClick={() => setF(blank())}>New</Button>}
      </div>
      <ErrorBox error={act.error || list.error} />
      {props.extra}
      {f && (
        <form className="panel" onSubmit={save}>
          <div className="grid4">
            {props.fields.map((x) => (
              <Label key={x.key}>{x.label}{x.required && ' *'}
                {x.type === 'select' ? (
                  <NativeSelect required={x.required} value={f[x.key]} onChange={(e) => setF({ ...f, [x.key]: e.target.value })}>
                    {!x.default && <option value="">—</option>}
                    {x.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </NativeSelect>
                ) : (
                  <Input type={x.type ?? 'text'} step={x.type === 'number' ? '0.01' : undefined} required={x.required} value={f[x.key]} onChange={(e) => setF({ ...f, [x.key]: e.target.value })} />
                )}
              </Label>
            ))}
          </div>
          <div className="row" style={{ marginTop: 8 }}>
            <div className="spacer" />
            <Button type="button" onClick={() => setF(null)}>Cancel</Button>
            <Button variant="primary" type="submit" disabled={act.busy}>Save</Button>
          </div>
        </form>
      )}
      <Card>
        <div className="row" style={{ marginBottom: 8 }}>
          <NativeSelect value={status} onChange={(e) => setStatus(e.target.value)}><option value="ACTIVE">Active</option><option value="CANCELLED">Cancelled</option><option value="">All</option></NativeSelect>
          <span className="muted">{rows.length} entries</span>
        </div>
        <div className="table-scroll">
          <Table>
            <TableHeader><TableRow>{props.cols.map((c) => <TableHead key={c.label} className={c.num ? 'num' : ''}>{c.label}</TableHead>)}<TableHead>Status</TableHead><TableHead /></TableRow></TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id}>
                  {props.cols.map((c) => <TableCell key={c.label} className={c.num ? 'num' : ''}>{c.value(r)}</TableCell>)}
                  <TableCell><Badge value={r.status} /></TableCell>
                  <TableCell>{r.status === 'ACTIVE' && can(`${props.perm}:delete`) && <Button variant="link-danger" onClick={() => cancel(r.id)}>Cancel</Button>}</TableCell>
                </TableRow>
              ))}
              {list.data && !rows.length && <TableRow><TableCell colSpan={props.cols.length + 2} className="muted">Nothing here yet.</TableCell></TableRow>}
            </TableBody>
          </Table>
        </div>
      </Card>
    </Shell>
  );
}

export const money = (v: unknown) => fmt.money(v);
export const date = (v: unknown) => fmt.date(v);
