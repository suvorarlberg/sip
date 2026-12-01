import React from 'react';
import { Clock, ShieldCheck, Star, User } from 'lucide-react';
import type { MemberAccount } from '../../types';

type Role = NonNullable<MemberAccount['role']>;

const ROLES: Record<Role, { label: string; icon: typeof User; className: string }> = {
  admin: { label: 'Admin', icon: ShieldCheck, className: 'bg-transparent text-fg border-control' },
  strategie: {
    label: 'Strategieführung',
    icon: Star,
    className: 'bg-role-strategie text-role-strategie-text border-role-strategie-line',
  },
  mitglied: {
    label: 'Mitglied',
    icon: User,
    className: 'bg-role-mitglied text-role-mitglied-text border-role-mitglied-line',
  },
  gast: {
    label: 'Gast',
    icon: Clock,
    className: 'bg-role-gast text-role-gast-text border-role-gast-line',
  },
};

/** Rolle mit Symbol, Text und Farbe. Nie nur an der Farbe erkennbar. */
export const RoleBadge: React.FC<{ role?: Role }> = ({ role = 'mitglied' }) => {
  const { label, icon: Icon, className } = ROLES[role];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border-2 px-2 py-0.5 text-sm font-semibold whitespace-nowrap ${className}`}
    >
      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
};
