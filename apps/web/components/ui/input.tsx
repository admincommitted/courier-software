import * as React from 'react';
import { cn } from '@/lib/utils';

/** Same box for text inputs, selects and text areas. Inside the admin shell, styles/app.css sets the compact height. */
export const fieldClass =
  '[font:inherit] min-w-0 rounded-ui border border-field bg-white px-[9px] py-[7px] text-fg focus:border-brand focus:outline-2 focus:outline-focus focus:outline-solid';

export function Input({ className, ...props }: React.ComponentProps<'input'>) {
  return <input data-slot="input" className={cn(fieldClass, className)} {...props} />;
}

/** Native dropdown (keeps the browser's own list, like before). */
export function NativeSelect({ className, ...props }: React.ComponentProps<'select'>) {
  return <select data-slot="native-select" className={cn(fieldClass, className)} {...props} />;
}

export function Textarea({ className, ...props }: React.ComponentProps<'textarea'>) {
  return <textarea data-slot="textarea" className={cn(fieldClass, className)} {...props} />;
}
