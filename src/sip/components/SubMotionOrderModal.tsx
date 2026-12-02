import React, { useLayoutEffect, useRef, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { showMessage } from '../../components/ui/dialogs';
import { Modal } from '../../components/ui/Modal';
import { SipAntrag } from '../types';
import { cleanSubMotionTitle } from '../utils/sipAutoImporter';
import { MotionTypeTag } from './MotionTypeTag';

interface SubMotionOrderModalProps {
  motions: SipAntrag[];
  onClose: () => void;
  /** Bekommt alle Kennungen in der neuen Reihenfolge */
  onSave: (orderedIds: string[]) => Promise<void>;
}

/** Nebenanträge per Ziehen oder mit den Pfeilen sortieren. Gilt erst nach dem Speichern. */
export const SubMotionOrderModal: React.FC<SubMotionOrderModalProps> = ({
  motions,
  onClose,
  onSave,
}) => {
  const [order, setOrder] = useState<string[]>(() => motions.map((antrag) => antrag.id));
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ id: string; after: boolean } | null>(null);
  const itemRefs = useRef(new Map<string, HTMLDivElement>());
  const previousRects = useRef(new Map<string, DOMRect>());

  // Verschobene Einträge gleiten an ihren neuen Platz, außer bei reduzierter Bewegung
  useLayoutEffect(() => {
    const before = previousRects.current;
    previousRects.current = new Map();
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (const [id, element] of itemRefs.current) {
      const previous = before.get(id);
      if (!previous) continue;
      const current = element.getBoundingClientRect();
      const deltaX = previous.left - current.left;
      const deltaY = previous.top - current.top;
      if (deltaX === 0 && deltaY === 0) continue;
      element.animate(
        [{ transform: `translate(${deltaX}px, ${deltaY}px)` }, { transform: 'translate(0, 0)' }],
        { duration: 180, easing: 'cubic-bezier(0.2, 0, 0, 1)' },
      );
    }
  }, [order]);

  function move(sourceId: string, targetId: string, after: boolean) {
    if (!sourceId || sourceId === targetId) return;
    const next = [...order];
    const sourceIndex = next.indexOf(sourceId);
    if (sourceIndex < 0 || !next.includes(targetId)) return;
    next.splice(sourceIndex, 1);
    next.splice(next.indexOf(targetId) + (after ? 1 : 0), 0, sourceId);
    if (next.every((id, index) => id === order[index])) return;
    previousRects.current = new Map(
      [...itemRefs.current.entries()].map(([id, element]) => [id, element.getBoundingClientRect()]),
    );
    setOrder(next);
  }

  async function save() {
    const currentIds = motions.map((antrag) => antrag.id);
    // Inzwischen dazugekommene Nebenanträge hinten anhängen
    const orderedIds = [
      ...order.filter((id) => currentIds.includes(id)),
      ...currentIds.filter((id) => !order.includes(id)),
    ];
    try {
      await onSave(orderedIds);
    } catch (error) {
      console.error('Nebenantragsreihenfolge konnte nicht gespeichert werden:', error);
      showMessage('Die neue Reihenfolge konnte nicht gespeichert werden.', 'no');
    }
  }

  return (
    <Modal
      title="Nebenanträge sortieren"
      subtitle="Ziehen oder die Pfeile benutzen. Gilt erst nach dem Speichern."
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Abbrechen</Button>
          <Button variant="primary" onClick={() => void save()}>
            Reihenfolge speichern
          </Button>
        </>
      }
    >
      <div className="space-y-2">
        {order.map((antragId, index) => {
          const antrag = motions.find((item) => item.id === antragId);
          if (!antrag) return null;
          const title = cleanSubMotionTitle(antrag.title);
          return (
            <div
              key={antrag.id}
              ref={(element) => {
                if (element) itemRefs.current.set(antrag.id, element);
                else itemRefs.current.delete(antrag.id);
              }}
              draggable
              onDragStart={(event) => {
                event.dataTransfer.effectAllowed = 'move';
                event.dataTransfer.setData('text/plain', antrag.id);
                setDraggedId(antrag.id);
              }}
              onDragOver={(event) => {
                event.preventDefault();
                event.dataTransfer.dropEffect = 'move';
                const sourceId = draggedId || event.dataTransfer.getData('text/plain');
                if (!sourceId || sourceId === antrag.id) return;
                const rect = event.currentTarget.getBoundingClientRect();
                const after = event.clientY > rect.top + rect.height / 2;
                setDropTarget({ id: antrag.id, after });
                move(sourceId, antrag.id, after);
              }}
              onDrop={(event) => {
                event.preventDefault();
                setDraggedId(null);
                setDropTarget(null);
              }}
              onDragEnd={() => {
                setDraggedId(null);
                setDropTarget(null);
              }}
              className={`relative flex cursor-grab items-center gap-2.5 rounded-lg border border-line bg-page px-3 py-2 text-fg active:cursor-grabbing ${
                draggedId === antrag.id ? 'opacity-40' : ''
              } ${
                dropTarget?.id === antrag.id
                  ? dropTarget.after
                    ? 'border-b-2 border-b-accent-500'
                    : 'border-t-2 border-t-accent-500'
                  : ''
              }`}
            >
              <MotionTypeTag type={antrag.type} />
              <span className="min-w-0 flex-1 wrap-anywhere">{title}</span>
              {([-1, 1] as const).map((step) => {
                const neighbour = order[index + step];
                return (
                  <Button
                    key={step}
                    className="w-11 shrink-0 px-0"
                    disabled={!neighbour}
                    aria-label={`${title} nach ${step < 0 ? 'oben' : 'unten'}`}
                    onClick={() => move(antrag.id, neighbour, step > 0)}
                  >
                    {step < 0 ? '↑' : '↓'}
                  </Button>
                );
              })}
            </div>
          );
        })}
      </div>
    </Modal>
  );
};
