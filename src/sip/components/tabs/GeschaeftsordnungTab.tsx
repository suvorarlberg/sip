import React from 'react';
import { BookOpen } from 'lucide-react';
import { SipUploadedDocument } from '../../types';
import { SipPdfViewer } from '../SipPdfViewer';
import { Button } from '../../../components/ui';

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
    <section className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <BookOpen className="h-6 w-6 text-emerald-400" />
            <span>Geschäftsordnung (GO)</span>
          </h2>
          <p className="text-xs sm:text-sm text-graphite-400 mt-0.5">
            Offizielle Geschäftsordnung des Schüler:innenparlaments
          </p>
        </div>
      </div>

      {goDocument ? (
        <SipPdfViewer url={goDocument.url} title={goDocument.title || 'Geschäftsordnung'} />
      ) : (
        <div className="rounded-3xl border border-graphite-800 bg-graphite-900 p-8 text-center">
          <BookOpen className="mx-auto h-12 w-12 text-graphite-600 mb-3" />
          <h3 className="text-base font-bold text-white mb-1">Keine Geschäftsordnung hinterlegt</h3>
          <p className="text-xs sm:text-sm text-graphite-400 max-w-md mx-auto">
            Für diese Sitzung wurde noch keine Geschäftsordnung hochgeladen. Die Strategieführung
            kann beim Starten einer neuen Sitzung im Archiv-Reiter eine GO-PDF bereitstellen.
          </p>
          <div className="mt-4 flex justify-center">
            <Button variant="secondary" size="sm" onClick={onReloadDocuments}>
              Dokumente aus Datenbank prüfen & laden
            </Button>
          </div>
        </div>
      )}
    </section>
  );
};
