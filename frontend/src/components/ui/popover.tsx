import type { ComponentProps } from 'react';
import { Popover as Primitive } from 'radix-ui';
import { cn } from 'cn';

export const Popover = Primitive.Root;
export const PopoverTrigger = Primitive.Trigger;
export function PopoverContent({ className, align = 'end', sideOffset = 8, ...props }: ComponentProps<typeof Primitive.Content>) {
  return (
    <Primitive.Portal>
      <Primitive.Content data-slot="popover-content" align={align} sideOffset={sideOffset} collisionPadding={12}
        className={cn('z-50 overflow-auto rounded-xl border border-(--line) bg-(--paper) text-sm text-(--ink) shadow-xl', className)}
        {...props} />
    </Primitive.Portal>
  );
}
