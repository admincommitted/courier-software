import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * Button. Each variant also carries its old class name (primary, danger, link) because page styles still
 * target them (e.g. ".shell button:not(.link)"), so the look stays exactly the same.
 */
export const buttonVariants = cva(
  '[font:inherit] cursor-pointer rounded-ui border border-field bg-white px-[14px] py-[7px] disabled:cursor-default disabled:opacity-[.55]',
  {
    variants: {
      variant: {
        default: '',
        primary: 'primary border-brand bg-brand text-brand-ink',
        danger: 'danger border-[#f0c2bd] text-bad',
        link: 'link border-0 bg-transparent p-0 text-brand',
        'link-danger': 'link danger border-0 bg-transparent p-0 text-bad',
      },
    },
    defaultVariants: { variant: 'default' },
  },
);

export interface ButtonProps extends React.ComponentProps<'button'>, VariantProps<typeof buttonVariants> {
  /** Render the child element (e.g. a label or Link) with the button look. */
  asChild?: boolean;
}

export function Button({ className, variant, asChild = false, type, ...props }: ButtonProps) {
  const Comp = asChild ? Slot : 'button';
  return <Comp data-slot="button" type={asChild ? undefined : (type ?? 'button')} className={cn(buttonVariants({ variant }), className)} {...props} />;
}
