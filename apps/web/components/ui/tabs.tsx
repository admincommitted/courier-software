import Link from 'next/link';
import * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * Page tabs that are links (reports, users...). The selected tab has a teal underline.
 *   <LinkTabs tabs={[{ href: '/reports', label: 'Summary' }, ...]} active="/reports" />
 */
export function LinkTabs({ tabs, active, className }: { tabs: { href: string; label: React.ReactNode }[]; active: string; className?: string }) {
  return (
    <nav data-slot="tabs" className={cn('tabs mb-[14px] flex flex-wrap gap-[4px] border-b border-line', className)}>
      {tabs.map((t) => (
        <Link
          key={t.href}
          href={t.href}
          className={cn(
            '-mb-px border-b-2 border-transparent px-[14px] py-[8px] font-medium text-muted hover:text-brand hover:no-underline',
            t.href === active && 'on border-b-teal text-brand',
          )}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
