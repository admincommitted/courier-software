import type { Response } from 'express';
import { csvCell } from '../../utils/csv';

/**
 * Successful answers are the data itself (res.json(data)), as the web app expects. These helpers cover
 * the answers that are files.
 */

/** Sends a file (PDF, image, XML...) inline, or as a download when `download` is true. */
export function sendFile(res: Response, data: Buffer | string, opts: { mime: string; name: string; download?: boolean }) {
  res.setHeader('Content-Type', opts.mime);
  res.setHeader('Content-Disposition', `${opts.download ? 'attachment' : 'inline'}; filename="${opts.name.replace(/"/g, '')}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.send(data);
}

/** Sends rows as a CSV download that Excel opens with the right characters (UTF-8 BOM, CRLF). */
export function sendCsv(res: Response, name: string, rows: unknown[][]) {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${name.replace(/"/g, '')}"`);
  res.send('\uFEFF' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n'));
}
