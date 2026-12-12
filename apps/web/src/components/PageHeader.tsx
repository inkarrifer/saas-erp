import { type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, type LucideIcon } from 'lucide-react';
import { Badge } from './ui/badge';

export interface PageHeaderProps {
  title: string | ReactNode;
  subtitle?: string | ReactNode;
  icon?: LucideIcon;
  badge?: string | ReactNode;
  backTo?: string;
  backLabel?: string;
  actions?: ReactNode;
  className?: string;
  variant?: 'primary' | 'teal' | 'indigo' | 'purple' | 'emerald';
}

const variantStyles: Record<string, string> = {
  primary:
    'bg-gradient-to-r from-primary/10 via-primary/5 to-transparent border-primary/20 dark:border-primary/15',
  indigo:
    'bg-gradient-to-r from-indigo-500/10 via-purple-500/5 to-transparent border-indigo-100 dark:border-indigo-950/40',
  teal: 'bg-gradient-to-r from-teal-500/10 via-emerald-500/5 to-transparent border-teal-100 dark:border-teal-950/40',
  purple:
    'bg-gradient-to-r from-purple-500/10 via-indigo-500/5 to-transparent border-purple-100 dark:border-purple-950/40',
  emerald:
    'bg-gradient-to-r from-emerald-500/10 via-teal-500/5 to-transparent border-emerald-100 dark:border-emerald-950/40',
};

const badgeStyles: Record<string, string> = {
  primary: 'bg-primary/5 text-primary border-primary/25',
  indigo:
    'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800',
  teal: 'bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border-teal-200 dark:border-teal-800',
  purple:
    'bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800',
  emerald:
    'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
};

const iconStyles: Record<string, string> = {
  primary: 'bg-primary/10 text-primary border-primary/20',
  indigo:
    'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 border-indigo-200/60 dark:border-indigo-800/50',
  teal: 'bg-teal-50 dark:bg-teal-950/60 text-teal-600 dark:text-teal-400 border-teal-200/60 dark:border-teal-800/50',
  purple:
    'bg-purple-50 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400 border-purple-200/60 dark:border-purple-800/50',
  emerald:
    'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border-emerald-200/60 dark:border-emerald-800/50',
};

export default function PageHeader({
  title,
  subtitle,
  icon: Icon,
  badge,
  backTo,
  backLabel,
  actions,
  className = '',
  variant = 'primary',
}: PageHeaderProps) {
  const gradientClass = variantStyles[variant] || variantStyles.primary;
  const badgeClass = badgeStyles[variant] || badgeStyles.primary;
  const iconClass = iconStyles[variant] || iconStyles.primary;

  return (
    <div
      className={`flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2.5 sm:gap-3.5 p-3 sm:px-4.5 sm:py-2.5 rounded-xl border transition-all ${gradientClass} ${className}`}
    >
      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
        {backTo && (
          <Link
            to={backTo}
            title={backLabel || 'Volver'}
            className="p-1.5 rounded-lg bg-background/80 hover:bg-background border border-border/60 hover:border-border text-muted-foreground hover:text-foreground transition-colors shrink-0 shadow-sm"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </Link>
        )}

        {Icon && (
          <div className={`p-2 rounded-lg border shrink-0 shadow-sm ${iconClass}`}>
            <Icon className="h-4.5 w-4.5" />
          </div>
        )}

        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg sm:text-xl font-extrabold tracking-tight text-foreground truncate">
              {title}
            </h1>
            {badge && (
              <Badge
                variant="outline"
                className={`text-[10.5px] font-semibold py-0.5 px-2 rounded-full shrink-0 ${badgeClass}`}
              >
                {badge}
              </Badge>
            )}
          </div>
          {subtitle && (
            <p className="text-[11.5px] text-muted-foreground mt-0.5 truncate max-w-2xl">
              {subtitle}
            </p>
          )}
        </div>
      </div>

      {actions && (
        <div className="flex flex-wrap items-center gap-2 self-stretch sm:self-auto shrink-0 mt-1 sm:mt-0">
          {actions}
        </div>
      )}
    </div>
  );
}
