'use client';

import Link from 'next/link';
import { useState } from 'react';
import Shell from '@/components/Shell';
import { ButtonLink, Card, ErrorBox, Input, Label, NativeSelect, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useApi } from '@/components/ui';
import { can, fmt } from '@/lib/api';
import { qs } from '@/lib/reports';

/** ITD Customer list with its filters; the full form opens on its own page with tabs. */
export default function Customers() {
  const [flt, setFlt] = useState({ q: '', customerType: '', salesmanId: '', parentCustomerId: '', originHubId: '', active: '' });
  const list = useApi<{ items: any[]; total: number }>(`/customers?${qs({ pageSize: '200', ...flt })}`);
  const hubs = useApi<any[]>('/hubs');
  const staff = useApi<any[]>(can('awb:view') ? '/staff' : null);
  const parents = useApi<{ items: any[] }>('/customers?pageSize=500');
  const set = (k: string, v: string) => setFlt({ ...flt, [k]: v });
  const hubCode = (id?: string) => hubs.data?.find((h) => h.id === id)?.code ?? '';
  const person = (id?: string) => staff.data?.find((u) => u.id === id)?.name ?? '';

  return (
    <Shell title="Customers">
      <div className="row" style={{ marginBottom: 10 }}>
        <h1 style={{ margin: 0 }}>Customers</h1>
        <span className="muted">{list.data?.total ?? ''} found</span>
        <div className="spacer" />
        {can('customers:create') && <ButtonLink look="btn" variant="primary" href="/customers/form">New customer</ButtonLink>}
      </div>
      <Card className="compact filters">
        <Label>Search<Input placeholder="Code, name, account, GSTIN, phone" value={flt.q} onChange={(e) => set('q', e.target.value)} /></Label>
        <Label>Type<NativeSelect value={flt.customerType} onChange={(e) => set('customerType', e.target.value)}><option value="">All</option>{['Corporate', 'Retail', 'Franchise', 'Agent', 'E-commerce'].map((x) => <option key={x}>{x}</option>)}</NativeSelect></Label>
        <Label>Salesman<NativeSelect value={flt.salesmanId} onChange={(e) => set('salesmanId', e.target.value)}><option value="">All</option>{staff.data?.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</NativeSelect></Label>
        <Label>Parent customer<NativeSelect value={flt.parentCustomerId} onChange={(e) => set('parentCustomerId', e.target.value)}><option value="">All</option>{parents.data?.items.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}</NativeSelect></Label>
        <Label>Origin hub<NativeSelect value={flt.originHubId} onChange={(e) => set('originHubId', e.target.value)}><option value="">All</option>{hubs.data?.map((h) => <option key={h.id} value={h.id}>{h.code}</option>)}</NativeSelect></Label>
        <Label>Status<NativeSelect value={flt.active} onChange={(e) => set('active', e.target.value)}><option value="">All</option><option value="true">Active</option><option value="false">Inactive</option></NativeSelect></Label>
      </Card>
      <ErrorBox error={list.error} />
      <Card className="compact">
        <Table className="dense">
          <TableHeader><TableRow><TableHead>Code</TableHead><TableHead>Account</TableHead><TableHead>Name</TableHead><TableHead>Type</TableHead><TableHead>City / state</TableHead><TableHead>GSTIN</TableHead><TableHead>Phone</TableHead><TableHead>Salesman</TableHead><TableHead>Hub</TableHead><TableHead className="r">Credit limit</TableHead><TableHead>Active</TableHead><TableHead></TableHead></TableRow></TableHeader>
          <TableBody>
            {list.data?.items.map((c) => (
              <TableRow key={c.id}>
                <TableCell>{c.code}</TableCell><TableCell>{c.accountCode}</TableCell><TableCell>{c.name}</TableCell><TableCell>{c.customerType}</TableCell><TableCell>{c.city} {c.state}</TableCell><TableCell>{c.gstin}</TableCell><TableCell>{c.phone}</TableCell>
                <TableCell>{person(c.salesmanId)}</TableCell><TableCell>{hubCode(c.originHubId)}</TableCell><TableCell className="r">{fmt.money(c.creditLimit)}</TableCell><TableCell>{c.active ? 'Yes' : 'No'}</TableCell>
                <TableCell><Link href={`/customers/form?id=${c.id}`}>{can('customers:update') ? 'Open / edit' : 'Open'}</Link></TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </Shell>
  );
}
