import type { Request, Response } from 'express';
import { HttpStatus } from '../../../core/http';
import { authUser } from '../../../middlewares/auth.middleware';
import { inquiriesService } from './inquiries.service';
import type { ConvertBody, InquiryCreateBody, InquiryListQuery, InquiryUpdateBody } from './inquiries.validation';

export async function list(req: Request, res: Response) {
  res.json(await inquiriesService.list(req.valid.query as InquiryListQuery, authUser(req)));
}

export async function create(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await inquiriesService.create(req.valid.body as InquiryCreateBody, authUser(req)));
}

export async function get(req: Request, res: Response) {
  res.json(await inquiriesService.get(req.params.id as string));
}

export async function update(req: Request, res: Response) {
  res.json(await inquiriesService.update(req.params.id as string, req.valid.body as InquiryUpdateBody, authUser(req)));
}

export async function convert(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await inquiriesService.convert(req.params.id as string, req.valid.body as ConvertBody, authUser(req)));
}
