import React from 'react';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { SipArchivedSession } from '../types';
import { downloadWordFiles } from '../utils/export/sessionExport';
import { MotionText } from './AntragCard';
import { MotionTypeTag } from './MotionTypeTag';

interface ArchivedSessionInspectorModalProps {
  archive: SipArchivedSession | null;
  onClose: () => void;
}

/** Archivierte Sitzung ansehen. Hier lässt sich nichts ändern. */
export const ArchivedSessionInspectorModal: React.FC<ArchivedSessionInspectorModalProps> = ({
  archive,
  onClose,
}) => {
  if (!archive) return null;
  const { activityLog = [], antraege } = archive.sessionData;

  return (
    <Modal
      title={archive.sessionTitle}
      subtitle={`Archiviert am ${new Date(archive.archivedAt).toLocaleString('de-AT', {
        dateStyle: 'medium',
        timeStyle: 'short',
      })} von ${archive.archivedBy}`}
      maxWidth="4xl"
      onClose={onClose}
      footer={
        <Button onClick={() => void downloadWordFiles(archive.sessionData, false)}>
          Protokoll und Anträge herunterladen
        </Button>
      }
    >
      <div className="flex flex-col gap-5">
        <details className="rounded-lg border border-line">
          <summary className="min-h-11 cursor-pointer px-4 py-3 text-[17px] font-semibold">
            Protokoll ({activityLog.length})
          </summary>
          <ul className="flex flex-col gap-2 border-t border-line p-4 text-[15px]">
            {activityLog.length === 0 && <li className="text-muted">Keine Einträge.</li>}
            {activityLog.map((entry) => (
              <li key={entry.id} className="wrap-anywhere">
                <span className="text-muted">
                  {new Date(entry.timestamp).toLocaleTimeString('de-AT')}
                </span>{' '}
                <strong className="font-semibold">{entry.performedBy}:</strong> {entry.details}
              </li>
            ))}
          </ul>
        </details>

        <section className="flex flex-col gap-2">
          <h3 className="text-[17px] font-semibold">Anträge ({antraege.length})</h3>
          {antraege.map((motion) => (
            <details key={motion.id} className="rounded-lg border border-line bg-page">
              <summary className="flex min-h-11 cursor-pointer flex-wrap items-center gap-x-3 gap-y-2 p-3">
                <MotionTypeTag type={motion.type} />
                <span className="min-w-0 flex-1 basis-56 font-semibold wrap-anywhere">
                  {motion.title}
                </span>
                <span className="text-[15px] text-muted">
                  {motion.plenumResult === 'ANGENOMMEN'
                    ? 'Angenommen'
                    : motion.plenumResult === 'ABGELEHNT'
                      ? 'Abgelehnt'
                      : motion.notCalled
                        ? 'Nicht aufgerufen'
                        : ''}
                </span>
              </summary>
              <div className="flex flex-col gap-3 border-t border-line p-3">
                <p className="text-[15px] text-muted">
                  Von {motion.author}
                  {motion.claimedBy && `, geclaimt von ${motion.claimedBy}`}
                </p>
                <MotionText
                  text={motion.rede || motion.text || motion.content}
                  points={motion.forderungspunkte}
                />
              </div>
            </details>
          ))}
        </section>
      </div>
    </Modal>
  );
};
