'use client';

import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import Shell from '@/components/Shell';
import WalletStatement from '@/components/WalletStatement';
import { Alert, Button, ButtonLink, Card, ErrorBox, Input, Label, NativeSelect, useAction, useApi } from '@/components/ui';
import { api, can, fmt } from '@/lib/api';

const MODES = ['UPI', 'NEFT', 'CASH', 'CHEQUE', 'CARD', 'OTHER'];

export default function WalletDetail() {
  const { id } = useParams<{ id: string }>();
  const [k, setK] = useState(0);
  const w = useApi<any>(`/wallets/${id}?k=${k}`);
  const act = useAction();
  const [set, setSet] = useState({ walletEnabled: false, walletLowAlert: '0' });
  const [rc, setRc] = useState({ amount: '', mode: 'UPI', reference: '', notes: '' });
  const [adj, setAdj] = useState({ amount: '', remarks: '', sign: '-' });
  const [done, setDone] = useState<string | null>(null);
  const d = w.data;
  useEffect(() => { if (d) setSet({ walletEnabled: d.walletEnabled, walletLowAlert: String(Number(d.lowAlert)) }); }, [d]);
  const after = (msg: string) => { setDone(msg); setK((x) => x + 1); };

  const saveSettings = () => act.run(async () => { await api(`/wallets/${id}/settings`, { method: 'PUT', body: { walletEnabled: set.walletEnabled, walletLowAlert: Number(set.walletLowAlert || 0) } }); after('Wallet settings saved.'); });
  const recharge = () => act.run(async () => {
    const r = await api(`/wallets/${id}/recharge`, { body: { amount: Number(rc.amount), mode: rc.mode, reference: rc.reference || undefined, notes: rc.notes || undefined } });
    setRc({ amount: '', mode: rc.mode, reference: '', notes: '' });
    after(`Added ₹ ${fmt.money(r.amount)}. Receipt ${r.receiptNo}. New balance ₹ ${fmt.money(r.balanceAfter)}.`);
  });
  const adjust = () => act.run(async () => {
    const r = await api(`/wallets/${id}/adjust`, { body: { amount: Number(`${adj.sign}${adj.amount}`), remarks: adj.remarks } });
    setAdj({ amount: '', remarks: '', sign: adj.sign });
    after(`Adjusted. New balance ₹ ${fmt.money(r.balanceAfter)}.`);
  });

  return (
    <Shell title="Wallet">
      <div className="row" style={{ marginBottom: 12 }}>
        <h1 style={{ margin: 0 }}>Wallet · {d ? `${d.customer.code} ${d.customer.name}` : '…'}</h1>
        <div className="spacer" />
        <ButtonLink href="/wallet">All wallets</ButtonLink>
      </div>
      <ErrorBox error={w.error || act.error} />
      {done && <Alert>{done}</Alert>}
      {d && (
        <div className="grid3" style={{ marginBottom: 16, alignItems: 'start' }}>
          {can('accounts:create') && (
            <Card>
              <h2>Add money</h2>
              {!d.walletEnabled && <p className="muted">Switch the wallet on first.</p>}
              <div className="wallet-form">
                <Label>Amount (₹)<Input inputMode="decimal" value={rc.amount} onChange={(e) => setRc({ ...rc, amount: e.target.value.replace(/[^\d.]/g, '') })} /></Label>
                <Label>Mode<NativeSelect value={rc.mode} onChange={(e) => setRc({ ...rc, mode: e.target.value })}>{MODES.map((m) => <option key={m}>{m}</option>)}</NativeSelect></Label>
                <Label>UTR / cheque no.<Input value={rc.reference} onChange={(e) => setRc({ ...rc, reference: e.target.value })} /></Label>
              </div>
              <p className="muted" style={{ fontSize: 12 }}>Also saved as a receipt in accounts, so the ledger and Tally get it.</p>
              <Button variant="primary" disabled={act.busy || !d.walletEnabled || !(Number(rc.amount) > 0)} onClick={recharge}>Add ₹ {rc.amount || 0} to wallet</Button>
            </Card>
          )}
          {can('accounts:update') && (
            <Card>
              <h2>Correction</h2>
              <div className="wallet-form">
                <Label>Type<NativeSelect value={adj.sign} onChange={(e) => setAdj({ ...adj, sign: e.target.value })}><option value="-">Take out (−)</option><option value="+">Add (+)</option></NativeSelect></Label>
                <Label>Amount (₹)<Input inputMode="decimal" value={adj.amount} onChange={(e) => setAdj({ ...adj, amount: e.target.value.replace(/[^\d.]/g, '') })} /></Label>
              </div>
              <Label style={{ marginTop: 8 }}>Reason (needed)<Input value={adj.remarks} onChange={(e) => setAdj({ ...adj, remarks: e.target.value })} placeholder="e.g. refund paid back in cash" /></Label>
              <div style={{ marginTop: 10 }}><Button disabled={act.busy || !(Number(adj.amount) > 0) || adj.remarks.trim().length < 3} onClick={adjust}>Save correction</Button></div>
            </Card>
          )}
          {can('accounts:update') && (
            <Card>
              <h2>Settings</h2>
              <Label style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Input type="checkbox" checked={set.walletEnabled} onChange={(e) => setSet({ ...set, walletEnabled: e.target.checked })} />Prepaid wallet on</Label>
              <p className="muted" style={{ fontSize: 12 }}>When on, normal bookings (staff, portal and bulk import) are paid from the wallet and stop when the balance runs out. To-pay and cash bookings are not touched.</p>
              <Label>Alert customer when balance is below (₹, 0 = off)<Input inputMode="decimal" value={set.walletLowAlert} onChange={(e) => setSet({ ...set, walletLowAlert: e.target.value.replace(/[^\d.]/g, '') })} /></Label>
              <div style={{ marginTop: 10 }}><Button variant="primary" disabled={act.busy} onClick={saveSettings}>Save settings</Button></div>
            </Card>
          )}
        </div>
      )}
      <WalletStatement base={`/wallets/${id}`} csv={`/wallets/${id}/statement.csv`} reloadKey={k} canCsv={can('accounts:export')} />
    </Shell>
  );
}
