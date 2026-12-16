import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X, type LucideIcon } from 'lucide-react';
import { IC } from './icons';

export function Button({ children, onClick, kind = 'default', disabled, small, wide, type = 'button', icon: Icon }: {
  children?: ReactNode; onClick?: () => void; kind?: 'default' | 'primary' | 'danger' | 'ghost'; disabled?: boolean; small?: boolean; wide?: boolean; type?: 'button' | 'submit'; icon?: LucideIcon;
}) {
  return (
    <button type={type} className={`btn ${kind}${small ? ' small' : ''}${wide ? ' wide' : ''}`} disabled={disabled} onClick={onClick}>
      {Icon && <Icon size={small ? 15 : 17} strokeWidth={2} aria-hidden />}
      {children}
    </button>
  );
}

/** A grouped section with an optional small icon and title. */
export function Card({ title, right, children, className, icon: Icon }: { title?: ReactNode; right?: ReactNode; children: ReactNode; className?: string; icon?: LucideIcon }) {
  return (
    <section className={`card${className ? ' ' + className : ''}`}>
      {(title || right) && (
        <div className="card-head">
          <h2>{Icon && <Icon {...IC} size={16} aria-hidden />}{title}</h2>
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

export function Modal({ title, onClose, children, footer }: { title: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return createPortal(
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="grabber" aria-hidden />
        <div className="modal-head"><b>{title}</b><button className="x" onClick={onClose} aria-label="Close"><X size={18} strokeWidth={2} /></button></div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

/** Segmented control. */
export function Seg<T extends string>({ value, options, onPick }: { value: T; options: { id: T; label: ReactNode }[]; onPick: (v: T) => void }) {
  return (
    <div className="seg" role="tablist">
      {options.map((o) => <button type="button" role="tab" aria-selected={o.id === value} key={o.id} className={o.id === value ? 'on' : ''} onClick={() => onPick(o.id)}>{o.label}</button>)}
    </div>
  );
}

export function Label({ text, hint, children, count }: { text: ReactNode; hint?: ReactNode; children: ReactNode; count?: [number, number] }) {
  return (
    <label className="field">
      <span className="field-label">{text}{count && <i className={count[0] > count[1] ? 'over' : ''}>{count[0]}/{count[1]}</i>}</span>
      {children}
      {hint && <span className="hint">{hint}</span>}
    </label>
  );
}

/** A labelled on/off switch. */
export function Toggle({ checked, onChange, children, hint }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode; hint?: ReactNode }) {
  return (
    <label className="check">
      <span className="check-text">{children}{hint && <span className="hint">{hint}</span>}</span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

export function timeAgo(ms: number, now = Date.now()): string {
  const s = Math.round((now - ms) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: new Date(ms).getFullYear() === new Date(now).getFullYear() ? undefined : 'numeric' });
}
