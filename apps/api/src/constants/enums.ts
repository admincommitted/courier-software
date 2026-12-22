/**
 * Allowed values of the String columns that were enums on PostgreSQL (SQL Server has no enums).
 * Same names and shapes as Prisma's enum exports: use ShipmentStatus.BOOKED, z.enum(ShipmentStatus), type ShipmentStatus.
 */

export const ContractKind = {
  CUSTOMER: 'CUSTOMER',
  VENDOR: 'VENDOR',
} as const;
export type ContractKind = (typeof ContractKind)[keyof typeof ContractKind];

export const ContractBasis = {
  WEIGHT: 'WEIGHT',
  BOX: 'BOX',
} as const;
export type ContractBasis = (typeof ContractBasis)[keyof typeof ContractBasis];

export const SlabType = {
  FLAT: 'FLAT',
  PER_KG: 'PER_KG',
  ADDITIONAL: 'ADDITIONAL',
} as const;
export type SlabType = (typeof SlabType)[keyof typeof SlabType];

export const ShipmentStatus = {
  BOOKED: 'BOOKED',
  PICKED_UP: 'PICKED_UP',
  IN_SCANNED: 'IN_SCANNED',
  BAGGED: 'BAGGED',
  MANIFESTED: 'MANIFESTED',
  IN_TRANSIT: 'IN_TRANSIT',
  OUT_FOR_DELIVERY: 'OUT_FOR_DELIVERY',
  DELIVERED: 'DELIVERED',
  RTO: 'RTO',
  ON_HOLD: 'ON_HOLD',
  CANCELLED: 'CANCELLED',
} as const;
export type ShipmentStatus = (typeof ShipmentStatus)[keyof typeof ShipmentStatus];

export const EventSource = {
  MANUAL: 'MANUAL',
  CARRIER: 'CARRIER',
  SYSTEM: 'SYSTEM',
} as const;
export type EventSource = (typeof EventSource)[keyof typeof EventSource];

export const BagStatus = {
  OPEN: 'OPEN',
  CLOSED: 'CLOSED',
  MANIFESTED: 'MANIFESTED',
} as const;
export type BagStatus = (typeof BagStatus)[keyof typeof BagStatus];

export const ManifestStatus = {
  OPEN: 'OPEN',
  CLOSED: 'CLOSED',
  DISPATCHED: 'DISPATCHED',
} as const;
export type ManifestStatus = (typeof ManifestStatus)[keyof typeof ManifestStatus];

export const InvoiceStatus = {
  DRAFT: 'DRAFT',
  FINAL: 'FINAL',
  CANCELLED: 'CANCELLED',
} as const;
export type InvoiceStatus = (typeof InvoiceStatus)[keyof typeof InvoiceStatus];

export const PickupStatus = {
  PENDING: 'PENDING',
  ASSIGNED: 'ASSIGNED',
  PICKED: 'PICKED',
  FAILED: 'FAILED',
  CANCELLED: 'CANCELLED',
} as const;
export type PickupStatus = (typeof PickupStatus)[keyof typeof PickupStatus];

export const DrsStatus = {
  OPEN: 'OPEN',
  OUT: 'OUT',
  CLOSED: 'CLOSED',
} as const;
export type DrsStatus = (typeof DrsStatus)[keyof typeof DrsStatus];

export const DeliveryResult = {
  PENDING: 'PENDING',
  DELIVERED: 'DELIVERED',
  UNDELIVERED: 'UNDELIVERED',
} as const;
export type DeliveryResult = (typeof DeliveryResult)[keyof typeof DeliveryResult];

export const TransferStatus = {
  OPEN: 'OPEN',
  DISPATCHED: 'DISPATCHED',
  RECEIVED: 'RECEIVED',
} as const;
export type TransferStatus = (typeof TransferStatus)[keyof typeof TransferStatus];

export const PaymentMode = {
  CASH: 'CASH',
  CHEQUE: 'CHEQUE',
  NEFT: 'NEFT',
  UPI: 'UPI',
  CARD: 'CARD',
  OTHER: 'OTHER',
} as const;
export type PaymentMode = (typeof PaymentMode)[keyof typeof PaymentMode];

export const EntryStatus = {
  ACTIVE: 'ACTIVE',
  CANCELLED: 'CANCELLED',
} as const;
export type EntryStatus = (typeof EntryStatus)[keyof typeof EntryStatus];

export const NoteKind = {
  CREDIT: 'CREDIT',
  DEBIT: 'DEBIT',
} as const;
export type NoteKind = (typeof NoteKind)[keyof typeof NoteKind];

export const TicketCategory = {
  DELAY: 'DELAY',
  DAMAGE: 'DAMAGE',
  LOST: 'LOST',
  SHORT_DELIVERY: 'SHORT_DELIVERY',
  WRONG_DELIVERY: 'WRONG_DELIVERY',
  PICKUP: 'PICKUP',
  BILLING: 'BILLING',
  CUSTOMS: 'CUSTOMS',
  OTHER: 'OTHER',
} as const;
export type TicketCategory = (typeof TicketCategory)[keyof typeof TicketCategory];

export const Priority = {
  LOW: 'LOW',
  MEDIUM: 'MEDIUM',
  HIGH: 'HIGH',
  URGENT: 'URGENT',
} as const;
export type Priority = (typeof Priority)[keyof typeof Priority];

export const TicketStatus = {
  OPEN: 'OPEN',
  IN_PROGRESS: 'IN_PROGRESS',
  WAITING_CUSTOMER: 'WAITING_CUSTOMER',
  RESOLVED: 'RESOLVED',
  CLOSED: 'CLOSED',
} as const;
export type TicketStatus = (typeof TicketStatus)[keyof typeof TicketStatus];

export const InquirySource = {
  WALK_IN: 'WALK_IN',
  PHONE: 'PHONE',
  WEBSITE: 'WEBSITE',
  EMAIL: 'EMAIL',
  WHATSAPP: 'WHATSAPP',
  REFERRAL: 'REFERRAL',
  EXISTING_CUSTOMER: 'EXISTING_CUSTOMER',
  OTHER: 'OTHER',
} as const;
export type InquirySource = (typeof InquirySource)[keyof typeof InquirySource];

export const InquiryStatus = {
  NEW: 'NEW',
  CONTACTED: 'CONTACTED',
  QUOTED: 'QUOTED',
  NEGOTIATION: 'NEGOTIATION',
  WON: 'WON',
  LOST: 'LOST',
} as const;
export type InquiryStatus = (typeof InquiryStatus)[keyof typeof InquiryStatus];

export const FollowUpMode = {
  CALL: 'CALL',
  VISIT: 'VISIT',
  MEETING: 'MEETING',
  EMAIL: 'EMAIL',
  WHATSAPP: 'WHATSAPP',
} as const;
export type FollowUpMode = (typeof FollowUpMode)[keyof typeof FollowUpMode];

export const TaskStatus = {
  TODO: 'TODO',
  IN_PROGRESS: 'IN_PROGRESS',
  DONE: 'DONE',
  CANCELLED: 'CANCELLED',
} as const;
export type TaskStatus = (typeof TaskStatus)[keyof typeof TaskStatus];

export const NotifyChannel = {
  EMAIL: 'EMAIL',
  SMS: 'SMS',
  WHATSAPP: 'WHATSAPP',
} as const;
export type NotifyChannel = (typeof NotifyChannel)[keyof typeof NotifyChannel];

export const NotifyStatus = {
  QUEUED: 'QUEUED',
  SENT: 'SENT',
  FAILED: 'FAILED',
  SKIPPED: 'SKIPPED',
} as const;
export type NotifyStatus = (typeof NotifyStatus)[keyof typeof NotifyStatus];

export const CustomsForm = {
  CSB_III: 'CSB_III',
  CSB_IV: 'CSB_IV',
  CSB_V: 'CSB_V',
  CBE_XI: 'CBE_XI',
  CBE_XII: 'CBE_XII',
  CBE_XIII: 'CBE_XIII',
} as const;
export type CustomsForm = (typeof CustomsForm)[keyof typeof CustomsForm];

export const CustomsStatus = {
  DRAFT: 'DRAFT',
  READY: 'READY',
  FILED: 'FILED',
  CLEARED: 'CLEARED',
  HELD: 'HELD',
} as const;
export type CustomsStatus = (typeof CustomsStatus)[keyof typeof CustomsStatus];

export const CustomsTax = {
  LUT: 'LUT',
  IGST_PAID: 'IGST_PAID',
  NOT_APPLICABLE: 'NOT_APPLICABLE',
} as const;
export type CustomsTax = (typeof CustomsTax)[keyof typeof CustomsTax];

export const FieldCashKind = {
  TOPAY: 'TOPAY',
  PICKUP: 'PICKUP',
  OTHER: 'OTHER',
} as const;
export type FieldCashKind = (typeof FieldCashKind)[keyof typeof FieldCashKind];

export const FieldCashMode = {
  CASH: 'CASH',
  UPI: 'UPI',
} as const;
export type FieldCashMode = (typeof FieldCashMode)[keyof typeof FieldCashMode];

export const WalletTxnType = {
  RECHARGE: 'RECHARGE',
  DEBIT: 'DEBIT',
  REFUND: 'REFUND',
  ADJUST: 'ADJUST',
} as const;
export type WalletTxnType = (typeof WalletTxnType)[keyof typeof WalletTxnType];

export const OnlinePaymentStatus = {
  CREATED: 'CREATED',
  PAID: 'PAID',
  FAILED: 'FAILED',
} as const;
export type OnlinePaymentStatus = (typeof OnlinePaymentStatus)[keyof typeof OnlinePaymentStatus];
