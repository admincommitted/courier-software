'use client';

import Link from 'next/link';
import { useState } from 'react';
import HistoryButton from '@/components/History';
import Shell from '@/components/Shell';
import UsersTabs from '@/components/UsersTabs';
import { Badge, Button, ButtonLink, Card, ErrorBox, Input, Label, NativeSelect, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { api, can, fmt, openFile } from '@/lib/api';
import { qs } from '@/lib/reports';

/** ITD Users > All Users: filters, login / logout, export, export permissions. */
export default function Users() {
  const [f, setF] = useState({ q: '', roleId: '', hubId: '', status: '', staff: 'staff' });
  const query = qs(f);
  const users = useApi<any[]>(`/users?${query}`);
  const roles = useApi<any[]>('/roles');
  const hubs = useApi<any[]>('/hubs');
  const act = useAction();
  const hubCode = (id: string) => hubs.data?.find((x) => x.id === id)?.code ?? '';

  return (
    <Shell title="Users">
      <h1>Users & roles</h1>
      <UsersTabs />
      <ErrorBox error={act.error || users.error} />
      <Card className="row compact">
        <Label>Search<Input value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder="Name, email, phone" /></Label>
        <Label>Role<NativeSelect value={f.roleId} onChange={(e) => setF({ ...f, roleId: e.target.value })}><option value="">All</option>{roles.data?.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</NativeSelect></Label>
        <Label>Hub<NativeSelect value={f.hubId} onChange={(e) => setF({ ...f, hubId: e.target.value })}><option value="">All</option>{hubs.data?.map((h) => <option key={h.id} value={h.id}>{h.code}</option>)}</NativeSelect></Label>
        <Label>Status<NativeSelect value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}><option value="">All</option><option value="active">Active</option><option value="inactive">Inactive</option><option value="leave">On leave</option></NativeSelect></Label>
        <Label>Type<NativeSelect value={f.staff} onChange={(e) => setF({ ...f, staff: e.target.value })}><option value="">All</option><option value="staff">Staff</option><option value="portal">Customer portal</option></NativeSelect></Label>
        <div className="spacer" />
        {can('users:export') && <><Button onClick={() => act.run(() => openFile(`/users/export.csv?${query}`, 'users.csv'))}>Export</Button><Button onClick={() => act.run(() => openFile(`/users/permissions.csv?${query}`, 'user-permissions.csv'))}>Export permissions</Button></>}
        {can('users:create') && <ButtonLink variant="primary" href="/users/form">+ New user</ButtonLink>}
      </Card>
      <Card>
        <div className="table-scroll">
          <Table className="dense">
            <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Email</TableHead><TableHead>Phone</TableHead><TableHead>Role</TableHead><TableHead>Hubs</TableHead><TableHead>Books</TableHead><TableHead>Valid till</TableHead><TableHead>Last login</TableHead><TableHead>Last logout</TableHead><TableHead>KYC</TableHead><TableHead>Status</TableHead><TableHead></TableHead></TableRow></TableHeader>
            <TableBody>
              {users.data?.map((u) => (
                <TableRow key={u.id}>
                  <TableCell><Link href={`/users/form?id=${u.id}`}>{u.name}</Link>{(u.extraPermissions.length > 0 || u.deniedPermissions.length > 0) && <span className="muted" title="Rights changed for this user"> *</span>}</TableCell>
                  <TableCell>{u.email}</TableCell><TableCell>{u.phone ?? ''}</TableCell><TableCell>{u.role.name}</TableCell>
                  <TableCell>{u.hubs.map((h: any) => hubCode(h.hubId)).join(', ') || 'All'}</TableCell><TableCell>{u.awbServiceTypes.join(', ') || 'All'}</TableCell>
                  <TableCell>{fmt.date(u.validTill)}</TableCell><TableCell>{fmt.dateTime(u.lastLoginAt)}</TableCell><TableCell>{fmt.dateTime(u.lastLogoutAt)}</TableCell>
                  <TableCell>{u.kycType ? `${u.kycType}${u.hasKycDoc ? ' ✓' : ''}` : ''}</TableCell>
                  <TableCell>{!u.active ? <Badge value="INACTIVE" /> : u.onLeave ? <Badge value="ON_LEAVE" /> : <Badge value="ACTIVE" />}</TableCell>
                  <TableCell>{can('users:update') && <Button variant="link" onClick={() => act.run(async () => { await api(`/users/${u.id}`, { method: 'PATCH', body: { active: !u.active } }); await users.reload(); })}>{u.active ? 'Disable' : 'Enable'}</Button>}<HistoryButton entity="user" id={u.id} title={u.name} /></TableCell>
                </TableRow>
              ))}
              {users.data && !users.data.length && <TableRow><TableCell colSpan={12} className="muted">No users match.</TableCell></TableRow>}
            </TableBody>
          </Table>
        </div>
      </Card>
    </Shell>
  );
}
