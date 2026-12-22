import * as React from 'react';
import { cn } from '@/lib/utils';

/** The white panel of every screen. Keeps the "panel" class: page styles still adjust it (.panel.compact, .dash-grid .panel...). */
export function Card({ className, ...props }: React.ComponentProps<'div'>) {
  return <div data-slot="card" className={cn('panel mb-[16px] rounded-ui border border-line bg-panel p-[16px]', className)} {...props} />;
}

/** Section heading inside a card (an h2: dot + brand colour from the base styles). */
export function CardTitle({ className, ...props }: React.ComponentProps<'h2'>) {
  return <h2 data-slot="card-title" className={className} {...props} />;
}
