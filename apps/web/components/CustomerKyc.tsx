'use client';

import { useState } from 'react';
import { Badge, Button, Card, ErrorBox, Input, Label, useAction, useApi } from '@/components/ui';
import { api, can, fmt, openFile } from '@/lib/api';

/** KYC the customer sent from the portal: view the document, verify or reject. */
export default function CustomerKyc({ id }: { id: string }) {
  const k = useApi<any>(`/customers/${id}/kyc`);
  const [note, setNote] = useState('');
  const act = useAction();
  const kyc = k.data?.kyc;

  async function review(status: 'VERIFIED' | 'REJECTED') {
    const r = await act.run(() => api(`/customers/${id}/kyc/review`, { body: { status, note: note || undefined } }));
    if (r) { setNote(''); await k.reload(); }
  }

  return (
    <Card className="compact">
      <h2>Portal KYC</h2>
      <ErrorBox error={k.error} />
      {k.data && !kyc && <p className="muted">Not submitted yet.{k.data.required ? ' The portal asks for it after login.' : ''}</p>}
      {kyc && (
        <>
          <div className="row">
            <b>{kyc.type}</b> {kyc.number} <Badge value={kyc.status} />
            <span className="muted">submitted {fmt.dateTime(kyc.submittedAt)}{kyc.reviewedAt ? ` · checked ${fmt.dateTime(kyc.reviewedAt)}` : ''}</span>
            {kyc.hasDoc && <Button type="button" variant="link" onClick={() => openFile(`/customers/${id}/kyc/doc`)}>View document</Button>}
          </div>
          {kyc.note && <p className="muted">Note: {kyc.note}</p>}
          {can('customers:update') && kyc.status !== 'VERIFIED' && (
            <div className="row" style={{ marginTop: 8 }}>
              <Label>Note (needed to reject)<Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} style={{ width: 320 }} /></Label>
              <Button type="button" variant="primary" disabled={act.busy} onClick={() => review('VERIFIED')}>Verify</Button>
              <Button type="button" variant="danger" disabled={act.busy} onClick={() => review('REJECTED')}>Reject</Button>
            </div>
          )}
          <ErrorBox error={act.error} />
        </>
      )}
    </Card>
  );
}
