'use client';

import { FormEvent, useState } from 'react';
import { Button, Card, ErrorBox, Input, Label, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { api, can, fmt } from '@/lib/api';

/** Staff screen: who from this customer can sign in to the customer portal. */
export default function PortalLogins({ customer, onClose }: { customer: { id: string; code: string; name: string }; onClose: () => void }) {
  const list = useApi<any[]>(`/customers/${customer.id}/portal-users`);
  const [f, setF] = useState({ name: '', email: '', phone: '', password: '' });
  const act = useAction();
  const edit = can('customers:update');

  async function add(e: FormEvent) {
    e.preventDefault();
    const r = await act.run(() => api(`/customers/${customer.id}/portal-users`, { body: { ...f, phone: f.phone || undefined } }));
    if (r) { setF({ name: '', email: '', phone: '', password: '' }); await list.reload(); }
  }
  const patch = async (id: string, body: Record<string, unknown>) => {
    if (await act.run(() => api(`/customers/${customer.id}/portal-users/${id}`, { method: 'PATCH', body }))) await list.reload();
  };
  const reset = (id: string) => {
    const password = window.prompt('New password for this login (at least 10 characters)');
    if (password) void patch(id, { password });
  };

  return (
    <Card>
      <div className="row" style={{ marginBottom: 8 }}>
        <h2 style={{ margin: 0 }}>Portal logins · {customer.code} {customer.name}</h2>
        <div className="spacer" />
        <Button onClick={onClose}>Close</Button>
      </div>
      <ErrorBox error={act.error || list.error} />
      <Table>
        <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Email (login)</TableHead><TableHead>Phone</TableHead><TableHead>Last login</TableHead><TableHead>Active</TableHead><TableHead></TableHead></TableRow></TableHeader>
        <TableBody>
          {list.data?.map((u) => (
            <TableRow key={u.id}>
              <TableCell>{u.name}</TableCell><TableCell>{u.email}</TableCell><TableCell>{u.phone}</TableCell><TableCell>{u.lastLoginAt ? fmt.dateTime(u.lastLoginAt) : 'Never'}</TableCell><TableCell>{u.active ? 'Yes' : 'No'}</TableCell>
              <TableCell>{edit && <div className="row"><Button variant="link" onClick={() => patch(u.id, { active: !u.active })}>{u.active ? 'Disable' : 'Enable'}</Button><Button variant="link" onClick={() => reset(u.id)}>Reset password</Button></div>}</TableCell>
            </TableRow>
          ))}
          {list.data && !list.data.length && <TableRow><TableCell colSpan={6} className="muted">No portal login yet.</TableCell></TableRow>}
        </TableBody>
      </Table>
      {edit && (
        <form className="row" onSubmit={add} style={{ marginTop: 12 }}>
          <Label>Name<Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></Label>
          <Label>Email<Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required /></Label>
          <Label>Phone<Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Label>
          <Label>Password<Input type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required minLength={10} autoComplete="new-password" /></Label>
          <Button variant="primary" type="submit" disabled={act.busy}>Add login</Button>
        </form>
      )}
    </Card>
  );
}
