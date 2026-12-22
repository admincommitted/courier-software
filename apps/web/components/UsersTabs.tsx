'use client';

import { usePathname } from 'next/navigation';
import { LinkTabs } from '@/components/ui';
import { can } from '@/lib/api';

export default function UsersTabs() {
  const path = usePathname();
  const tabs = [
    { href: '/users', label: 'All users', perm: 'users:view' },
    { href: '/users/form', label: 'New user', perm: 'users:create' },
    { href: '/users/roles', label: 'Roles & rights', perm: 'roles:view' },
  ];
  return <LinkTabs tabs={tabs.filter((t) => can(t.perm))} active={path} />;
}
