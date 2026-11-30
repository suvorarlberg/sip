import React from 'react';
import { Loader2 } from 'lucide-react';

export type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'success'
  | 'danger'
  | 'warning'
  | 'ghost'
  | 'outline';

export type ButtonSize = 'xs' | 'sm' | 'md' | 'lg';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  isLoading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  fullWidth?: boolean;
}

const VARIANT_STYLES: Record<ButtonVariant, string> = {
  primary:
    'bg-accent-600 hover:bg-accent-500 text-on-accent border border-accent-500/40',
  secondary:
    'bg-graphite-800 hover:bg-graphite-700 text-graphite-100 border border-graphite-700',
  success:
    'bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-500/40 shadow-md shadow-emerald-950/50',
  danger:
    'bg-rose-600/90 hover:bg-rose-500 text-white border border-rose-500/40 shadow-md shadow-rose-950/50',
  warning:
    'bg-amber-600 hover:bg-amber-500 text-white border border-amber-500/40 shadow-md shadow-amber-950/50',
  ghost:
    'bg-transparent hover:bg-graphite-800/70 text-graphite-300 hover:text-white border border-transparent',
  outline:
    'bg-graphite-900/60 hover:bg-graphite-800/80 text-graphite-200 border border-graphite-700/80 hover:border-graphite-600',
};

const SIZE_STYLES: Record<ButtonSize, string> = {
  xs: 'px-2.5 py-1 text-xs rounded-lg gap-1.5',
  sm: 'px-3 py-1.5 text-xs rounded-xl gap-1.5',
  md: 'px-4 py-2 text-sm rounded-xl gap-2',
  lg: 'px-5 py-2.5 text-base rounded-2xl gap-2.5',
};

export const Button: React.FC<ButtonProps> = ({
  variant = 'primary',
  size = 'md',
  isLoading = false,
  leftIcon,
  rightIcon,
  fullWidth = false,
  className = '',
  disabled,
  children,
  ...props
}) => {
  return (
    <button
      disabled={disabled || isLoading}
      className={`inline-flex items-center justify-center font-semibold transition-all duration-150 active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none cursor-pointer ${VARIANT_STYLES[variant]} ${SIZE_STYLES[size]} ${fullWidth ? 'w-full' : ''} ${className}`}
      {...props}
    >
      {isLoading ? <Loader2 className="w-4 h-4 animate-spin shrink-0" /> : leftIcon}
      {children}
      {!isLoading && rightIcon}
    </button>
  );
};
