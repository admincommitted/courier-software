import type { Request, Response } from 'express';
import { sendCsv, sendFile } from '../../core/http';
import { docsService } from './docs.service';

/** Opens the one document a signed link names (no login). */
export async function open(req: Request, res: Response) {
  const doc = await docsService.open(req.params.token as string);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, no-store');
  if (doc.kind === 'html') {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:");
    res.send(doc.html);
  } else if (doc.kind === 'file') {
    sendFile(res, doc.data, { mime: doc.mime, name: doc.name });
  } else {
    sendCsv(res, doc.name, doc.rows);
  }
}
