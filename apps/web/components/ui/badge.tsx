import * as React from 'react';
import { cn } from '@/lib/utils';

type Tone = 'ok' | 'bad' | 'warn' | 'brand' | 'neutral' | 'violet' | 'filed' | 'refund' | 'queued' | 'draft' | 'urgent' | 'submitted';

const TONES: Record<Tone, string> = {
  ok: 'bg-ok-soft text-ok',
  bad: 'bg-bad-soft text-bad',
  warn: 'bg-warn-soft text-warn',
  brand: 'bg-brand-soft text-brand',
  neutral: 'bg-neutral-soft text-neutral-ink',
  violet: 'bg-violet-soft text-violet-ink',
  filed: 'bg-violet-soft text-[#5b3fa3]',
  refund: 'bg-[#f1ecff] text-[#5b3fc0]',
  queued: 'bg-[#eaf2fb] text-brand',
  draft: 'bg-[#f2f4f7] text-muted',
  urgent: 'bg-bad text-white',
  submitted: 'bg-[#e8f0fb] text-[#2b5d9b]',
};

/** Status value -> colour (the old .badge.<STATUS> rules). Anything not listed is neutral grey. */
const STATUS_TONE: Record<string, Tone> = {
  ...Object.fromEntries(
    ['DELIVERED', 'PICKED', 'RECEIVED', 'MATCHED', 'ACTIVE', 'CREDIT_NOTE', 'RECEIPT', 'PAYMENT', 'RESOLVED', 'WON', 'DONE', 'SENT', 'CLEARED', 'W-RECHARGE', 'PAID'].map((s) => [s, 'ok']),
  ),
  ...Object.fromEntries(['CANCELLED', 'RTO', 'UNDELIVERED', 'FAILED', 'HIGHER', 'NOT_FOUND', 'DUPLICATE', 'LOST', 'HIGH', 'SHORT', 'LOW'].map((s) => [s, 'bad'])),
  ...Object.fromEntries(['ON_HOLD', 'LOWER', 'NO_COST', 'WAITING_CUSTOMER', 'MEDIUM', 'SKIPPED', 'HELD', 'PENDING', 'W-ADJUST', 'PARTIAL'].map((s) => [s, 'warn'])),
  ...Object.fromEntries(
    ['IN_TRANSIT', 'OUT_FOR_DELIVERY', 'MANIFESTED', 'DISPATCHED', 'INVOICE', 'BILL', 'DEBIT_NOTE', 'OPEN', 'NEW', 'TODO', 'READY', 'W-DEBIT'].map((s) => [s, 'brand']),
  ),
  ...Object.fromEntries(['IN_PROGRESS', 'CONTACTED', 'QUOTED', 'NEGOTIATION'].map((s) => [s, 'violet'])),
  CLOSED: 'neutral',
  CREATED: 'neutral',
  FILED: 'filed',
  'W-REFUND': 'refund',
  QUEUED: 'queued',
  DRAFT: 'draft',
  URGENT: 'urgent',
  SUBMITTED: 'submitted',
};

type BadgeProps = React.ComponentProps<'span'> & {
  /** Status value: picks the colour and is shown with "_" as spaces when there are no children. */
  value: string;
  /** Force a colour instead of the one of the value. */
  tone?: Tone;
};

/** Small status pill. Keeps the old "badge <VALUE>" classes for page styles that target them (.einv .badge.einv-...). */
export function Badge({ value, tone, className, children, ...props }: BadgeProps) {
  return (
    <span
      data-slot="badge"
      className={cn('badge inline-block rounded-[10px] px-[8px] py-[2px] text-[11px] font-semibold', value, TONES[tone ?? STATUS_TONE[value] ?? 'neutral'], className)}
      {...props}
    >
      {children ?? value.replace(/_/g, ' ')}
    </span>
  );
}
