'use client';
import { Input, Label, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui';

export type Catalog = { modules: string[]; actions: string[]; special: Record<string, string> };

const has = (granted: string[], key: string) => {
  if (granted.includes('*') || granted.includes(key)) return true;
  return granted.includes(`${key.split(':')[0]}:*`);
};
const label = (s: string) => s.replace(/[._]/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

/**
 * ITD permission matrix: one row per module, Create / Update / View / Delete / History / Export / Import,
 * plus the special rights. `base` = what the role gives (wildcards allowed). In "user" mode the
 * ticks change `extra` / `denied` on top of the role; in "role" mode they change the list itself.
 */
export default function PermissionMatrix({ catalog, base, extra = [], denied = [], mode, disabled, onChange }: {
  catalog: Catalog;
  base: string[];
  extra?: string[];
  denied?: string[];
  mode: 'user' | 'role';
  disabled?: boolean;
  onChange: (v: { list?: string[]; extra?: string[]; denied?: string[] }) => void;
}) {
  if (base.includes('*')) return <div className="muted">This role has every right (Superadmin).</div>;
  const fromRole = (k: string) => has(base, k);
  const on = (k: string) => (mode === 'role' ? fromRole(k) : fromRole(k) ? !denied.includes(k) : extra.includes(k));
  const changed = (k: string) => mode === 'user' && (extra.includes(k) || denied.includes(k));
  const expandRole = () => [...catalog.modules.flatMap((m) => catalog.actions.map((a) => `${m}:${a}`)), ...Object.keys(catalog.special)].filter(fromRole);

  const setMany = (keys: string[], value: boolean) => {
    if (mode === 'role') {
      const cur = new Set(expandRole());
      for (const k of keys) value ? cur.add(k) : cur.delete(k);
      onChange({ list: [...cur] });
      return;
    }
    const e = new Set(extra);
    const d = new Set(denied);
    for (const k of keys) {
      if (fromRole(k)) { e.delete(k); value ? d.delete(k) : d.add(k); }
      else { d.delete(k); value ? e.add(k) : e.delete(k); }
    }
    onChange({ extra: [...e], denied: [...d] });
  };
  const all = [...catalog.modules.flatMap((m) => catalog.actions.map((a) => `${m}:${a}`)), ...Object.keys(catalog.special)];

  return (
    <div className="pm">
      <div className="row" style={{ marginBottom: 6 }}>
        <Label className="check-inline"><Input type="checkbox" disabled={disabled} checked={all.every(on)} onChange={(e) => setMany(all, e.target.checked)} />Select all</Label>
        {mode === 'user' && <span className="muted" style={{ fontSize: 12 }}>Ticks come from the role. A cell with a dot is changed for this user only.</span>}
      </div>
      <div className="table-scroll">
        <Table className="dense pm-table">
          <TableHeader><TableRow><TableHead>Module</TableHead><TableHead>All</TableHead>{catalog.actions.map((a) => <TableHead key={a}>{label(a)}</TableHead>)}</TableRow></TableHeader>
          <TableBody>
            {catalog.modules.map((m) => {
              const keys = catalog.actions.map((a) => `${m}:${a}`);
              return (
                <TableRow key={m}>
                  <TableCell>{label(m)}</TableCell>
                  <TableCell><Input type="checkbox" disabled={disabled} checked={keys.every(on)} onChange={(e) => setMany(keys, e.target.checked)} /></TableCell>
                  {keys.map((k) => (
                    <TableCell key={k} className={changed(k) ? 'pm-changed' : ''}><Input type="checkbox" disabled={disabled} checked={on(k)} onChange={(e) => setMany([k], e.target.checked)} title={k} /></TableCell>
                  ))}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      <h3 style={{ fontSize: 13, margin: '12px 0 6px' }}>Special rights</h3>
      <div className="pm-special">
        {Object.entries(catalog.special).map(([k, d]) => (
          <Label key={k} className={`check-inline ${changed(k) ? 'pm-changed' : ''}`} title={k}><Input type="checkbox" disabled={disabled} checked={on(k)} onChange={(e) => setMany([k], e.target.checked)} />{d}</Label>
        ))}
      </div>
    </div>
  );
}
