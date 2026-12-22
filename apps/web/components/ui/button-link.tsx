import { cva, type VariantProps } from 'class-variance-authority';
import Link from 'next/link';
import * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * A link that looks like a button. Two looks existed: "button" (a.button: lighter background on hover)
 * and "btn" (a.btn, portal: slightly darker on hover). The old class names stay on the element.
 */
export const buttonLinkVariants = cva(
  'inline-block rounded-ui border border-field bg-white px-[14px] py-[7px] text-fg hover:no-underline',
  {
    variants: {
      look: {
        button: 'button hover:bg-[#f6f9fc]',
        btn: 'btn hover:brightness-[.97]',
      },
      variant: {
        default: '',
        primary: 'primary border-brand bg-brand text-brand-ink hover:bg-brand',
        /** selected (a.button.on) */
        on: 'on border-brand bg-brand text-white hover:bg-brand',
      },
    },
    defaultVariants: { look: 'button', variant: 'default' },
  },
);

type Props = React.ComponentProps<typeof Link> & VariantProps<typeof buttonLinkVariants>;

export function ButtonLink({ className, look, variant, ...props }: Props) {
  return <Link data-slot="button-link" className={cn(buttonLinkVariants({ look, variant }), className)} {...props} />;
}
