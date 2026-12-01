import React, { useRef, useState } from 'react';
import { Button } from '../../../components/ui/Button';
import { Notice } from '../../../components/ui/Field';
import { SipUploadedDocument } from '../../types';
import { getDocumentErrorMessage } from '../../utils/sipDocumentService';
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
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<'upload' | 'reload' | null>(null);
  const [message, setMessage] = useState<{ tone: 'ok' | 'no' | 'info'; text: string } | null>(null);
  const goDocument = uploadedDocuments?.find((doc) => doc.doc_type === 'go');

  async function handleUpload(file: File) {
    if (!onUpload) return;
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      setMessage({ tone: 'no', text: 'Bitte wähle eine PDF-Datei aus.' });
      return;
    }
    setBusy('upload');
    setMessage(null);
    try {
      await onUpload(file);
      setMessage({ tone: 'ok', text: `„${file.name}“ ist hochgeladen.` });
    } catch (err) {
      console.error('Geschäftsordnung konnte nicht hochgeladen werden:', err);
      setMessage({ tone: 'no', text: `Hochladen hat nicht geklappt. ${getDocumentErrorMessage(err)}` });
    } finally {
      setBusy(null);
    }
  }

  async function handleReload() {
    setBusy('reload');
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
      setBusy(null);
    }
  }

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[21px] font-bold">Geschäftsordnung</h1>
        {onUpload && (
          <>
            <input
              ref={inputRef}
              type="file"
              accept=".pdf,application/pdf"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleUpload(file);
                e.target.value = '';
              }}
            />
            <Button
              variant={goDocument ? undefined : 'primary'}
              disabled={busy !== null}
              onClick={() => inputRef.current?.click()}
            >
              {busy === 'upload'
                ? 'Wird hochgeladen …'
                : goDocument
                  ? 'Andere PDF hochladen'
                  : 'PDF hochladen'}
            </Button>
          </>
        )}
      </div>
      {message && <Notice tone={message.tone}>{message.text}</Notice>}
      {goDocument ? (
        <SipPdfViewer url={goDocument.url} title={goDocument.title || 'Geschäftsordnung'} />
      ) : (
        <div className="flex flex-col items-start gap-3">
          <p className="max-w-[65ch] text-muted">
            Für diese Sitzung gibt es noch keine Geschäftsordnung.
            {onUpload && ' Du kannst sie hier als PDF hochladen.'}
          </p>
          <Button disabled={busy !== null} onClick={() => void handleReload()}>
            {busy === 'reload' ? 'Wird geladen …' : 'Noch einmal laden'}
          </Button>
        </div>
      )}
    </section>
  );
};
