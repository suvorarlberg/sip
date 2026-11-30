import React from 'react';
import {
  HardDriveUpload,
  FileText,
  Upload,
  ExternalLink,
  CheckCircle2,
  Sparkles,
  BookOpen,
} from 'lucide-react';
import { SipUploadedDocument } from '../../types';
import { GlassCard, SectionHeader, Button, Badge } from '../../../components/ui';
import { SipPdfViewer } from '../SipPdfViewer';
import { openSipDocument } from '../../utils/sipDocumentService';

export interface LocalDocumentsTabProps {
  uploadedDocuments: SipUploadedDocument[];
  isStrictAdmin: boolean;
  onOpenParser: () => void;
}

export const LocalDocumentsTab: React.FC<LocalDocumentsTabProps> = ({
  uploadedDocuments = [],
  isStrictAdmin,
  onOpenParser,
}) => {
  const antragsmappeDoc = uploadedDocuments.find((d) => d.doc_type === 'antragsmappe');
  const strategieDocs = uploadedDocuments.filter((d) => d.doc_type === 'strategie');
  const goDoc = uploadedDocuments.find((d) => d.doc_type === 'go');

  return (
    <div className="space-y-5">
      <GlassCard padding="md" glow="indigo">
        <SectionHeader
          icon={<HardDriveUpload className="w-5 h-5" />}
          title="SiP-Unterlagen & Lokaler Dokumenten-Importer"
          subtitle="Direkte lokale Verarbeitung von Antragsmappe (PDF) & Strategie-Dokumenten (DOCX)"
          actions={
            isStrictAdmin ? (
              <Button
                variant="primary"
                size="sm"
                leftIcon={<Upload className="w-4 h-4" />}
                onClick={onOpenParser}
              >
                Lokalen Importer & Zuordnungs-Vorschau öffnen
              </Button>
            ) : undefined
          }
        />
      </GlassCard>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <GlassCard padding="md" glow={antragsmappeDoc ? 'emerald' : 'none'}>
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold uppercase tracking-wider text-graphite-400">
              Antragsmappe (PDF)
            </span>
            {antragsmappeDoc ? (
              <Badge variant="emerald">Hinterlegt</Badge>
            ) : (
              <Badge variant="default">Via Importer</Badge>
            )}
          </div>
          {antragsmappeDoc ? (
            <div className="space-y-2">
              <p className="text-sm font-semibold text-white truncate">{antragsmappeDoc.title}</p>
              <a
                href={antragsmappeDoc.url}
                onClick={(e) => {
                  e.preventDefault();
                  void openSipDocument(antragsmappeDoc.url);
                }}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-xs text-accent-400 hover:underline"
              >
                <span>PDF öffnen</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          ) : (
            <p className="text-xs text-graphite-400">
              Über den Button „Lokalen Importer öffnen“ kannst du jederzeit die aktuelle
              PDF-Antragsmappe direkt vom Computer einlesen.
            </p>
          )}
        </GlassCard>

        <GlassCard padding="md" glow={strategieDocs.length > 0 ? 'indigo' : 'none'}>
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold uppercase tracking-wider text-graphite-400">
              Strategie-Dateien (DOCX)
            </span>
            <Badge variant="indigo">{strategieDocs.length} Dateien</Badge>
          </div>
          {strategieDocs.length > 0 ? (
            <ul className="space-y-1.5 max-h-28 overflow-y-auto text-xs text-graphite-300">
              {strategieDocs.map((doc) => (
                <li key={doc.id} className="flex items-center gap-2 truncate">
                  <CheckCircle2 className="w-3.5 h-3.5 text-accent-400 shrink-0" />
                  <span className="truncate">{doc.title}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-graphite-400">
              Strategie-Word-Dateien (.docx) werden lokal mit der Antragsmappe verknüpft.
            </p>
          )}
        </GlassCard>

        <GlassCard padding="md" glow={goDoc ? 'sky' : 'none'}>
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold uppercase tracking-wider text-graphite-400">
              Geschäftsordnung (GO)
            </span>
            {goDoc ? <Badge variant="sky">Aktiv</Badge> : <Badge variant="default">Optional</Badge>}
          </div>
          {goDoc ? (
            <div className="space-y-2">
              <p className="text-sm font-semibold text-white truncate">{goDoc.title}</p>
              <a
                href={goDoc.url}
                onClick={(e) => {
                  e.preventDefault();
                  void openSipDocument(goDoc.url);
                }}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-xs text-accent-400 hover:underline"
              >
                <span>GO öffnen</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          ) : (
            <p className="text-xs text-graphite-400">
              Die Geschäftsordnung kann beim Anlegen einer neuen Sitzung als PDF hinterlegt werden.
            </p>
          )}
        </GlassCard>
      </div>

      {antragsmappeDoc?.url && (
        <div className="space-y-3">
          <h3 className="text-sm font-bold text-graphite-200 flex items-center gap-2">
            <FileText className="w-4 h-4 text-accent-400" />
            <span>Vorschau: {antragsmappeDoc.title}</span>
          </h3>
          <SipPdfViewer url={antragsmappeDoc.url} title={antragsmappeDoc.title} />
        </div>
      )}
    </div>
  );
};
