import type { Request, Response } from 'express';
import { HttpStatus, sendCsv } from '../../../core/http';
import { authUser } from '../../../middlewares/auth.middleware';
import { vendorCostService } from './vendor-cost.service';
import type { ProfitQuery, RangeQuery, VendorCostBody, VendorCostImportBody, WeightQuery } from './vendor-cost.validation';

export async function save(req: Request, res: Response) {
  res.json(await vendorCostService.save(req.params.id as string, req.valid.body as VendorCostBody, authUser(req)));
}

export async function importCosts(req: Request, res: Response) {
  res.status(HttpStatus.CREATED).json(await vendorCostService.import(req.valid.body as VendorCostImportBody, authUser(req)));
}

export async function awbProfit(req: Request, res: Response) {
  res.json(await vendorCostService.profit(req.valid.query as ProfitQuery));
}

export async function awbProfitCsv(req: Request, res: Response) {
  sendCsv(res, 'awb-profit.csv', await vendorCostService.profitCsv(req.valid.query as ProfitQuery));
}

export async function weightDifference(req: Request, res: Response) {
  res.json(await vendorCostService.weightDiff(req.valid.query as WeightQuery));
}

export async function weightDifferenceCsv(req: Request, res: Response) {
  sendCsv(res, 'weight-difference.csv', await vendorCostService.weightDiffCsv(req.valid.query as WeightQuery));
}

export async function purchaseUnbilled(req: Request, res: Response) {
  res.json(await vendorCostService.unbilled(req.valid.query as RangeQuery));
}

export async function purchaseUnbilledCsv(req: Request, res: Response) {
  sendCsv(res, 'purchase-unbilled.csv', await vendorCostService.unbilledCsv(req.valid.query as RangeQuery));
}
