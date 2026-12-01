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

const NEUTRAL = 'bg-transparent text-fg border-control';
const BADGE_VARIANTS: Record<BadgeVariant, string> = {
  default: NEUTRAL,
  indigo: NEUTRAL,
  sky: NEUTRAL,
  emerald: 'bg-transparent text-ok border-ok',
  amber: NEUTRAL,
  rose: 'bg-transparent text-no border-no',
  purple: NEUTRAL,
  cyan: NEUTRAL,
};

const DOT_COLORS: Record<BadgeVariant, string> = {
  default: 'bg-control',
  indigo: 'bg-control',
  sky: 'bg-control',
  emerald: 'bg-ok',
  amber: 'bg-control',
  rose: 'bg-no',
  purple: 'bg-control',
  cyan: 'bg-control',
};

const BADGE_SIZES = {
  xs: 'px-2 py-0.5 text-sm rounded-md gap-1',
  sm: 'px-2.5 py-0.5 text-sm rounded-lg gap-1.5',
  md: 'px-3 py-1 text-sm rounded-lg gap-1.5',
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
