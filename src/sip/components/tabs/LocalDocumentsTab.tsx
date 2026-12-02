import React from 'react';
import { ExternalLink } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { SipUploadedDocument } from '../../types';
import { openSipDocument } from '../../utils/sipDocumentService';
import { GoUpload } from '../GoUpload';
import { SipPdfViewer } from '../SipPdfViewer';

export interface LocalDocumentsTabProps {
  uploadedDocuments: SipUploadedDocument[];
  isStrictAdmin: boolean;
  onOpenParser: () => void;
  /** Fehlt, wenn die Person nichts hochladen darf */
  onUploadGo?: (file: File) => Promise<void>;
}

const DocumentGroup: React.FC<{
  title: string;
  documents: SipUploadedDocument[];
  empty: string;
  children?: React.ReactNode;
}> = ({ title, documents, empty, children }) => (
  <section className="flex flex-col gap-3 rounded-lg border border-line bg-panel p-4">
    <h2 className="text-[17px] font-semibold">{title}</h2>
    {documents.length === 0 && <p className="text-muted">{empty}</p>}
    {documents.map((doc) => (
      <Button
        key={doc.id}
        className="justify-between text-left"
        disabled={!doc.url}
        onClick={() => void openSipDocument(doc.url)}
      >
        <span className="min-w-0 wrap-anywhere">{doc.title}</span>
        <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
      </Button>
    ))}
    {children}
  </section>
);

export const LocalDocumentsTab: React.FC<LocalDocumentsTabProps> = ({
  uploadedDocuments = [],
  isStrictAdmin,
  onOpenParser,
  onUploadGo,
}) => {
  const byType = (type: SipUploadedDocument['doc_type']) =>
    uploadedDocuments.filter((doc) => doc.doc_type === type);
  const antragsmappe = byType('antragsmappe');
  const preview = antragsmappe[0];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[21px] font-bold">Unterlagen</h1>
        {isStrictAdmin && (
          <Button variant="primary" onClick={onOpenParser}>
            Unterlagen importieren
          </Button>
        )}
      </div>
      <div className="grid items-start gap-4 @2xl:grid-cols-3">
        <DocumentGroup
          title="Antragsmappe"
          documents={antragsmappe}
          empty="Noch keine Antragsmappe."
        />
        <DocumentGroup
          title="Strategie"
          documents={byType('strategie')}
          empty="Noch keine Strategie-Dateien."
        />
        <DocumentGroup
          title="Geschäftsordnung"
          documents={byType('go')}
          empty="Noch keine Geschäftsordnung."
        >
          {onUploadGo && <GoUpload hasGo={byType('go').length > 0} onUpload={onUploadGo} />}
        </DocumentGroup>
      </div>
      {preview?.url && (
        <section className="flex flex-col gap-3">
          <h2 className="text-[19px] font-bold wrap-anywhere">Vorschau: {preview.title}</h2>
          <SipPdfViewer url={preview.url} title={preview.title} />
        </section>
      )}
    </div>
  );
};
