import multer from 'multer';
import type { RequestHandler } from 'express';
import { MAX_UPLOAD_BYTES } from '../modules/storage/storage.service';

/**
 * One uploaded file in memory as req.file (multipart field "file" by default). The storage service checks
 * the real file type from its bytes, so nothing here trusts the name or mime the browser sent.
 */
export function uploadFile(field = 'file', maxBytes = MAX_UPLOAD_BYTES): RequestHandler {
  return multer({ storage: multer.memoryStorage(), limits: { fileSize: maxBytes, files: 1 } }).single(field);
}
