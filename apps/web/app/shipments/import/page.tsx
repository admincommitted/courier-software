'use client';

import Link from 'next/link';
import { useState } from 'react';
import Shell from '@/components/Shell';
import { Alert, Button, Card, ErrorBox, Input, Label, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useAction } from '@/components/ui';
import { api, openFile } from '@/lib/api';

export default function BulkImport() {
  const [csv, setCsv] = useState('');
  const [fileName, setFileName] = useState('');
  const [res, setRes] = useState<any>(null);
  const act = useAction();

  async function pick(file?: File) {
    if (!file) return;
    if (file.size > 5_000_000) return act.setError('File is larger than 5 MB');
    setFileName(file.name);
    setCsv(await file.text());
    setRes(null);
  }
  const run = (dryRun: boolean) => act.run(async () => setRes(await api('/shipments/import', { body: { csv, dryRun } })));

  return (
    <Shell title="Bulk import">
      <h1>Bulk AWB import</h1>
      <Card>
        <p>Upload a CSV with one AWB per row. <Button variant="link" onClick={() => act.run(() => openFile('/shipments/import/template', 'awb-import-template.csv'))}>Download the template</Button> (Excel: Save As → CSV UTF-8). Leave <code>awb_no</code> blank to auto-number. Rates are applied from the contracts, same as a manual booking.</p>
        <div className="row">
          <Label>CSV file<Input type="file" accept=".csv,text/csv" onChange={(e) => pick(e.target.files?.[0])} /></Label>
          <Button disabled={!csv || act.busy} onClick={() => run(true)}>Check only</Button>
          <Button variant="primary" disabled={!csv || act.busy} onClick={() => run(false)}>{act.busy ? 'Working…' : 'Import'}</Button>
          {fileName && <span className="muted">{fileName}</span>}
        </div>
      </Card>
      <ErrorBox error={act.error} />
      {res && (
        <Card>
          <h2>{res.dryRun ? 'Check result' : 'Imported'}: {res.ok} OK, {res.failed} with errors (of {res.total})</h2>
          {res.dryRun && res.failed === 0 && <Alert>All rows look fine. Click Import to book them.</Alert>}
          <Table>
            <TableHeader><TableRow><TableHead>Row</TableHead><TableHead>Result</TableHead><TableHead>AWB / error</TableHead></TableRow></TableHeader>
            <TableBody>
              {res.results.map((r: any) => (
                <TableRow key={r.row}>
                  <TableCell>{r.row}</TableCell>
                  <TableCell>{r.ok ? 'OK' : <span style={{ color: 'var(--bad)' }}>Error</span>}</TableCell>
                  <TableCell>{r.ok ? (r.awbNo && !res.dryRun ? <Link href={`/shipments/${r.awbNo}`}>{r.awbNo}</Link> : r.awbNo ?? 'auto number') : r.error}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
    </Shell>
  );
}
