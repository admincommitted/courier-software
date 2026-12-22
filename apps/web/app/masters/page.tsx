'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { FormEvent, Suspense, useEffect, useMemo, useState } from 'react';
import HistoryButton from '@/components/History';
import Shell from '@/components/Shell';
import { Badge, Button, Card, ErrorBox, Input, Label, NativeSelect, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, Textarea, useAction, useApi } from '@/components/ui';
import { api, can, openFile } from '@/lib/api';

type Field = { key: string; label: string; kind: string; required?: boolean; options?: string[]; ref?: string; list?: boolean; hint?: string };
type MType = { type: string; label: string; group: string; code?: 'required' | 'optional' | 'none'; codeLabel?: string; nameLabel?: string; fields: Field[]; hint?: string };
type Rec = { id: string; code: string | null; name: string; active: boolean; data: Record<string, any>; updatedAt: string };
type Page = { total: number; page: number; pageSize: number; items: Rec[]; refs: Record<string, string> };
type Opt = { id: string; code: string | null; name: string };

const PAGE = 50;
const LINKS = ['ref', 'hub', 'customer', 'service', 'vendor', 'zone', 'charge'];
/** Where a linked field gets its choices. */
const SOURCE: Record<string, string> = { hub: '/hubs', customer: '/customers?pageSize=500&active=true', service: '/services', vendor: '/vendors', zone: '/zones', charge: '/charge-master' };
const optLabel = (o: Opt) => (o.code ? `${o.code} · ${o.name}` : o.name);
const pretty = (s: string) => (s.length <= 4 ? s : s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, ' '));

/** ITD "Master" menu: the small masters (product, mode, forwarder, country, state, ticket type ...) on one screen. */
function Masters() {
  const sp = useSearchParams();
  const router = useRouter();
  const types = useApi<MType[]>('/masters/types');
  const [filter, setFilter] = useState('');
  const current = sp.get('type') ?? 'product';
  const def = types.data?.find((t) => t.type === current);

  const groups = useMemo(() => {
    const out: Record<string, MType[]> = {};
    for (const t of types.data ?? []) if (!filter || t.label.toLowerCase().includes(filter.toLowerCase())) (out[t.group] ??= []).push(t);
    return out;
  }, [types.data, filter]);

  return (
    <Shell title="Masters">
      <div className="masters">
        <aside className="panel masters-nav">
          <Input placeholder="Find a master" value={filter} onChange={(e) => setFilter(e.target.value)} />
          {Object.entries(groups).map(([g, list]) => (
            <div key={g}>
              <div className="masters-group">{g}</div>
              {list.map((t) => (
                <Button key={t.type} variant="link" className={t.type === current ? 'on' : ''} onClick={() => router.replace(`/masters?type=${t.type}`)}>{t.label}</Button>
              ))}
            </div>
          ))}
        </aside>
        <section>
          <ErrorBox error={types.error} />
          {def ? <MasterScreen key={def.type} def={def} /> : types.data && <p className="muted">Unknown master.</p>}
        </section>
      </div>
    </Shell>
  );
}

function MasterScreen({ def }: { def: MType }) {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE), ...(q ? { q } : {}), ...(status ? { active: status } : {}) });
  const list = useApi<Page>(`/masters/${def.type}?${params}`);
  const act = useAction();
  const [editing, setEditing] = useState<Rec | 'new' | null>(null);
  const [importRes, setImportRes] = useState<any>(null);
  const codeMode = def.code ?? 'required';
  const listCols = def.fields.filter((f) => f.list);

  useEffect(() => setPage(1), [q, status]);

  async function importCsv(file: File) {
    const csv = await file.text();
    const r = await act.run(() => api(`/masters/${def.type}/import`, { body: { csv } }));
    if (r) {
      setImportRes(r);
      await list.reload();
    }
  }
  async function remove(r: Rec) {
    if (!confirm(`Delete ${r.name}?`)) return;
    if (await act.run(() => api(`/masters/${def.type}/${r.id}`, { method: 'DELETE' }))) await list.reload();
  }

  const show = (r: Rec, f: Field) => {
    const v = r.data?.[f.key];
    if (v === undefined || v === null || v === '') return '';
    if (LINKS.includes(f.kind)) return list.data?.refs[v] ?? '?';
    if (Array.isArray(v)) return v.length > 6 ? `${v.slice(0, 6).join(', ')} +${v.length - 6}` : v.join(', ');
    if (f.kind === 'bool') return v ? 'Yes' : 'No';
    if (f.kind === 'select') return pretty(String(v));
    return String(v);
  };
  const pages = Math.max(1, Math.ceil((list.data?.total ?? 0) / PAGE));

  return (
    <>
      <div className="row" style={{ marginBottom: 8 }}>
        <h1 style={{ margin: 0 }}>{def.label}</h1>
        {def.hint && <span className="muted">{def.hint}</span>}
        <div className="spacer" />
        {can('masters:export') && <Button onClick={() => openFile(`/masters/${def.type}/export.csv`, `master-${def.type}.csv`)}>Export</Button>}
        {can('masters:import') && (
          <Label className="button">Import<Input type="file" accept=".csv,text/csv" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) importCsv(f); }} /></Label>
        )}
        {can('masters:create') && <Button variant="primary" onClick={() => setEditing('new')}>New {def.label.toLowerCase()}</Button>}
      </div>
      <ErrorBox error={act.error || list.error} />
      {importRes && (
        <Card>
          Import: {importRes.created} added, {importRes.updated} updated{importRes.errors.length ? `, ${importRes.errors.length} rows with errors` : ''}.
          {importRes.errors.slice(0, 5).map((e: any) => <div key={e.row} className="neg">Row {e.row}: {e.error}</div>)}
          <p className="muted" style={{ marginBottom: 0 }}>CSV columns: {[...(codeMode === 'none' ? [] : ['code']), 'name', ...def.fields.map((f) => f.key), 'active'].join(', ')}. Rows with an existing code are updated.</p>
        </Card>
      )}
      {editing && <RecordForm def={def} rec={editing === 'new' ? null : editing} onDone={async (saved) => { setEditing(null); if (saved) await list.reload(); }} />}
      <Card>
        <div className="row" style={{ marginBottom: 8 }}>
          <Input placeholder={codeMode === 'none' ? 'Search name' : 'Search code or name'} value={q} onChange={(e) => setQ(e.target.value)} style={{ width: 220 }} />
          <NativeSelect value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All</option><option value="true">Active</option><option value="false">Inactive</option></NativeSelect>
          <span className="muted">{list.data?.total ?? 0} records</span>
          <div className="spacer" />
          {pages > 1 && (
            <>
              <Button disabled={page <= 1} onClick={() => setPage(page - 1)}>‹</Button>
              <span className="muted">{page} / {pages}</span>
              <Button disabled={page >= pages} onClick={() => setPage(page + 1)}>›</Button>
            </>
          )}
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              {codeMode !== 'none' && <TableHead>{def.codeLabel ?? 'Code'}</TableHead>}
              <TableHead>{def.nameLabel ?? 'Name'}</TableHead>
              {listCols.map((f) => <TableHead key={f.key}>{f.label}</TableHead>)}
              <TableHead>Status</TableHead><TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {(list.data?.items ?? []).map((r) => (
              <TableRow key={r.id}>
                {codeMode !== 'none' && <TableCell><b>{r.code ?? ''}</b></TableCell>}
                <TableCell>{r.name}</TableCell>
                {listCols.map((f) => <TableCell key={f.key}>{show(r, f)}</TableCell>)}
                <TableCell>{r.active ? <Badge value="DELIVERED">Active</Badge> : <Badge value="">Inactive</Badge>}</TableCell>
                <TableCell className="nowrap">
                  {can('masters:update') && <Button variant="link" onClick={() => setEditing(r)}>Edit</Button>}
                  {can('masters:delete') && <Button variant="link-danger" onClick={() => remove(r)}>Delete</Button>}
                  <HistoryButton entity={`master:${def.type}`} id={r.id} title={`${def.label ?? def.type} ${r.code ?? r.name}`} />
                </TableCell>
              </TableRow>
            ))}
            {list.data && !list.data.items.length && <TableRow><TableCell colSpan={listCols.length + 4} className="muted">No records yet.</TableCell></TableRow>}
          </TableBody>
        </Table>
      </Card>
    </>
  );
}

function RecordForm({ def, rec, onDone }: { def: MType; rec: Rec | null; onDone: (saved: boolean) => void }) {
  const codeMode = def.code ?? 'required';
  const [code, setCode] = useState(rec?.code ?? '');
  const [name, setName] = useState(rec?.name ?? '');
  const [active, setActive] = useState(rec?.active ?? true);
  const [data, setData] = useState<Record<string, any>>(rec?.data ?? {});
  const act = useAction();
  const set = (k: string, v: unknown) => setData((d) => ({ ...d, [k]: v }));

  async function save(e: FormEvent) {
    e.preventDefault();
    const clean: Record<string, unknown> = {};
    for (const f of def.fields) clean[f.key] = data[f.key] === '' ? null : data[f.key];
    const body = { ...(codeMode === 'none' ? {} : { code: code || null }), name, active, data: clean };
    const ok = await act.run(() => api(rec ? `/masters/${def.type}/${rec.id}` : `/masters/${def.type}`, { method: rec ? 'PATCH' : 'POST', body }));
    if (ok) onDone(true);
  }

  const plain = def.fields.filter((f) => f.kind !== 'bool' && f.kind !== 'textarea');
  const checks = def.fields.filter((f) => f.kind === 'bool');
  const areas = def.fields.filter((f) => f.kind === 'textarea');

  return (
    <form className="panel tab-form" onSubmit={save}>
      <h2>{rec ? `Edit ${def.label.toLowerCase()}` : `New ${def.label.toLowerCase()}`}</h2>
      <ErrorBox error={act.error} />
      <div className="grid4">
        {codeMode !== 'none' && (
          <Label>{def.codeLabel ?? 'Code'}{codeMode === 'required' && ' *'}<Input required={codeMode === 'required'} maxLength={60} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} /></Label>
        )}
        <Label>{def.nameLabel ?? 'Name'} *<Input required maxLength={300} value={name} onChange={(e) => setName(e.target.value)} /></Label>
        {plain.map((f) => <FieldInput key={f.key} f={f} value={data[f.key]} onChange={(v) => set(f.key, v)} />)}
      </div>
      {areas.map((f) => (
        <Label key={f.key} style={{ marginTop: 8 }}>{f.label}{f.required && ' *'}<Textarea rows={2} required={f.required} value={data[f.key] ?? ''} onChange={(e) => set(f.key, e.target.value)} /></Label>
      ))}
      <div className="row" style={{ marginTop: 8 }}>
        {checks.map((f) => (
          <Label key={f.key} className="check"><Input type="checkbox" checked={!!data[f.key]} onChange={(e) => set(f.key, e.target.checked)} />{f.label}</Label>
        ))}
        <Label className="check"><Input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />Active</Label>
        <div className="spacer" />
        <Button type="button" onClick={() => onDone(false)}>Cancel</Button>
        <Button type="submit" variant="primary" disabled={act.busy}>Save</Button>
      </div>
    </form>
  );
}

function FieldInput({ f, value, onChange }: { f: Field; value: any; onChange: (v: unknown) => void }) {
  const label = `${f.label}${f.required ? ' *' : ''}`;
  if (f.kind === 'select') {
    return (
      <Label>{label}
        <NativeSelect required={f.required} value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
          <option value="">—</option>
          {f.options?.map((o) => <option key={o} value={o}>{pretty(o)}</option>)}
        </NativeSelect>
      </Label>
    );
  }
  if (LINKS.includes(f.kind)) return <RefSelect f={f} label={label} value={value} onChange={onChange} />;
  if (f.kind === 'list') {
    return <Label>{label}<Input placeholder="comma separated" value={Array.isArray(value) ? value.join(', ') : value ?? ''} onChange={(e) => onChange(e.target.value)} /></Label>;
  }
  const type = f.kind === 'number' ? 'number' : f.kind === 'date' ? 'date' : f.kind === 'email' ? 'email' : 'text';
  return <Label title={f.hint}>{label}<Input type={type} step={f.kind === 'number' ? 'any' : undefined} required={f.required} placeholder={f.hint} value={value ?? ''} onChange={(e) => onChange(e.target.value)} /></Label>;
}

function RefSelect({ f, label, value, onChange }: { f: Field; label: string; value: any; onChange: (v: unknown) => void }) {
  const res = useApi<Opt[] | { items: Opt[] }>(SOURCE[f.kind] ?? `/masters/${f.ref}/options`);
  const opts = { data: Array.isArray(res.data) ? res.data : res.data?.items ?? null };
  return (
    <Label>{label}
      <NativeSelect required={f.required} value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
        <option value="">—</option>
        {(opts.data ?? []).map((o) => <option key={o.id} value={o.id}>{optLabel(o)}</option>)}
      </NativeSelect>
    </Label>
  );
}

export default function Page() {
  return <Suspense><Masters /></Suspense>;
}
