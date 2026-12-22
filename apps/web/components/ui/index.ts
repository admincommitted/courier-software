/** The app's UI kit (shadcn-style, Tailwind). Import from '@/components/ui'. */
export { Alert, alertVariants, ErrorBox } from './alert';
export { Badge } from './badge';
export { Button, buttonVariants, type ButtonProps } from './button';
export { ButtonLink, buttonLinkVariants } from './button-link';
export { Card, CardTitle } from './card';
export { fieldClass, Input, NativeSelect, Textarea } from './input';
export { Label } from './label';
export { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from './table';
export { LinkTabs } from './tabs';

// data hooks, kept here so existing imports keep working
export { useAction } from '@/hooks/use-action';
export { useApi } from '@/hooks/use-api';
