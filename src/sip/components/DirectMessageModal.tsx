import React, { useState, useEffect } from 'react';
import { Button } from '../../components/ui/Button';
import { Field, fieldClass, Notice } from '../../components/ui/Field';
import { Modal } from '../../components/ui/Modal';
import { DirectMessagePriority, SipDirectMessage } from '../types';
import { askConfirm } from '../../components/ui/dialogs';

const PRIORITIES: Record<DirectMessagePriority, { label: string; heading: string }> = {
  info: { label: 'Hinweis', heading: 'Hinweis der Strategieführung' },
  important: { label: 'Wichtig', heading: 'Wichtige Nachricht der Strategieführung' },
  urgent: { label: 'Dringend', heading: 'Dringende Nachricht der Strategieführung' },
};

function formatTime(value?: string | null): string {
  return value
    ? new Date(value).toLocaleTimeString('de-AT', { hour: '2-digit', minute: '2-digit' })
    : '';
}

/** Erscheint auf allen Geräten, außer bei der Person, die sie gesendet hat */
export const DirectMessageOverlayModal: React.FC<{
  message: SipDirectMessage;
  onDismiss: () => void;
}> = ({ message, onDismiss }) => {
  const priority = PRIORITIES[message.priority] || PRIORITIES.important;
  return (
    <Modal
      title={message.title || priority.heading}
      subtitle={message.title ? priority.heading : undefined}
      maxWidth="lg"
      onClose={onDismiss}
      footer={
        <Button variant="primary" fullWidth onClick={onDismiss}>
          Verstanden
        </Button>
      }
    >
      <p className="text-[17px] whitespace-pre-wrap wrap-anywhere">{message.content}</p>
      <p className="mt-4 text-[15px] text-muted">
        Von {message.author}
        {message.publishedAt && `, ${formatTime(message.publishedAt)} Uhr`}
      </p>
    </Modal>
  );
};

interface DirectMessageComposerModalProps {
  currentUserName: string;
  directMessages: SipDirectMessage[];
  activeDirectMessage: SipDirectMessage | null;
  initialDraft?: SipDirectMessage | null;
  onClose: () => void;
  /** Fehlt bei Mitgliedern und Gästen: Sie können nur direkt senden */
  onSaveDraft?: (data: {
    id?: string;
    title: string;
    content: string;
    author: string;
    priority: DirectMessagePriority;
  }) => Promise<void>;
  onPublishNow: (data: {
    id?: string;
    title: string;
    content: string;
    author: string;
    priority: DirectMessagePriority;
  }) => Promise<void>;
  onPublishExisting?: (messageId: string) => Promise<void>;
  /** Fehlt, wenn die Person Nachrichten an alle nicht löschen darf */
  onDeleteMessage?: (messageId: string) => Promise<void>;
  onClearActiveOverlay: () => Promise<void>;
  /** Titel, wenn keiner eingegeben wird */
  defaultTitle?: string;
}

export const DirectMessageComposerModal: React.FC<DirectMessageComposerModalProps> = ({
  currentUserName,
  directMessages,
  activeDirectMessage,
  initialDraft,
  onClose,
  onSaveDraft,
  onPublishNow,
  onPublishExisting,
  onDeleteMessage,
  onClearActiveOverlay,
  defaultTitle = 'Wichtige Mitteilung der Strategieführung',
}) => {
  const [editingId, setEditingId] = useState<string | undefined>(initialDraft?.id);
  const [title, setTitle] = useState(initialDraft?.title || '');
  const [content, setContent] = useState(initialDraft?.content || '');
  const [priority, setPriority] = useState<DirectMessagePriority>(
    initialDraft?.priority || 'important',
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);

  useEffect(() => {
    if (initialDraft) {
      setEditingId(initialDraft.id);
      setTitle(initialDraft.title);
      setContent(initialDraft.content);
      setPriority(initialDraft.priority || 'important');
    }
  }, [initialDraft]);

  const drafts = directMessages.filter((m) => m.status === 'draft');
  const publishedHistory = directMessages.filter((m) => m.status === 'published');

  function resetForm() {
    setEditingId(undefined);
    setTitle('');
    setContent('');
    setPriority('important');
  }

  async function handleSaveAsDraft() {
    if (!content.trim() || !onSaveDraft) return;
    setIsSubmitting(true);
    try {
      await onSaveDraft({
        id: editingId,
        title: title.trim() || defaultTitle,
        content: content.trim(),
        author: currentUserName,
        priority,
      });
      resetForm();
      setFeedbackBanner('Der Entwurf ist gespeichert. Du kannst ihn jederzeit senden.');
      setTimeout(() => setFeedbackBanner(null), 4000);
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleSendImmediately(e: React.FormEvent) {
    e.preventDefault();
    if (!content.trim()) return;
    setIsSubmitting(true);
    try {
      await onPublishNow({
        id: editingId,
        title: title.trim() || defaultTitle,
        content: content.trim(),
        author: currentUserName,
        priority,
      });
      resetForm();
      onClose();
    } finally {
      setIsSubmitting(false);
    }
  }

  async function sendExisting(messageId: string) {
    if (!onPublishExisting) return;
    await onPublishExisting(messageId);
    onClose();
  }

  function handleLoadDraftForEdit(msg: SipDirectMessage) {
    setEditingId(msg.id);
    setTitle(msg.title);
    setContent(msg.content);
    setPriority(msg.priority || 'important');
    setFeedbackBanner(null);
  }

  return (
    <Modal
      title={editingId ? 'Nachricht bearbeiten' : 'Nachricht an alle'}
      maxWidth="2xl"
      onClose={onClose}
    >
      <div className="flex flex-col gap-6">
        {feedbackBanner && <Notice tone="ok">{feedbackBanner}</Notice>}

        {activeDirectMessage && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-control p-3.5">
            <p className="min-w-0 flex-1 basis-56 wrap-anywhere">
              <strong className="font-semibold">Wird gerade angezeigt:</strong>{' '}
              {activeDirectMessage.title}
            </p>
            <Button onClick={() => void onClearActiveOverlay()}>Nicht mehr anzeigen</Button>
          </div>
        )}

        <form onSubmit={handleSendImmediately} className="flex flex-col gap-4">
          <fieldset>
            <legend className="mb-1 text-[15px] text-muted">Wie wichtig ist sie?</legend>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {(Object.keys(PRIORITIES) as DirectMessagePriority[]).map((key) => {
                const isSelected = priority === key;
                return (
                  <Button
                    key={key}
                    aria-pressed={isSelected}
                    onClick={() => setPriority(key)}
                    className={isSelected ? 'border-fg bg-raised font-semibold ring-1 ring-fg' : ''}
                  >
                    {PRIORITIES[key].label}
                  </Button>
                );
              })}
            </div>
          </fieldset>
          <Field label="Titel (freiwillig)">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className={fieldClass}
            />
          </Field>
          <Field label="Nachricht">
            <textarea
              rows={5}
              required
              value={content}
              onChange={(e) => setContent(e.target.value)}
              className={fieldClass}
            />
          </Field>
          <p className="text-[15px] text-muted">
            Die Nachricht erscheint sofort auf allen Geräten, ohne Ton.
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            {editingId && <Button onClick={resetForm}>Bearbeiten abbrechen</Button>}
            {onSaveDraft && (
              <Button
                disabled={!content.trim() || isSubmitting}
                onClick={() => void handleSaveAsDraft()}
              >
                Entwurf speichern
              </Button>
            )}
            <Button type="submit" variant="primary" disabled={!content.trim() || isSubmitting}>
              An alle senden
            </Button>
          </div>
        </form>

        {drafts.length > 0 && (
          <MessageList title={`Entwürfe (${drafts.length})`} messages={drafts}>
            {(message) => (
              <>
                <Button onClick={() => handleLoadDraftForEdit(message)}>Bearbeiten</Button>
                <Button onClick={() => void sendExisting(message.id)}>Senden</Button>
                {onDeleteMessage && <DeleteButton message={message} onDelete={onDeleteMessage} />}
              </>
            )}
          </MessageList>
        )}
        {publishedHistory.length > 0 && (onPublishExisting || onDeleteMessage) && (
          <MessageList title="Zuletzt gesendet" messages={publishedHistory.slice(0, 8)}>
            {(message) => (
              <>
                {onPublishExisting && (
                  <Button onClick={() => void sendExisting(message.id)}>Noch einmal senden</Button>
                )}
                {onDeleteMessage && <DeleteButton message={message} onDelete={onDeleteMessage} />}
              </>
            )}
          </MessageList>
        )}
      </div>
    </Modal>
  );
};

const MessageList: React.FC<{
  title: string;
  messages: SipDirectMessage[];
  children: (message: SipDirectMessage) => React.ReactNode;
}> = ({ title, messages, children }) => (
  <section className="flex flex-col gap-2 border-t border-line pt-4">
    <h3 className="text-[17px] font-semibold">{title}</h3>
    {messages.map((message) => (
      <div
        key={message.id}
        className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line p-3.5"
      >
        <div className="min-w-0 flex-1 basis-60">
          <p className="font-semibold wrap-anywhere">{message.title}</p>
          <p className="line-clamp-2 text-[15px] text-muted">{message.content}</p>
          <p className="text-[15px] text-muted">
            {(PRIORITIES[message.priority] || PRIORITIES.important).label}, von {message.author}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">{children(message)}</div>
      </div>
    ))}
  </section>
);

const DeleteButton: React.FC<{
  message: SipDirectMessage;
  onDelete: (messageId: string) => Promise<void>;
}> = ({ message, onDelete }) => (
  <Button
    variant="no"
    onClick={async () => {
      if (
        await askConfirm({
          message: `„${message.title}“ wirklich löschen?`,
          confirmLabel: 'Löschen',
          danger: true,
        })
      )
        void onDelete(message.id);
    }}
  >
    Löschen
  </Button>
);
