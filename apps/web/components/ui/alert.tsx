import { cva, type VariantProps } from 'class-variance-authority';
import * as React from 'react';
import { cn } from '@/lib/utils';

/** Message box: error (red), notice (blue) or warn (amber). Keeps the old .error / .notice classes. */
export const alertVariants = cva('mb-[12px] rounded-ui border px-[12px] py-[8px]', {
  variants: {
    variant: {
      error: 'error border-[#f5c9c4] bg-[#fdf0ef] text-bad',
      notice: 'notice border-[#c3dff2] bg-[#eaf4fb] text-[#0b4a6f]',
      warn: 'notice warn border-[#f3d9a4] bg-[#fff6e5] text-[#7a4b00]',
    },
  },
  defaultVariants: { variant: 'notice' },
});

export function Alert({ className, variant, ...props }: React.ComponentProps<'div'> & VariantProps<typeof alertVariants>) {
  return <div data-slot="alert" role={variant === 'error' ? 'alert' : undefined} className={cn(alertVariants({ variant }), className)} {...props} />;
}

/** Shows an error message, or nothing when there is none. */
export function ErrorBox({ error }: { error?: string | null }) {
  return error ? <Alert variant="error">{error}</Alert> : null;
}
