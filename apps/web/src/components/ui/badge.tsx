import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded px-2 py-0.5 text-[12px] font-medium border transition-colors whitespace-nowrap',
  {
    variants: {
      variant: {
        default:
          'bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent-border)]',
        cobalt:
          'bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent-border)]',
        solid: 'bg-[var(--accent)] text-white border-[var(--accent)]',
        secondary:
          'bg-[var(--bg-canvas)] text-[var(--ink-secondary)] border-[var(--border-hairline)]',
        outline:
          'bg-[var(--bg-surface)] text-[var(--ink-primary)] border-[var(--border-strong)]',
        verified:
          'bg-[var(--verified-soft)] text-[var(--verified)] border-[var(--verified-border)]',
        warning:
          'bg-[var(--warning-soft)] text-[var(--warning)] border-[var(--warning-border)]',
        destructive:
          'bg-[var(--destructive-soft)] text-[var(--destructive)] border-[var(--destructive-border)]',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
