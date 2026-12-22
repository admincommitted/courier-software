import type { Request, Response } from 'express';
import { HttpStatus } from '../../../core/http';
import { authUser } from '../../../middlewares/auth.middleware';
import { kycService } from './kyc.service';
import type { KycReviewBody } from './kyc.validation';

export async function portalGet(req: Request, res: Response) {
  res.json(await kycService.portalGet(authUser(req)));
}

export async function portalSubmit(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await kycService.submit(authUser(req), req.body, req.file?.buffer));
}

export async function get(req: Request, res: Response) {
  res.json(await kycService.get(req.params.id as string));
}

export async function doc(req: Request, res: Response) {
  const f = await kycService.doc(req.params.id as string);
  res.setHeader('Content-Type', f.mime);
  res.setHeader('Content-Disposition', 'inline');
  res.send(f.data);
}

export async function review(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await kycService.review(req.params.id as string, req.valid.body as KycReviewBody, authUser(req)));
}
