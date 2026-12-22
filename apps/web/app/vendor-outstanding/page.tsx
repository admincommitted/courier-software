'use client';

import Link from 'next/link';
import Shell from '@/components/Shell';
import { Card, ErrorBox, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, useApi } from '@/components/ui';
import { fmt } from '@/lib/api';

/** ITD Report > Vendor Outstanding: what we owe each vendor (bills + credit notes + opening - payments - debit notes). */
export default function VendorOutstanding() {
  const r = useApi<any>('/vendor-outstanding');
  return (
    <Shell title="Vendor outstanding">
      <h1>Vendor outstanding</h1>
      <ErrorBox error={r.error} />
      <Card>
        <Table>
          <TableHeader><TableRow><TableHead>Vendor code</TableHead><TableHead>Vendor</TableHead><TableHead className="num">Billed (credit)</TableHead><TableHead className="num">Paid / debited</TableHead><TableHead className="num">Payable</TableHead><TableHead /></TableRow></TableHeader>
          <TableBody>
            {(r.data?.rows ?? []).map((x: any) => (
              <TableRow key={x.vendor.id}>
                <TableCell><b>{x.vendor.code}</b></TableCell><TableCell>{x.vendor.name}</TableCell><TableCell className="num">{fmt.money(x.billed)}</TableCell><TableCell className="num">{fmt.money(x.paid)}</TableCell>
                <TableCell className={`num ${Number(x.payable) < 0 ? 'neg' : ''}`}><b>{fmt.money(x.payable)}</b></TableCell>
                <TableCell><Link href={`/vendor-payments?vendor=${x.vendor.id}`}>Ledger</Link></TableCell>
              </TableRow>
            ))}
            {r.data && <TableRow><TableCell colSpan={4}><b>Total payable</b></TableCell><TableCell className="num"><b>{fmt.money(r.data.total)}</b></TableCell><TableCell /></TableRow>}
          </TableBody>
        </Table>
      </Card>
    </Shell>
  );
}
