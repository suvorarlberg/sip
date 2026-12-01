import React, { useRef, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Notice } from '../../components/ui/Field';
import { getDocumentErrorMessage } from '../utils/sipDocumentService';

interface GoUploadProps {
  hasGo: boolean;
  onUpload: (file: File) => Promise<void>;
  /** Schon ausgewählte Datei, zum Beispiel im Importfenster */
  file?: File | null;
  /** Bei mehreren Knöpfen auf einer Seite soll nur einer hervorgehoben sein */
  primary?: boolean;
}

/** Lädt die Geschäftsordnung (PDF) für die laufende Sitzung hoch */
export const GoUpload: React.FC<GoUploadProps> = ({ hasGo, onUpload, file, primary = false }) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'no'; text: string } | null>(null);

  async function upload(selected: File) {
    if (!selected.name.toLowerCase().endsWith('.pdf')) {
      setMessage({ tone: 'no', text: 'Bitte wähle eine PDF-Datei aus.' });
      return;
    }
    setIsUploading(true);
    setMessage(null);
    try {
      await onUpload(selected);
      setMessage({ tone: 'ok', text: `„${selected.name}“ ist hochgeladen.` });
    } catch (err) {
      console.error('Geschäftsordnung konnte nicht hochgeladen werden:', err);
      setMessage({
        tone: 'no',
        text: `Hochladen hat nicht geklappt. ${getDocumentErrorMessage(err)}`,
      });
    } finally {
      setIsUploading(false);
    }
  }

  return (
    <div className="flex min-w-0 flex-col items-start gap-3">
      <input
        ref={inputRef}
        type="file"
        accept=".pdf,application/pdf"
        className="hidden"
        onChange={(e) => {
          const selected = e.target.files?.[0];
          if (selected) void upload(selected);
          e.target.value = '';
        }}
      />
      <div className="flex flex-wrap gap-2">
        {file && (
          <Button disabled={isUploading} onClick={() => void upload(file)}>
            <span className="min-w-0 wrap-anywhere">„{file.name}“ hochladen</span>
          </Button>
        )}
        <Button
          variant={primary ? 'primary' : undefined}
          disabled={isUploading}
          onClick={() => inputRef.current?.click()}
        >
          {isUploading
            ? 'Wird hochgeladen …'
            : hasGo
              ? 'Andere GO hochladen (PDF)'
              : 'GO hochladen (PDF)'}
        </Button>
      </div>
      {message && <Notice tone={message.tone}>{message.text}</Notice>}
    </div>
  );
};
