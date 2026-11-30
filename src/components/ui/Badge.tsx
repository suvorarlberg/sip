import React from 'react';
import { ANTRAG_TYPE_CONFIG, AntragType } from '../../sip/types';

export type BadgeVariant =
  | 'default'
  | 'indigo'
  | 'sky'
  | 'emerald'
  | 'amber'
  | 'rose'
  | 'purple'
  | 'cyan';

export interface BadgeProps {
  variant?: BadgeVariant;
  antragType?: AntragType;
  size?: 'xs' | 'sm' | 'md';
  dot?: boolean;
  icon?: React.ReactNode;
  className?: string;
  children?: React.ReactNode;
}

const BADGE_VARIANTS: Record<BadgeVariant, string> = {
  default: 'bg-graphite-800/80 text-graphite-300 border-graphite-700',
  indigo: 'bg-accent-500/15 text-accent-300 border-accent-500/35',
  sky: 'bg-accent-500/15 text-accent-300 border-accent-500/35',
  emerald: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
  amber: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
  rose: 'bg-rose-500/15 text-rose-300 border-rose-500/35',
  purple: 'bg-purple-500/15 text-purple-300 border-purple-500/35',
  cyan: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/35',
};

const DOT_COLORS: Record<BadgeVariant, string> = {
  default: 'bg-graphite-400',
  indigo: 'bg-accent-400',
  sky: 'bg-accent-400',
  emerald: 'bg-emerald-400',
  amber: 'bg-amber-400',
  rose: 'bg-rose-400',
  purple: 'bg-purple-400',
  cyan: 'bg-cyan-400',
};

const BADGE_SIZES = {
  xs: 'px-2 py-0.5 text-[10px] rounded-md gap-1',
  sm: 'px-2.5 py-0.5 text-xs rounded-lg gap-1.5',
  md: 'px-3 py-1 text-xs rounded-xl gap-1.5',
};

export const Badge: React.FC<BadgeProps> = ({
  variant = 'default',
  antragType,
  size = 'sm',
  dot = false,
  icon,
  className = '',
  children,
}) => {
  const typeConfig = antragType ? ANTRAG_TYPE_CONFIG[antragType] : null;
  const colorStyle = typeConfig ? typeConfig.badgeColor : BADGE_VARIANTS[variant];

  return (
    <span
      className={`inline-flex items-center font-semibold border tracking-wide ${colorStyle} ${BADGE_SIZES[size]} ${className}`}
    >
      {dot && <span className={`w-1.5 h-1.5 rounded-full ${DOT_COLORS[variant]}`} />}
      {icon}
      {children ?? typeConfig?.shortLabel}
    </span>
  );
};
