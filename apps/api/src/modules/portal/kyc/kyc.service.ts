import { BadRequestError, NotFoundError } from '../../../core/http';
import { prisma, toJson } from '../../../lib/prisma';
import { audit } from '../../../utils/audit';
import type { AuthUser } from '../../auth/auth.types';
import { checkKyc } from '../../shipments/validation';
import { storageService } from '../../storage/storage.service';
import { CUSTOMER_KYC_TYPES, type CustomerKyc, kycOf, kycRequired, kycView } from '../kyc';
import { kycSubmitFields, type KycReviewBody } from './kyc.validation';

const settingsObject = (settings: unknown) => (settings && typeof settings === 'object' ? (settings as object) : {});

async function customerSettings(id: string) {
  const c = await prisma.customer.findUnique({ where: { id }, select: { id: true, settings: true } });
  if (!c) throw new NotFoundError('Customer not found');
  return c;
}

export class KycService {
  // ---------- portal (the customer's own KYC) ----------

  async portalGet(user: AuthUser) {
    const c = await customerSettings(user.customerId!);
    return { kyc: kycView(kycOf(c.settings)), required: kycRequired(c.settings), types: CUSTOMER_KYC_TYPES };
  }

  /** Multipart: type, number and the document (JPG / PNG / PDF, up to 5 MB). */
  async submit(user: AuthUser, raw: unknown, file: Buffer | undefined) {
    const b = kycSubmitFields.safeParse(raw ?? {});
    if (!b.success) throw new BadRequestError(b.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
    const num = checkKyc(b.data.type, b.data.number);
    if (!num.ok) throw new BadRequestError(num.error);
    const c = await customerSettings(user.customerId!);
    const old = kycOf(c.settings);
    if (old?.status === 'VERIFIED') throw new BadRequestError('Your KYC is already verified. Please contact us to change it.');
    if (!file && !old?.docPath) throw new BadRequestError('Attach the KYC document (JPG, PNG or PDF)');
    const docPath = file ? await storageService.save('kyc', file) : old!.docPath;
    const kyc: CustomerKyc = { type: b.data.type, number: num.value, docPath, status: 'SUBMITTED', note: null, submittedAt: new Date().toISOString(), reviewedAt: null };
    // read the settings again after the upload, so a change saved meanwhile is kept
    const fresh = await customerSettings(user.customerId!);
    await prisma.customer.update({ where: { id: c.id }, data: { settings: toJson({ ...settingsObject(fresh.settings), kyc }) } });
    await audit(prisma, user.id, 'customer', c.id, 'kyc_submit', { type: kyc.type, number: kyc.number });
    return { kyc: kycView(kyc), required: false };
  }

  // ---------- staff ----------

  async get(customerId: string) {
    const c = await customerSettings(customerId);
    return { kyc: kycView(kycOf(c.settings)), required: kycRequired(c.settings) };
  }

  async doc(customerId: string) {
    const k = kycOf((await customerSettings(customerId)).settings);
    if (!k?.docPath) throw new NotFoundError('No KYC document');
    return storageService.read(k.docPath);
  }

  async review(customerId: string, b: KycReviewBody, user: AuthUser) {
    const c = await customerSettings(customerId);
    const k = kycOf(c.settings);
    if (!k) throw new BadRequestError('The customer has not submitted KYC yet');
    if (b.status === 'REJECTED' && !b.note) throw new BadRequestError('Write why the KYC is rejected');
    const kyc: CustomerKyc = { ...k, status: b.status, note: b.note ?? null, reviewedAt: new Date().toISOString() };
    const settings = { ...settingsObject(c.settings), kyc };
    await prisma.customer.update({ where: { id: customerId }, data: { settings: toJson(settings) } });
    await audit(prisma, user.id, 'customer', customerId, `kyc_${b.status.toLowerCase()}`, { note: b.note });
    return { kyc: kycView(kyc), required: kycRequired(settings) };
  }
}

export const kycService = new KycService();
