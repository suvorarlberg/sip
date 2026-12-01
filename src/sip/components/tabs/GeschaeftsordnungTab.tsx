import React from 'react';
import { Button } from '../../../components/ui/Button';
import { SipUploadedDocument } from '../../types';
import { SipPdfViewer } from '../SipPdfViewer';

export interface GeschaeftsordnungTabProps {
  uploadedDocuments?: SipUploadedDocument[];
  onReloadDocuments: () => void;
}

export const GeschaeftsordnungTab: React.FC<GeschaeftsordnungTabProps> = ({
  uploadedDocuments,
  onReloadDocuments,
}) => {
  const goDocument = uploadedDocuments?.find((doc) => doc.doc_type === 'go');

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-[21px] font-bold">Geschäftsordnung</h1>
      {goDocument ? (
        <SipPdfViewer url={goDocument.url} title={goDocument.title || 'Geschäftsordnung'} />
      ) : (
        <div className="flex flex-col items-start gap-3">
          <p className="max-w-[65ch] text-muted">
            Für diese Sitzung gibt es noch keine Geschäftsordnung. Du kannst sie im Archiv beim
            Starten einer neuen Sitzung als PDF hochladen.
          </p>
          <Button onClick={onReloadDocuments}>Noch einmal laden</Button>
        </div>
      )}
    </section>
  );
};
