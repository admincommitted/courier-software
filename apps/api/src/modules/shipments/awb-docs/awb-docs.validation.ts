import { z } from 'zod';

export const ATTACHMENT_KINDS = ['INVOICE', 'PACKING_LIST', 'KYC', 'PHOTO', 'OTHER'] as const;

/** Text fields of the multipart attachment upload (the file itself is req.file). */
export const attachmentFields = z.object({
  kind: z.enum(ATTACHMENT_KINDS).default('OTHER'),
  name: z.string().trim().max(120).optional(),
  visibleToCustomer: z.enum(['true', 'false']).optional().transform((v) => v === 'true'),
});
export type AttachmentFields = z.infer<typeof attachmentFields>;

export const commentBody = z.object({ text: z.string().trim().min(2).max(1000), internal: z.boolean().default(true) });
export type CommentBody = z.infer<typeof commentBody>;

/** Text fields of the multipart POD upload. */
export const podFields = z.object({
  receiverName: z.string().trim().max(120).optional(),
  deliveredAt: z.coerce.date().optional(),
  markDelivered: z.enum(['true', 'false']).optional().transform((v) => v === 'true'),
});
export type PodFields = z.infer<typeof podFields>;

export const cloneBody = z.object({
  reason: z.string().trim().min(3, 'Give a reason for cloning').max(200),
  copyBoxes: z.boolean().optional(),
  confirmOverLimit: z.boolean().optional(),
});
export type CloneBody = z.infer<typeof cloneBody>;
