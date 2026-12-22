import type { Request, Response } from 'express';
import { HttpStatus, sendFile } from '../../../core/http';
import { authUser } from '../../../middlewares/auth.middleware';
import { shipmentsService } from '../shipments.service';
import { awbDocsService } from './awb-docs.service';
import type { AttachmentFields, CloneBody, CommentBody, PodFields } from './awb-docs.validation';

/** Staff routes use ":id", portal routes ":awb" (an AWB no.); both are looked up the same way. */
const key = (req: Request) => (req.params.id ?? req.params.awb) as string;

export async function attachments(req: Request, res: Response) {
  res.json(await awbDocsService.attachments(key(req), authUser(req)));
}

export async function addAttachment(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await awbDocsService.addAttachment(key(req), req.file, req.valid.body as AttachmentFields, authUser(req)));
}

export async function downloadAttachment(req: Request, res: Response) {
  const f = await awbDocsService.file(key(req), req.params.aid as string, authUser(req));
  sendFile(res, f.data, { mime: f.mime, name: f.name });
}

export async function removeAttachment(req: Request, res: Response) {
  res.json(await awbDocsService.removeAttachment(key(req), req.params.aid as string, authUser(req)));
}

export async function comments(req: Request, res: Response) {
  res.json(await awbDocsService.comments(key(req), authUser(req)));
}

export async function addComment(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await awbDocsService.addComment(key(req), req.valid.body as CommentBody, authUser(req)));
}

export async function uploadPod(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await awbDocsService.uploadPod(key(req), req.file, req.valid.body as PodFields, authUser(req)));
}

export async function clone(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await shipmentsService.clone(key(req), req.valid.body as CloneBody, authUser(req)));
}
