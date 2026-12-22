'use client';

import { useState } from 'react';
import PermissionMatrix, { Catalog } from '@/components/PermissionMatrix';
import Shell from '@/components/Shell';
import UsersTabs from '@/components/UsersTabs';
import { Button, Card, ErrorBox, Input, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { api, can } from '@/lib/api';

/** Roles with the same Create / Update / View / Delete / History / Export / Import matrix as ITD. */
export default function Roles() {
  const roles = useApi<any[]>('/roles');
  const catalog = useApi<Catalog>('/auth/permissions');
  const act = useAction();
  const [sel, setSel] = useState<any | null>(null);
  const [list, setList] = useState<string[]>([]);
  const [msg, setMsg] = useState('');
  const [newName, setNewName] = useState('');
  const open = (r: any) => { setSel(r); setList(r.permissions); setMsg(''); };
  const save = async () => {
    const r = await act.run(() => api<any>(`/roles/${sel.id}`, { method: 'PATCH', body: { permissions: list } }));
    if (r) { setMsg('Saved. Users of this role get it on their next page load.'); await roles.reload(); setSel(r); }
  };
  const create = async () => {
    const r = await act.run(() => api<any>('/roles', { body: { name: newName, permissions: [] } }));
    if (r) { setNewName(''); await roles.reload(); open(r); }
  };

  return (
    <Shell title="Roles & rights">
      <h1>Users & roles</h1>
      <UsersTabs />
      <ErrorBox error={act.error || roles.error} />
      <div className="fr" style={{ gridTemplateColumns: '260px 1fr' }}>
        <Card>
          <Table className="dense">
            <TableHeader><TableRow><TableHead>Role</TableHead><TableHead className="r">Users</TableHead></TableRow></TableHeader>
            <TableBody>{roles.data?.map((r) => <TableRow key={r.id} className={sel?.id === r.id ? 'sel' : ''} onClick={() => open(r)} style={{ cursor: 'pointer' }}><TableCell>{r.name}</TableCell><TableCell className="r">{r._count.users}</TableCell></TableRow>)}</TableBody>
          </Table>
          {can('roles:create') && <div className="row" style={{ marginTop: 10 }}><Input placeholder="New role name" value={newName} onChange={(e) => setNewName(e.target.value)} style={{ flex: 1 }} /><Button disabled={!newName.trim()} onClick={create}>Add</Button></div>}
        </Card>
        <Card style={{ minWidth: 0 }}>
          {!sel && <span className="muted">Pick a role to see or change its rights.</span>}
          {sel && catalog.data && (
            <>
              <div className="row" style={{ marginBottom: 8 }}><h2 style={{ margin: 0 }}>{sel.name}</h2>{sel.description && <span className="muted">{sel.description}</span>}<div className="spacer" />{msg && <span className="ok">{msg}</span>}
                {can('roles:update') && sel.name !== 'Superadmin' && <Button variant="primary" disabled={act.busy} onClick={save}>Save rights</Button>}</div>
              <PermissionMatrix catalog={catalog.data} base={list} mode="role" disabled={!can('roles:update') || sel.name === 'Superadmin'} onChange={(v) => setList(v.list ?? list)} />
            </>
          )}
        </Card>
      </div>
    </Shell>
  );
}
