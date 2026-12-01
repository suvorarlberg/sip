import React from 'react';

export interface GlassCardProps extends React.HTMLAttributes<HTMLDivElement> {
  glow?: 'none' | 'indigo' | 'sky' | 'emerald' | 'amber' | 'rose';
  padding?: 'none' | 'sm' | 'md' | 'lg';
  interactive?: boolean;
}

const GLOW_STYLES = {
  none: 'border-line',
  indigo: 'border-line',
  sky: 'border-line',
  emerald: 'border-ok',
  amber: 'border-control',
  rose: 'border-no',
};

const PADDING_STYLES = {
  none: 'p-0',
  sm: 'p-3.5',
  md: 'p-5',
  lg: 'p-6',
};

export const GlassCard: React.FC<GlassCardProps> = ({
  glow = 'none',
  padding = 'md',
  interactive = false,
  className = '',
  children,
  ...props
}) => {
  return (
    <div
      className={`bg-panel border rounded-lg transition-all duration-200 ${GLOW_STYLES[glow]} ${PADDING_STYLES[padding]} ${
        interactive ? 'hover:border-graphite-700 hover:bg-raised cursor-pointer' : ''
      } ${className}`}
      {...props}
    >
      {children}
    </div>
  );
};

export interface SectionHeaderProps {
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}

export const SectionHeader: React.FC<SectionHeaderProps> = ({
  title,
  subtitle,
  icon,
  actions,
  className = '',
}) => {
  return (
    <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${className}`}>
      <div className="flex items-center gap-3">
        {icon && (
          <div className="w-10 h-10 rounded-lg bg-raised border border-control flex items-center justify-center text-fg shrink-0">
            {icon}
          </div>
        )}
        <div>
          <h2 className="text-lg font-bold text-fg tracking-tight">{title}</h2>
          {subtitle && <p className="text-sm text-graphite-400">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex items-center gap-2 flex-wrap">{actions}</div>}
    </div>
  );
};
