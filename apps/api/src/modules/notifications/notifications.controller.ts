import type { Request, Response } from 'express';
import { HttpStatus } from '../../core/http';
import { authUser } from '../../middlewares/auth.middleware';
import { notificationsService } from './notifications.service';
import type { AwbPdfBody, DashboardQuery, ListNotificationsQuery, NotifySettingsBody, TemplateUpdateBody, TestTemplateBody } from './notifications.validation';

export async function status(_req: Request, res: Response) {
  res.json(await notificationsService.status());
}

export async function dashboard(req: Request, res: Response) {
  res.json(await notificationsService.dashboard(req.valid.query as DashboardQuery));
}

export async function templates(_req: Request, res: Response) {
  res.json(await notificationsService.templates());
}

export async function updateTemplate(req: Request, res: Response) {
  res.json(await notificationsService.updateTemplate(req.params.id as string, req.valid.body as TemplateUpdateBody, authUser(req)));
}

export async function testTemplate(req: Request, res: Response) {
  const { to } = req.valid.body as TestTemplateBody;
  res.status(HttpStatus.CREATED).json(await notificationsService.test(req.params.id as string, to, authUser(req)));
}

export async function list(req: Request, res: Response) {
  res.json(await notificationsService.list(req.valid.query as ListNotificationsQuery));
}

export async function retry(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await notificationsService.retry(req.params.id as string, authUser(req)));
}

/** Runs the scanner and sender now instead of waiting for the next round. */
export async function run(_req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await notificationsService.runNow());
}

/** Email the AWB PDF now (customer switch "AWB PDF email: manual"). */
export async function awbPdf(req: Request, res: Response) {
  const { recipients } = req.valid.body as AwbPdfBody;
  res.status(HttpStatus.CREATED).json(await notificationsService.sendAwbPdf(req.params.shipmentId as string, recipients));
}

export async function customerSettings(req: Request, res: Response) {
  res.json(await notificationsService.customerSettings(req.params.customerId as string));
}

export async function setCustomerSettings(req: Request, res: Response) {
  res.json(await notificationsService.setCustomerSettings(req.params.customerId as string, req.valid.body as NotifySettingsBody, authUser(req)));
}
