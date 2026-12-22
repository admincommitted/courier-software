import * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * A form field: the caption with its input inside, stacked (the usual "<label>Name<input /></label>" of the app).
 *   <Label>Search<Input value={q} onChange={...} /></Label>
 */
export function Label({ className, ...props }: React.ComponentProps<'label'>) {
  return <label data-slot="label" className={cn('flex flex-col gap-[4px] text-[12px] text-muted', className)} {...props} />;
}
