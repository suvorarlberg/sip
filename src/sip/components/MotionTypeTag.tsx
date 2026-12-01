import React from 'react';
import {
  FileText,
  Gavel,
  HelpCircle,
  MessageSquare,
  MicOff,
  Minus,
  Pencil,
  Plus,
  Square,
} from 'lucide-react';
import { ANTRAG_TYPE_CONFIG, AntragType } from '../types';

const ICONS: Record<AntragType, typeof Plus> = {
  HAUPTANTRAG: FileText,
  AAA: Pencil,
  EA: Plus,
  SA: Minus,
  WM: MessageSquare,
  DIREKTE_FRAGE: HelpCircle,
  ENDE_DEBATTE: Square,
  ENDE_REDNER: MicOff,
  SONSTIGES: Gavel,
};

/** Antragstyp mit Symbol und Kürzel, bewusst ohne eigene Farbe */
export const MotionTypeTag: React.FC<{ type: AntragType }> = ({ type }) => {
  const config = ANTRAG_TYPE_CONFIG[type] || ANTRAG_TYPE_CONFIG.SONSTIGES;
  const Icon = ICONS[type] || Gavel;
  return (
    <span
      title={config.label}
      className="inline-flex min-w-16 shrink-0 items-center gap-1.5 rounded-md border border-control px-2 py-1 text-[15px] leading-tight font-bold"
    >
      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{config.shortLabel}</span>
    </span>
  );
};
