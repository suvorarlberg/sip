import React, { useState } from 'react';
import { Button } from '../../../components/ui/Button';
import { Notice } from '../../../components/ui/Field';
import { SipUploadedDocument } from '../../types';
import { getDocumentErrorMessage } from '../../utils/sipDocumentService';
import { GoUpload } from '../GoUpload';
import { SipPdfViewer } from '../SipPdfViewer';

export interface GeschaeftsordnungTabProps {
  uploadedDocuments?: SipUploadedDocument[];
  onReloadDocuments: () => Promise<SipUploadedDocument[]>;
  /** Fehlt, wenn die Person nichts hochladen darf */
  onUpload?: (file: File) => Promise<void>;
}

export const GeschaeftsordnungTab: React.FC<GeschaeftsordnungTabProps> = ({
  uploadedDocuments,
  onReloadDocuments,
  onUpload,
}) => {
  const [isReloading, setIsReloading] = useState(false);
  const [message, setMessage] = useState<{ tone: 'info' | 'no'; text: string } | null>(null);
  const goDocument = uploadedDocuments?.find((doc) => doc.doc_type === 'go');

  async function handleReload() {
    setIsReloading(true);
    setMessage(null);
    try {
      const docs = await onReloadDocuments();
      if (!docs.some((doc) => doc.doc_type === 'go')) {
        setMessage({
          tone: 'info',
          text: 'Auf dem Server gibt es für diese Sitzung keine Geschäftsordnung.',
        });
      }
    } catch (err) {
      console.error('Dokumente konnten nicht geladen werden:', err);
      setMessage({ tone: 'no', text: `Laden hat nicht geklappt. ${getDocumentErrorMessage(err)}` });
    } finally {
      setIsReloading(false);
    }
  }

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-[21px] font-bold">Geschäftsordnung</h1>
      {!goDocument && (
        <p className="max-w-[65ch] text-muted">
          Für diese Sitzung gibt es noch keine Geschäftsordnung.
          {onUpload && ' Du kannst sie hier als PDF hochladen.'}
        </p>
      )}
      {onUpload && (
        <GoUpload hasGo={Boolean(goDocument)} onUpload={onUpload} primary={!goDocument} />
      )}
      {goDocument ? (
        <SipPdfViewer url={goDocument.url} title={goDocument.title || 'Geschäftsordnung'} />
      ) : (
        <div className="flex flex-col items-start gap-3">
          <Button disabled={isReloading} onClick={() => void handleReload()}>
            {isReloading ? 'Wird geladen …' : 'Noch einmal laden'}
          </Button>
          {message && <Notice tone={message.tone}>{message.text}</Notice>}
        </div>
      )}
    </section>
  );
};
