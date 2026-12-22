'use client';

import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Alert, Badge, Card } from '@/components/ui';
import { api, ApiError, fmt } from '@/lib/api';

/** Public tracking page: /track/<AWB>. No login. */
export default function Track() {
  const { awb } = useParams<{ awb: string }>();
  const [s, setS] = useState<any>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    api(`/tracking/public/${encodeURIComponent(awb)}`)
      .then(setS)
      .catch((e) => setErr(e instanceof ApiError ? 'AWB not found' : 'Could not load tracking'));
  }, [awb]);
  return (
    <div style={{ maxWidth: 640, margin: '40px auto', padding: '0 16px' }}>
      <h1>Track shipment {awb}</h1>
      {err && <Alert variant="error">{err}</Alert>}
      {s && (
        <Card>
          <p><Badge value={s.status}>{s.status.replace(/_/g, ' ')}</Badge> · {s.originCountry} → {s.destCity ?? ''} {s.destCountry} · {s.pieces} pcs · booked {fmt.date(s.bookingDate)}</p>
          {s.forwardingNo && <p>Forwarding no.: {s.forwardingLink ? <a href={s.forwardingLink} target="_blank" rel="noopener noreferrer">{s.forwardingNo}</a> : <b>{s.forwardingNo}</b>}</p>}
          {s.podUrl && <p><a href={s.podUrl} target="_blank" rel="noopener noreferrer">View proof of delivery</a></p>}
          <ul className="timeline">
            {s.events.map((e: any, i: number) => (
              <li key={i}><b>{e.description}</b>{e.location ? ` · ${e.location}` : ''}<br /><span className="muted">{fmt.dateTime(e.eventAt)}</span></li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
