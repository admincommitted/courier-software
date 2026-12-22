import * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * Data table with the app's header and row look. A cell with className "r" is right-aligned (numbers), as before.
 * Variants of the old CSS still apply through className: "dense", "compact", "bill", "dims", "items-grid".
 */
export function Table({ className, ...props }: React.ComponentProps<'table'>) {
  return <table data-slot="table" className={cn('w-full border-collapse', className)} {...props} />;
}

export function TableHeader(props: React.ComponentProps<'thead'>) {
  return <thead data-slot="table-header" {...props} />;
}

export function TableBody(props: React.ComponentProps<'tbody'>) {
  return <tbody data-slot="table-body" {...props} />;
}

export function TableFooter({ className, ...props }: React.ComponentProps<'tfoot'>) {
  return <tfoot data-slot="table-footer" className={cn('[&_td]:bg-foot-bg [&_td]:font-semibold', className)} {...props} />;
}

export function TableRow({ className, ...props }: React.ComponentProps<'tr'>) {
  return <tr data-slot="table-row" className={cn('[&:hover>td]:bg-row-hover', className)} {...props} />;
}

const cell = 'border-b border-line px-[8px] py-[7px] text-left align-top [&.r]:text-right';

export function TableHead({ className, ...props }: React.ComponentProps<'th'>) {
  return (
    <th
      data-slot="table-head"
      className={cn(cell, 'border-b-2 border-th-line bg-th-bg text-[11px] font-semibold tracking-[.04em] text-th-ink uppercase', className)}
      {...props}
    />
  );
}

export function TableCell({ className, ...props }: React.ComponentProps<'td'>) {
  return <td data-slot="table-cell" className={cn(cell, className)} {...props} />;
}
