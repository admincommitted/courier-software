'use client';

import { FormEvent, useState } from 'react';
import Shell from '@/components/Shell';
import { Badge, Button, Card, ErrorBox, Input, Label, NativeSelect, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { api, can, fmt, session } from '@/lib/api';
import { PRIORITIES } from '@/lib/crm';

const blank = () => ({ title: '', description: '', priority: 'MEDIUM', dueAt: '', assignedToId: '' });

export default function Tasks() {
  const [view, setView] = useState<'mine' | 'given' | 'all'>('mine');
  const qs = view === 'mine' ? 'mine=true' : view === 'given' ? 'createdByMe=true' : '';
  const [showDone, setShowDone] = useState(false);
  const list = useApi<any[]>(`/tasks?${qs}${showDone ? '' : '&status=TODO,IN_PROGRESS'}`);
  const staff = useApi<any[]>('/staff');
  const [f, setF] = useState(blank());
  const act = useAction();
  const me = session.user()?.id;

  async function save(e: FormEvent) {
    e.preventDefault();
    const body = { ...f, dueAt: f.dueAt ? new Date(f.dueAt).toISOString() : undefined, assignedToId: f.assignedToId || undefined, description: f.description || undefined };
    if (await act.run(() => api('/tasks', { body }))) { setF(blank()); void list.reload(); }
  }
  const setStatus = async (id: string, status: string) => { await act.run(() => api(`/tasks/${id}`, { method: 'PATCH', body: { status } })); void list.reload(); };

  return (
    <Shell title="Tasks">
      <h1>Tasks</h1>
      {can('crm:create') && (
        <form className="panel row" onSubmit={save}>
          <Label style={{ flex: 2, minWidth: 240 }}>Task<Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required minLength={2} placeholder="e.g. Collect cheque from Kapoor Textiles" /></Label>
          <Label>For<NativeSelect value={f.assignedToId} onChange={(e) => setF({ ...f, assignedToId: e.target.value })}><option value="">Me</option>{staff.data?.filter((u) => u.id !== me).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</NativeSelect></Label>
          <Label>Due<Input type="datetime-local" value={f.dueAt} onChange={(e) => setF({ ...f, dueAt: e.target.value })} /></Label>
          <Label>Priority<NativeSelect value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value })}>{PRIORITIES.map((p) => <option key={p}>{p}</option>)}</NativeSelect></Label>
          <Button type="submit" variant="primary" disabled={act.busy}>Add task</Button>
        </form>
      )}
      <Card>
        <div className="row" style={{ marginBottom: 10, alignItems: 'center' }}>
          <Button variant={view === 'mine' ? 'primary' : 'default'} onClick={() => setView('mine')}>My tasks</Button>
          <Button variant={view === 'given' ? 'primary' : 'default'} onClick={() => setView('given')}>Given by me</Button>
          {can('crm:update') && <Button variant={view === 'all' ? 'primary' : 'default'} onClick={() => setView('all')}>Everyone</Button>}
          <div className="spacer" />
          <Label style={{ flexDirection: 'row', alignItems: 'center' }}><Input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} /> Show done</Label>
        </div>
        <ErrorBox error={list.error ?? act.error} />
        <Table>
          <TableHeader><TableRow><TableHead>Task</TableHead><TableHead>For</TableHead><TableHead>Due</TableHead><TableHead>Priority</TableHead><TableHead>Status</TableHead><TableHead /></TableRow></TableHeader>
          <TableBody>
            {list.data?.map((t) => (
              <TableRow key={t.id}>
                <TableCell>{t.title}{t.description && <div className="muted">{t.description}</div>}</TableCell><TableCell>{t.assignedTo.name}</TableCell>
                <TableCell className={t.overdue ? 'overdue' : ''}>{t.dueAt ? fmt.dateTime(t.dueAt) : '–'}</TableCell><TableCell><Badge value={t.priority} /></TableCell><TableCell><Badge value={t.status} /></TableCell>
                <TableCell>
                  {t.status === 'TODO' && <Button variant="link" onClick={() => setStatus(t.id, 'IN_PROGRESS')}>Start</Button>}{' '}
                  {(t.status === 'TODO' || t.status === 'IN_PROGRESS') && <Button variant="link" onClick={() => setStatus(t.id, 'DONE')}>Done</Button>}
                </TableCell>
              </TableRow>
            ))}
            {!list.data?.length && <TableRow><TableCell colSpan={6} className="muted">No tasks.</TableCell></TableRow>}
          </TableBody>
        </Table>
      </Card>
    </Shell>
  );
}
