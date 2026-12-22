'use client';

import { useState } from 'react';
import { Alert, Button, Card, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useApi } from '@/components/ui';
import { can, fmt } from '@/lib/api';

export type AuditRow = {
  id: string; at: string; by: string; entity: string; entityLabel: string; entityId: string; record: string; action: string;
  changes: { field: string; from: unknown; to: unknown }[];
  created: Record<string, unknown> | null; deleted: Record<string, unknown> | null; details: Record<string, unknown> | null;
};

const ACTIONS: Record<string, string> = {
  create: 'Created', update: 'Edited', delete: 'Deleted', settings: 'Settings changed', switches: 'Switches changed', 'api-mapping': 'API mapping changed',
  form_main: 'Main details changed', cancel: 'Cancelled', hold: 'Put on hold', unhold: 'Hold released', sales_billing: 'Sales billing changed',
};
export const actionLabel = (a: string) => ACTIONS[a] ?? (a.startsWith('form_') ? `${a.slice(5).replace(/_/g, ' ')} changed` : a.replace(/[_-]/g, ' '));

/** "settings.gstNo" -> "Settings › Gst no" */
const fieldLabel = (f: string) =>
  f.split('.').map((p) => p.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase())).join(' › ');

function show(v: unknown): string {
  if (v === null || v === undefined || v === '') return '–';
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v)) return fmt.dateTime(v);
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

const brief = (o: Record<string, unknown>) =>
  Object.entries(o).filter(([k, v]) => v !== null && v !== '' && typeof v !== 'object' && !/id$/i.test(k)).slice(0, 8).map(([k, v]) => `${fieldLabel(k)}: ${show(v)}`).join(' · ');

/** What one log row changed: field old -> new, or the created / deleted record. */
export function ChangeList({ r }: { r: Pick<AuditRow, 'changes' | 'created' | 'deleted' | 'details'> }) {
  if (r.changes.length) {
    return (
      <Table className="changes">
        <TableBody>
          {r.changes.map((c) => (
            <TableRow key={c.field}><TableCell className="f">{fieldLabel(c.field)}</TableCell><TableCell className="old">{show(c.from)}</TableCell><TableCell className="arrow">→</TableCell><TableCell className="new">{show(c.to)}</TableCell></TableRow>
          ))}
        </TableBody>
      </Table>
    );
  }
  if (r.deleted) return <span className="muted">Deleted record: {brief(r.deleted)}</span>;
  if (r.created) return <span className="muted">{brief(r.created)}</span>;
  if (r.details) return <span className="muted">{brief(r.details)}</span>;
  return <span className="muted">–</span>;
}

/** Table of log rows, newest first. */
export function HistoryTable({ rows, showRecord = false }: { rows: AuditRow[]; showRecord?: boolean }) {
  return (
    <Table className="history">
      <TableHeader><TableRow><TableHead style={{ width: 140 }}>When</TableHead><TableHead style={{ width: 130 }}>By</TableHead>{showRecord && <TableHead>Record</TableHead>}<TableHead style={{ width: 140 }}>Action</TableHead><TableHead>Changes (old → new)</TableHead></TableRow></TableHeader>
      <TableBody>
        {rows.map((r) => (
          <TableRow key={r.id}>
            <TableCell className="nowrap">{fmt.dateTime(r.at)}</TableCell>
            <TableCell>{r.by}</TableCell>
            {showRecord && <TableCell><div>{r.record}</div><div className="muted small">{r.entityLabel}</div></TableCell>}
            <TableCell><b>{actionLabel(r.action)}</b></TableCell>
            <TableCell><ChangeList r={r} /></TableCell>
          </TableRow>
        ))}
        {!rows.length && <TableRow><TableCell colSpan={showRecord ? 5 : 4} className="muted">No history yet</TableCell></TableRow>}
      </TableBody>
    </Table>
  );
}

/** Permission module of an entity, matching the API's moduleOf(). */
const MODULE: Record<string, string> = {
  shipment: 'awb', customer: 'customers', vendor: 'vendors', service: 'services', hub: 'hubs', company: 'companies', invoice_series: 'companies',
  zone: 'zones', user: 'users', contract: 'contracts', 'custom-invoice': 'invoice', invoice: 'invoice', manifest: 'manifest',
};
export const canSeeHistory = (entity: string) => can('audit:view') || can(`${entity.startsWith('master:') ? 'masters' : MODULE[entity] ?? '-'}:history`);

/** "History" link that opens one record's change log in a dialog. Hidden without the history right. */
export default function HistoryButton({ entity, id, title, label = 'History' }: { entity: string; id: string; title?: string; label?: string }) {
  const [open, setOpen] = useState(false);
  const { data, error, loading } = useApi<{ rows: AuditRow[]; entityLabel: string }>(open ? `/audit/${encodeURIComponent(entity)}/${id}` : null);
  if (!canSeeHistory(entity)) return null;
  return (
    <>
      <Button type="button" variant="link" onClick={() => setOpen(true)}>{label}</Button>
      {open && (
        <div className="modal-back" onClick={() => setOpen(false)}>
          <Card className="modal" role="dialog" aria-label="History" onClick={(e) => e.stopPropagation()}>
            <div className="row" style={{ marginBottom: 6 }}>
              <h2 style={{ margin: 0 }}>History · {title ?? data?.entityLabel ?? entity}</h2>
              <div className="spacer" />
              <Button type="button" onClick={() => setOpen(false)}>Close</Button>
            </div>
            {error && <Alert variant="error">{error}</Alert>}
            {loading && !data && <p className="muted">Loading…</p>}
            {data && <HistoryTable rows={data.rows} />}
          </Card>
        </div>
      )}
    </>
  );
}
