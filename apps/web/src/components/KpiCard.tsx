import { type LucideIcon } from 'lucide-react';
import { Card, CardContent } from './ui/card';
import { cn } from '@/lib/utils';

export type KpiAccent =
  | 'primary'
  | 'blue'
  | 'indigo'
  | 'purple'
  | 'emerald'
  | 'amber'
  | 'teal';

export interface KpiCardProps {
  label: string;
  value: string | number;
  hint?: string;
  icon: LucideIcon;
  accent?: KpiAccent;
  className?: string;
}

const ACCENT_MAP: Record<
  KpiAccent,
  { bar: string; label: string; iconBox: string }
> = {
  primary: {
    bar: 'bg-primary',
    label: 'text-primary',
    iconBox: 'bg-primary/10 text-primary',
  },
  blue: {
    bar: 'bg-blue-600',
    label: 'text-blue-600 dark:text-blue-400',
    iconBox: 'bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400',
  },
  indigo: {
    bar: 'bg-indigo-600',
    label: 'text-indigo-600 dark:text-indigo-400',
    iconBox:
      'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400',
  },
  purple: {
    bar: 'bg-purple-600',
    label: 'text-purple-600 dark:text-purple-400',
    iconBox:
      'bg-purple-50 dark:bg-purple-950/50 text-purple-600 dark:text-purple-400',
  },
  emerald: {
    bar: 'bg-emerald-600',
    label: 'text-emerald-600 dark:text-emerald-400',
    iconBox:
      'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400',
  },
  amber: {
    bar: 'bg-amber-500',
    label: 'text-amber-600 dark:text-amber-400',
    iconBox:
      'bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400',
  },
  teal: {
    bar: 'bg-teal-600',
    label: 'text-teal-600 dark:text-teal-400',
    iconBox: 'bg-teal-50 dark:bg-teal-950/50 text-teal-600 dark:text-teal-400',
  },
};

export default function KpiCard({
  label,
  value,
  hint,
  icon: Icon,
  accent = 'indigo',
  className,
}: KpiCardProps) {
  const styles = ACCENT_MAP[accent];

  return (
    <Card
      className={cn(
        'border-slate-200/90 dark:border-slate-800/80 hover:shadow-md transition-shadow relative overflow-hidden group',
        className,
      )}
    >
      <div className={cn('absolute top-0 left-0 right-0 h-[3px]', styles.bar)} />
      <CardContent className="p-5 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p
            className={cn(
              'text-xs font-semibold uppercase tracking-wider truncate',
              styles.label,
            )}
          >
            {label}
          </p>
          <p className="text-3xl font-extrabold text-foreground mt-1 truncate">
            {value}
          </p>
          {hint && (
            <span className="text-[11px] text-muted-foreground mt-0.5 inline-block truncate max-w-full">
              {hint}
            </span>
          )}
        </div>
        <div className={cn('p-3 rounded-xl shrink-0', styles.iconBox)}>
          <Icon className="w-6 h-6" />
        </div>
      </CardContent>
    </Card>
  );
}
