import React from 'react';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { SipAntrag } from '../types';

interface BlurryMotionModalProps {
  antrag: SipAntrag;
  onViewNow: () => void;
  onDismiss: () => void;
}

/** Erscheint bei Mitgliedern und Gästen, sobald ein Hauptantrag aufgerufen wird */
export const BlurryMotionModal: React.FC<BlurryMotionModalProps> = ({
  antrag,
  onViewNow,
  onDismiss,
}) => (
  <Modal
    title="Neuer Antrag aufgerufen"
    maxWidth="lg"
    onClose={onDismiss}
    footer={
      <>
        <Button className="flex-1" onClick={onDismiss}>
          Später
        </Button>
        <Button variant="primary" className="flex-1" onClick={onViewNow}>
          Jetzt ansehen
        </Button>
      </>
    }
  >
    <h3 className="text-[23px] leading-tight font-bold text-balance wrap-anywhere">
      {antrag.title}
    </h3>
    <p className="mt-2 text-muted">Hauptantrag von {antrag.author}</p>
  </Modal>
);
