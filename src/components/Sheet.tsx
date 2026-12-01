import { useEffect, useRef } from 'react';

interface Props {
  title: string;
  kicker?: string;
  onClose: () => void;
  children: React.ReactNode;
  onBack?: () => void;
}

/** Bottom sheet on phones, centred card on wider screens. */
export default function Sheet({ title, kicker, onClose, onBack, children }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  return (
    <div className="sheet-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <header className="sheet__head">
          {onBack ? (
            <button className="icon-btn" onClick={onBack} aria-label="Back">
              ←
            </button>
          ) : (
            <span className="sheet__spacer" />
          )}
          <div className="sheet__titles">
            {kicker && <div className="kicker">{kicker}</div>}
            <h2>{title}</h2>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            ×
          </button>
        </header>
        <div className="sheet__body">{children}</div>
      </div>
    </div>
  );
}
