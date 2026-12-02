import React, { useState, useRef } from 'react';
import { Button } from '../../components/ui/Button';
import { Field, fieldClass, Notice } from '../../components/ui/Field';
import { SipMeme } from '../types';
import { askConfirm, showMessage } from '../../components/ui/dialogs';

interface MemeFeedTabProps {
  memes: SipMeme[];
  currentUserName: string;
  isStrategieLeader?: boolean;
  onAddMeme: (meme: { author: string; imageUrl: string; caption: string }) => Promise<void>;
  onReactMeme: (memeId: string, emoji: string) => void;
  onDeleteMeme?: (memeId: string) => void;
}

const POPULAR_EMOJIS = ['😂', '🔥', '💀', '👏', '💯', '🤝', '👀'];

export const MemeFeedTab: React.FC<MemeFeedTabProps> = ({
  memes,
  currentUserName,
  isStrategieLeader,
  onAddMeme,
  onReactMeme,
  onDeleteMeme,
}) => {
  const [caption, setCaption] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [selectedFilePreview, setSelectedFilePreview] = useState<string | null>(null);
  const [isPosting, setIsPosting] = useState(false);
  const [postError, setPostError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Komprimiert hochgeladene Bilder auf max 800px Breite/Höhe via HTML5 Canvas
  function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (readerEvent) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxDim = 800;
        let width = img.width;
        let height = img.height;

        if (width > height && width > maxDim) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else if (height > maxDim) {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          const compressed = canvas.toDataURL('image/jpeg', 0.82);
          setSelectedFilePreview(compressed);
          setImageUrl(compressed);
        }
      };
      if (typeof readerEvent.target?.result === 'string') {
        img.src = readerEvent.target.result;
      }
    };
    reader.readAsDataURL(file);
  }

  async function handlePostMeme(e: React.FormEvent) {
    e.preventDefault();
    if (isPosting) return;
    const finalImage = selectedFilePreview || imageUrl.trim();
    if (!finalImage) {
      showMessage('Bitte lade ein Bild hoch oder gib eine Bild-URL ein.', 'no');
      return;
    }

    setPostError(null);
    setIsPosting(true);
    try {
      await onAddMeme({
        author: currentUserName,
        imageUrl: finalImage,
        caption: caption.trim() || 'SiP Meme',
      });
    } catch (err: any) {
      setPostError(err?.message || 'Das Meme konnte nicht hochgeladen werden.');
      return;
    } finally {
      setIsPosting(false);
    }

    setCaption('');
    setImageUrl('');
    setSelectedFilePreview(null);
    setShowUrlInput(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <section className="flex flex-col gap-4 rounded-lg border border-line bg-panel p-4 sm:p-5">
        <h1 className="text-[21px] font-bold">Meme hochladen</h1>
        <form onSubmit={handlePostMeme} className="flex flex-col gap-4">
          {postError && <Notice tone="no">{postError}</Notice>}

          {selectedFilePreview && (
            <div className="flex flex-col items-start gap-2">
              <img
                src={selectedFilePreview}
                alt="Vorschau deines Memes"
                className="max-h-60 max-w-full rounded-lg"
              />
              <Button
                onClick={() => {
                  setSelectedFilePreview(null);
                  setImageUrl('');
                  if (fileInputRef.current) fileInputRef.current.value = '';
                }}
              >
                Bild entfernen
              </Button>
            </div>
          )}
          {showUrlInput && !selectedFilePreview && (
            <Field label="Link zum Bild">
              <input
                type="url"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="https://…"
                className={fieldClass}
              />
            </Field>
          )}
          <Field label="Text zum Meme (freiwillig)">
            <input
              type="text"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              className={fieldClass}
            />
          </Field>

          <input
            type="file"
            ref={fileInputRef}
            accept="image/*"
            onChange={handleFileSelect}
            aria-label="Bild auswählen"
            className="hidden"
          />
          <div className="flex flex-wrap justify-between gap-2">
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => fileInputRef.current?.click()}>Bild auswählen</Button>
              {!selectedFilePreview && (
                <Button aria-expanded={showUrlInput} onClick={() => setShowUrlInput(!showUrlInput)}>
                  Link verwenden
                </Button>
              )}
            </div>
            <Button
              type="submit"
              variant="primary"
              isLoading={isPosting}
              disabled={!selectedFilePreview && !imageUrl.trim()}
            >
              Hochladen
            </Button>
          </div>
        </form>
      </section>

      {memes.length === 0 && <p className="text-muted">Es gibt noch keine Memes.</p>}
      {memes.map((meme) => (
        <article key={meme.id} className="overflow-hidden rounded-lg border border-line bg-panel">
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
            <p className="text-[15px] text-muted">
              <strong className="font-semibold text-fg">{meme.author}</strong>,{' '}
              {new Date(meme.createdAt).toLocaleTimeString('de-AT', {
                hour: '2-digit',
                minute: '2-digit',
              })}{' '}
              Uhr
            </p>
            {isStrategieLeader && onDeleteMeme && (
              <Button
                variant="quiet"
                onClick={async () => {
                  if (
                    await askConfirm({
                      message: 'Dieses Meme wirklich löschen?',
                      confirmLabel: 'Löschen',
                      danger: true,
                    })
                  )
                    onDeleteMeme(meme.id);
                }}
              >
                Löschen
              </Button>
            )}
          </div>
          <img
            src={meme.imageUrl}
            alt={meme.caption || `Meme von ${meme.author}`}
            className="max-h-[70vh] w-full bg-page object-contain"
            loading="lazy"
          />
          {meme.caption && <p className="px-4 pt-3 wrap-anywhere">{meme.caption}</p>}
          <div className="flex flex-wrap gap-2 p-4">
            {POPULAR_EMOJIS.map((emoji) => {
              const users = meme.reactions?.[emoji] || [];
              const hasReacted = users.includes(currentUserName);
              return (
                <Button
                  key={emoji}
                  aria-pressed={hasReacted}
                  aria-label={`${emoji}, ${users.length}`}
                  title={users.length > 0 ? users.join(', ') : undefined}
                  onClick={() => onReactMeme(meme.id, emoji)}
                  className={hasReacted ? 'border-fg bg-raised ring-1 ring-fg' : ''}
                >
                  {emoji} {users.length > 0 && users.length}
                </Button>
              );
            })}
          </div>
        </article>
      ))}
    </div>
  );
};
