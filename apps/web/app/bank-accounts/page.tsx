'use client';

import { FormEvent, useState } from 'react';
import Shell from '@/components/Shell';
import { Button, Card, ErrorBox, Input, Label, NativeSelect, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction, useApi } from '@/components/ui';
import { api, can, fmt } from '@/lib/api';

const today = () => new Date().toISOString().slice(0, 10);

/** ITD Accounts: bank accounts and the Bank Ledger report. */
export default function BankAccounts() {
  const list = useApi<any[]>('/bank-accounts');
  const companies = useApi<any[]>(can('companies:view') ? '/companies' : null);
  const act = useAction();
  const [f, setF] = useState<any>(null);
  const [sel, setSel] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const led = useApi<any>(sel ? `/bank-accounts/${sel}/ledger?${new URLSearchParams({ ...(from ? { from } : {}), ...(to ? { to } : {}) })}` : null);

  async function save(e: FormEvent) {
    e.preventDefault();
    const { id, balance, companyCode, createdAt, ...body } = f;
    body.openingBalance = Number(body.openingBalance || 0);
    body.openingDate = String(body.openingDate).slice(0, 10);
    for (const k of ['ifsc', 'branch']) if (body[k] === '') body[k] = null;
    if (await act.run(() => api(id ? `/bank-accounts/${id}` : '/bank-accounts', { method: id ? 'PATCH' : 'POST', body }))) {
      setF(null);
      await list.reload();
    }
  }
  const total = (list.data ?? []).reduce((s, a) => s + Number(a.balance), 0);

  return (
    <Shell title="Bank accounts">
      <div className="row" style={{ marginBottom: 8 }}>
        <h1 style={{ margin: 0 }}>Bank accounts & bank ledger</h1>
        <div className="spacer" />
        {can('accounts:create') && <Button variant="primary" onClick={() => setF({ companyId: companies.data?.[0]?.id ?? '', name: '', accountNo: '', ifsc: '', branch: '', openingBalance: '0', openingDate: today(), active: true })}>New bank account</Button>}
      </div>
      <ErrorBox error={act.error || list.error} />
      {f && (
        <form className="panel" onSubmit={save}>
          <h2>{f.id ? 'Edit bank account' : 'New bank account'}</h2>
          <div className="grid4">
            <Label>Company *<NativeSelect required disabled={!!f.id} value={f.companyId} onChange={(e) => setF({ ...f, companyId: e.target.value })}>{companies.data?.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}</NativeSelect></Label>
            <Label>Bank name *<Input required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="HDFC current / Cash in hand" /></Label>
            <Label>Account no. *<Input required value={f.accountNo} onChange={(e) => setF({ ...f, accountNo: e.target.value })} /></Label>
            <Label>IFSC<Input value={f.ifsc ?? ''} onChange={(e) => setF({ ...f, ifsc: e.target.value.toUpperCase() })} /></Label>
            <Label>Branch<Input value={f.branch ?? ''} onChange={(e) => setF({ ...f, branch: e.target.value })} /></Label>
            <Label>Opening balance<Input type="number" step="0.01" value={f.openingBalance} onChange={(e) => setF({ ...f, openingBalance: e.target.value })} /></Label>
            <Label>Opening date *<Input type="date" required value={String(f.openingDate).slice(0, 10)} onChange={(e) => setF({ ...f, openingDate: e.target.value })} /></Label>
          </div>
          <div className="row" style={{ marginTop: 8 }}>
            <Label className="check-inline"><Input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} />Active</Label>
            <div className="spacer" />
            <Button type="button" onClick={() => setF(null)}>Cancel</Button>
            <Button type="submit" variant="primary" disabled={act.busy}>Save</Button>
          </div>
        </form>
      )}
      <Card>
        <Table>
          <TableHeader><TableRow><TableHead>Company</TableHead><TableHead>Bank name</TableHead><TableHead>Bank account no.</TableHead><TableHead>IFSC</TableHead><TableHead className="num">Available balance</TableHead><TableHead>Status</TableHead><TableHead /></TableRow></TableHeader>
          <TableBody>
            {(list.data ?? []).map((a) => (
              <TableRow key={a.id} className={sel === a.id ? 'selected' : ''}>
                <TableCell>{a.companyCode}</TableCell><TableCell>{a.name}</TableCell><TableCell>{a.accountNo}</TableCell><TableCell>{a.ifsc ?? ''}</TableCell><TableCell className="num"><b>{fmt.money(a.balance)}</b></TableCell>
                <TableCell>{a.active ? 'Active' : 'Inactive'}</TableCell>
                <TableCell className="nowrap"><Button variant="link" onClick={() => setSel(a.id)}>Ledger</Button>{can('accounts:update') && <Button variant="link" onClick={() => setF({ ...a })}>Edit</Button>}</TableCell>
              </TableRow>
            ))}
            {!!list.data?.length && <TableRow><TableCell colSpan={4}><b>Total</b></TableCell><TableCell className="num"><b>{fmt.money(total)}</b></TableCell><TableCell colSpan={2} /></TableRow>}
          </TableBody>
        </Table>
      </Card>
      {led.data && (
        <Card>
          <div className="row" style={{ marginBottom: 8 }}>
            <h2 style={{ margin: 0 }}>{led.data.account.name} {led.data.account.accountNo}</h2>
            <div className="spacer" />
            <Label>From<Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Label>
            <Label>To<Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Label>
            <Button onClick={() => window.print()}>Print</Button>
          </div>
          <Table>
            <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Type</TableHead><TableHead>Ref</TableHead><TableHead>Particulars</TableHead><TableHead className="num">In</TableHead><TableHead className="num">Out</TableHead><TableHead className="num">Balance</TableHead></TableRow></TableHeader>
            <TableBody>
              <TableRow><TableCell colSpan={6}>Opening</TableCell><TableCell className="num">{fmt.money(led.data.opening)}</TableCell></TableRow>
              {led.data.rows.map((r: any) => (
                <TableRow key={r.type + r.id}>
                  <TableCell>{fmt.date(r.date)}</TableCell><TableCell>{r.type.replace('_', ' ').toLowerCase()}</TableCell><TableCell>{r.ref}</TableCell><TableCell>{r.narration ?? ''}</TableCell>
                  <TableCell className="num">{Number(r.debit) ? fmt.money(r.debit) : ''}</TableCell><TableCell className="num">{Number(r.credit) ? fmt.money(r.credit) : ''}</TableCell><TableCell className="num">{fmt.money(r.balance)}</TableCell>
                </TableRow>
              ))}
              <TableRow><TableCell colSpan={4}><b>Closing</b></TableCell><TableCell className="num">{fmt.money(led.data.totalDebit)}</TableCell><TableCell className="num">{fmt.money(led.data.totalCredit)}</TableCell><TableCell className="num"><b>{fmt.money(led.data.closing)}</b></TableCell></TableRow>
            </TableBody>
          </Table>
        </Card>
      )}
    </Shell>
  );
}
