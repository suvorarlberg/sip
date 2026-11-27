import React from 'react';

export interface GlassCardProps extends React.HTMLAttributes<HTMLDivElement> {
  glow?: 'none' | 'indigo' | 'sky' | 'emerald' | 'amber' | 'rose';
  padding?: 'none' | 'sm' | 'md' | 'lg';
  interactive?: boolean;
}

const GLOW_STYLES = {
  none: 'border-slate-800/80',
  indigo: 'border-indigo-500/40 shadow-lg shadow-indigo-950/30',
  sky: 'border-sky-500/40 shadow-lg shadow-sky-950/30',
  emerald: 'border-emerald-500/40 shadow-lg shadow-emerald-950/30',
  amber: 'border-amber-500/40 shadow-lg shadow-amber-950/30',
  rose: 'border-rose-500/40 shadow-lg shadow-rose-950/30',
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
      className={`bg-slate-900/70 backdrop-blur-xl border rounded-2xl transition-all duration-200 ${GLOW_STYLES[glow]} ${PADDING_STYLES[padding]} ${
        interactive ? 'hover:border-slate-700 hover:bg-slate-900/90 cursor-pointer' : ''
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
          <div className="w-10 h-10 rounded-xl bg-indigo-500/10 border border-indigo-500/30 flex items-center justify-center text-indigo-400 shrink-0">
            {icon}
          </div>
        )}
        <div>
          <h2 className="text-lg font-bold text-white tracking-tight">{title}</h2>
          {subtitle && <p className="text-xs text-slate-400">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex items-center gap-2 flex-wrap">{actions}</div>}
    </div>
  );
};
