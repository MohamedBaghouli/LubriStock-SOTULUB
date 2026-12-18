import type { ComponentProps } from 'react';
import { cn } from 'cn';

// Skeleton shadcn/ui adapté aux couleurs des deux thèmes.
export function Skeleton({ className, ...props }: ComponentProps<'i'>) {
  return (
    <i
      aria-hidden="true"
      data-slot="skeleton"
      className={cn('block animate-pulse rounded-md bg-(--line) motion-reduce:animate-none', className)}
      {...props}
    />
  );
}
