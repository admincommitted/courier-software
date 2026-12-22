import { z } from 'zod';
import { patchOf } from '../../utils/zod';

export const manifestBody = z.object({
  hubId: z.string(),
  vendorId: z.string(),
  mode: z.enum(['AIR', 'SURFACE', 'OCEAN']).default('AIR'),
  flightNo: z.string().trim().max(30).optional(),
  mawbNo: z.string().trim().max(30).optional(),
  runNo: z.string().trim().max(30).optional(),
  departureAt: z.coerce.date().optional(),
  remarks: z.string().trim().max(300).optional(),
  manifestDate: z.coerce.date().optional(),
  airline: z.string().trim().max(60).optional(),
  vehicleNo: z.string().trim().max(20).optional(),
  lineHaulVendorId: z.string().optional(),
  forwarder: z.string().trim().max(80).optional(),
  iataAgent: z.string().trim().max(80).optional(),
  cdNo: z.string().trim().max(40).optional(),
  masterEdiBagNo: z.string().trim().max(40).optional(),
  destHubId: z.string().optional(),
  destination: z.string().trim().max(60).optional(),
  arrivalAt: z.coerce.date().optional(),
  vendorWeight: z.coerce.number().min(0).max(1_000_000).optional(),
  noOfBoxes: z.coerce.number().int().min(0).max(100_000).optional(),
  dispatchedBy: z.enum(['FLIGHT', 'TRAIN', 'BUS', 'VEHICLE']).optional(),
  transporterCnote: z.string().trim().max(40).optional(),
  comment: z.string().trim().max(500).optional(),
  companyId: z.string().optional(),
  licenseNo: z.string().trim().max(40).optional(),
  manifestType: z.enum(['EXPORT', 'IMPORT', 'DOMESTIC', 'TRANSFER']).optional(),
  awbServiceType: z.string().trim().max(40).optional(),
  apiManifestId: z.string().trim().max(60).optional(),
  unitValue: z.coerce.number().min(0).max(100_000_000).optional(),
  cflTotalWeight: z.coerce.number().min(0).max(1_000_000).optional(),
  cflTotalBags: z.coerce.number().int().min(0).max(100_000).optional(),
  cftEntryDate: z.coerce.date().optional(),
  volumeCapacity: z.coerce.number().min(0).max(1_000_000).optional(),
  weightCapacity: z.coerce.number().min(0).max(1_000_000).optional(),
});
export type ManifestBody = z.infer<typeof manifestBody>;

// Hub and vendor decide which bags fit, so they only change while the manifest is open and empty.
export const updateManifestBody = patchOf(manifestBody).extend({
  departureAt: z.coerce.date().nullable().optional(),
  arrivalAt: z.coerce.date().nullable().optional(),
  vendorWeight: z.coerce.number().min(0).max(1_000_000).nullable().optional(),
});
export type UpdateManifestBody = z.infer<typeof updateManifestBody>;

export const chargeBody = z.object({
  name: z.string().trim().min(1).max(60),
  amount: z.coerce.number().min(-10_000_000).max(10_000_000),
  gstPercent: z.coerce.number().min(0).max(28).default(0),
  remarks: z.string().trim().max(200).optional(),
});
export type ChargeBody = z.infer<typeof chargeBody>;
export const updateChargeBody = patchOf(chargeBody);
export type UpdateChargeBody = z.infer<typeof updateChargeBody>;

export const listManifestsQuery = z.object({
  status: z.enum(['OPEN', 'CLOSED', 'DISPATCHED']).optional(),
  hubId: z.string().optional(),
  vendorId: z.string().optional(),
  lineHaulVendorId: z.string().optional(),
  q: z.string().trim().max(40).optional(), // manifest / MAWB / run / vehicle / CD / EDI bag no.
  awbNo: z.string().trim().max(30).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});
export type ListManifestsQuery = z.infer<typeof listManifestsQuery>;

export const bagNoBody = z.object({ bagNo: z.string().min(1) });
export type BagNoBody = z.infer<typeof bagNoBody>;
