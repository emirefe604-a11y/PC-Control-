import { useEffect, useRef, useState } from 'react';

const EMOJIS = ['👍', '❤️', '😂', '🔥', '😮', '😢'];

interface Props {
  onPick: (emoji: string) => void;
}

export default function EmojiPicker({ onPick }: Props) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button
        type="button"
        className="icon-btn"
        title="Emoji ekle"
        onClick={() => setOpen((v) => !v)}
      >
        😊
      </button>
      {open && (
        <div className="emoji-pop" style={{ bottom: '40px', left: 0 }}>
          {EMOJIS.map((e) => (
            <button
              key={e}
              type="button"
              onClick={() => {
                onPick(e);
                setOpen(false);
              }}
            >
              {e}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export { EMOJIS };
