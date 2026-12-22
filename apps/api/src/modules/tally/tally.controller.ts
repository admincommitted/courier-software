import type { Request, Response } from 'express';
import { HttpStatus, sendFile } from '../../core/http';
import { authUser } from '../../middlewares/auth.middleware';
import { tallyService } from './tally.service';
import type { ExportQuery, TallyPartiesBody, TallySettingsBody } from './tally.validation';

const sendXml = (res: Response, name: string, xml: string) =>
  sendFile(res, xml, { mime: 'application/xml; charset=utf-8', name: name.replace(/[^A-Za-z0-9_.-]/g, '_'), download: true });

export async function settings(req: Request, res: Response) {
  res.json(await tallyService.settings(req.params.companyId as string));
}

export async function saveSettings(req: Request, res: Response) {
  res.json(await tallyService.saveSettings(req.params.companyId as string, req.valid.body as TallySettingsBody, authUser(req)));
}

/** Customer and vendor party ledger names (blank = their own name). */
export async function parties(_req: Request, res: Response) {
  res.json(await tallyService.parties());
}

export async function saveParties(req: Request, res: Response) {
  res.json(await tallyService.saveParties(req.valid.body as TallyPartiesBody, authUser(req)));
}

export async function preview(req: Request, res: Response) {
  res.json(await tallyService.preview(req.valid.query as ExportQuery));
}

export async function createExport(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await tallyService.export(req.valid.body as ExportQuery, authUser(req)));
}

export async function listExports(_req: Request, res: Response) {
  res.json(await tallyService.listExports());
}

export async function download(req: Request, res: Response) {
  const f = await tallyService.exportFile(req.params.id as string);
  sendXml(res, f.name, f.xml);
}

export async function masters(req: Request, res: Response) {
  sendXml(res, 'tally-party-ledgers.xml', await tallyService.masters(req.params.companyId as string));
}
