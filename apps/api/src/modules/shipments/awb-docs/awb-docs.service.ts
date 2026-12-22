import { BadRequestError, ForbiddenError, NotFoundError } from '../../../core/http';
import { prisma } from '../../../lib/prisma';
import { audit } from '../../../utils/audit';
import type { AuthUser } from '../../auth/auth.types';
import { hasPermission } from '../../auth/permissions';
import { storageService } from '../../storage/storage.service';
import { trackingService } from '../../tracking/tracking.service';
import { shipmentsService } from '../shipments.service';
import type { AttachmentFields, CommentBody, PodFields } from './awb-docs.validation';

/** Most attachments on one AWB. */
const MAX_ATTACHMENTS = 20;
/** A POD may be dated up to this much in the future (clock drift). */
const FUTURE_SLACK_MS = 5 * 60_000;

/**
 * The AWB edit page tabs from ITD: attachments, comments, POD upload from
 * the office (Clone with reason is shipmentsService.clone).
 * Customers (portal logins) see only shared attachments and non-internal comments.
 */
export class AwbDocsService {
  /** Shipment the user may see (hub and customer scope come from shipmentsService.get). */
  private async shipment(id: string, user: AuthUser) {
    const s = await shipmentsService.get(id, user);
    return s as { id: string; awbNo: string; status: string; bookingDate: Date; podPath: string | null; customerId: string };
  }

  /** User id -> name, in one query. */
  private async names(ids: (string | null)[]) {
    const list = [...new Set(ids.filter((x): x is string => !!x))];
    if (!list.length) return new Map<string, string>();
    const users = await prisma.user.findMany({ where: { id: { in: list } }, select: { id: true, name: true } });
    return new Map(users.map((u) => [u.id, u.name]));
  }

  async attachments(id: string, user: AuthUser) {
    const s = await this.shipment(id, user);
    return this.attachmentList(s.id, user);
  }

  private async attachmentList(shipmentId: string, user: AuthUser) {
    const rows = await prisma.shipmentAttachment.findMany({
      where: { shipmentId, ...(user.customerId ? { visibleToCustomer: true } : {}) },
      orderBy: { createdAt: 'desc' },
    });
    const who = await this.names(rows.map((r) => r.uploadedById));
    return { rows: rows.map(({ path: _p, ...r }) => ({ ...r, uploadedBy: r.uploadedById ? who.get(r.uploadedById) ?? null : null })) };
  }

  async addAttachment(id: string, file: Express.Multer.File | undefined, b: AttachmentFields, user: AuthUser) {
    const s = await this.shipment(id, user);
    if (!file) throw new BadRequestError('Attach a file (field name "file")');
    const count = await prisma.shipmentAttachment.count({ where: { shipmentId: s.id } });
    if (count >= MAX_ATTACHMENTS) throw new BadRequestError(`An AWB can have at most ${MAX_ATTACHMENTS} attachments`);
    const path = await storageService.save('docs', file.buffer);
    const name = (b.name || file.originalname || b.kind).replace(/[^\w .()-]/g, '_').slice(0, 120);
    const a = await prisma.shipmentAttachment.create({
      data: { shipmentId: s.id, kind: b.kind, name, path, size: file.size, visibleToCustomer: b.visibleToCustomer, uploadedById: user.id },
    });
    await audit(prisma, user.id, 'shipment', s.id, 'attachment_add', { kind: a.kind, name: a.name });
    return this.attachmentList(s.id, user);
  }

  async file(id: string, attachmentId: string, user: AuthUser) {
    const s = await this.shipment(id, user);
    const a = await prisma.shipmentAttachment.findFirst({ where: { id: attachmentId, shipmentId: s.id } });
    if (!a || (user.customerId && !a.visibleToCustomer)) throw new NotFoundError('Attachment not found');
    return { ...(await storageService.read(a.path)), name: a.name };
  }

  async removeAttachment(id: string, attachmentId: string, user: AuthUser) {
    const s = await this.shipment(id, user);
    const a = await prisma.shipmentAttachment.findFirst({ where: { id: attachmentId, shipmentId: s.id } });
    if (!a) throw new NotFoundError('Attachment not found');
    if (a.uploadedById !== user.id && !hasPermission(user.permissions, 'awb:delete')) {
      throw new ForbiddenError('Only the person who uploaded it, or someone with awb:delete, can remove it');
    }
    // the file stays on disk; the row goes, and the history keeps who removed what
    await prisma.shipmentAttachment.delete({ where: { id: a.id } });
    await audit(prisma, user.id, 'shipment', s.id, 'attachment_remove', { kind: a.kind, name: a.name });
    return this.attachmentList(s.id, user);
  }

  async comments(id: string, user: AuthUser) {
    const s = await this.shipment(id, user);
    return this.commentList(s.id, user);
  }

  private async commentList(shipmentId: string, user: AuthUser) {
    const rows = await prisma.shipmentComment.findMany({
      where: { shipmentId, ...(user.customerId ? { internal: false } : {}) },
      orderBy: { createdAt: 'desc' },
    });
    const who = await this.names(rows.map((r) => r.userId));
    return { rows: rows.map((r) => ({ ...r, by: r.userId ? who.get(r.userId) ?? null : null })) };
  }

  async addComment(id: string, b: CommentBody, user: AuthUser) {
    const s = await this.shipment(id, user);
    await prisma.shipmentComment.create({ data: { shipmentId: s.id, text: b.text, internal: user.customerId ? false : b.internal, userId: user.id } });
    return this.commentList(s.id, user);
  }

  /**
   * POD from the office (scanned copy from the carrier or the delivery boy).
   * Can also close the AWB as delivered, with the receiver's name and time.
   */
  async uploadPod(id: string, file: Express.Multer.File | undefined, b: PodFields, user: AuthUser) {
    const s = await this.shipment(id, user);
    if (!file) throw new BadRequestError('Attach the POD file (field name "file")');
    if (s.status === 'CANCELLED') throw new BadRequestError('Shipment is cancelled');
    const delivered = s.status === 'DELIVERED';
    if (!delivered && !b.markDelivered) throw new BadRequestError('This AWB is not delivered yet. Tick "mark delivered" to close it with this POD.');
    const at = b.deliveredAt ?? new Date();
    if (at.getTime() > Date.now() + FUTURE_SLACK_MS) throw new BadRequestError('Delivery time cannot be in the future');
    if (!delivered && at < new Date(s.bookingDate)) throw new BadRequestError('Delivery time cannot be before the booking date');
    const path = await storageService.save('pod', file.buffer);
    if (!delivered) {
      await trackingService.addEvent(s.id, {
        code: 'DELIVERED',
        description: b.receiverName ? `Delivered, received by ${b.receiverName}` : 'Delivered',
        eventAt: at,
        source: 'MANUAL',
        createdById: user.id,
      });
    }
    await prisma.shipment.update({
      where: { id: s.id },
      data: { podPath: path, ...(b.receiverName ? { receiverName: b.receiverName } : {}) },
    });
    await audit(prisma, user.id, 'shipment', s.id, 'pod_upload', { replaced: !!s.podPath, receiverName: b.receiverName, markedDelivered: !delivered });
    return shipmentsService.get(s.id, user);
  }
}

export const awbDocsService = new AwbDocsService();
