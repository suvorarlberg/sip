import React from 'react';
import { Search, X } from 'lucide-react';

export interface TextInputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  leftIcon?: React.ReactNode;
}

export const TextInput: React.FC<TextInputProps> = ({
  label,
  error,
  leftIcon,
  className = '',
  ...props
}) => {
  return (
    <div className="w-full space-y-1">
      {label && <label className="block text-sm font-medium text-graphite-300">{label}</label>}
      <div className="relative flex items-center">
        {leftIcon && <span className="absolute left-3 text-graphite-500">{leftIcon}</span>}
        <input
          className={`w-full bg-graphite-950/90 border ${
            error ? 'border-no' : 'border-graphite-800 focus:border-accent-500'
          } rounded-lg px-3.5 py-2 text-sm text-fg placeholder-graphite-500 focus:outline-none transition-colors ${
            leftIcon ? 'pl-9' : ''
          } ${className}`}
          {...props}
        />
      </div>
      {error && <p className="text-sm text-no">{error}</p>}
    </div>
  );
};

export interface SearchInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
}

export const SearchInput: React.FC<SearchInputProps> = ({
  value,
  onChange,
  placeholder = 'Suchen...',
  className = '',
}) => {
  return (
    <div className={`relative flex items-center ${className}`}>
      <Search className="w-4 h-4 text-graphite-400 absolute left-3.5 pointer-events-none" />
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full bg-graphite-950/80 border border-graphite-800 focus:border-accent-500 rounded-lg pl-10 pr-8 py-2 text-sm text-fg placeholder-graphite-500 focus:outline-none transition-colors"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          className="absolute right-2.5 p-1 text-graphite-400 hover:text-fg cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
};
