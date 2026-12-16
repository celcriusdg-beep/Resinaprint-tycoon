import { useRef, useState, type ReactNode } from 'react';
import { timeTag } from './discord';
import { FONTS, fontSelection, insert, prefixLines, toFont, toPlain, wrap, type Edit } from './fancy';
import { md } from './Preview';
import { emojiCode, emojiUrl } from './emoji';
import { useStore } from './store';
import { Button, Modal } from './ui';
import { Bold, Clock, Code, EyeOff, Heading1, Heading2, Heading3, Italic, Link, List, Quote, Smile, Strikethrough, Underline } from 'lucide-react';

type El = HTMLInputElement | HTMLTextAreaElement;

/**
 * A text box with a formatting bar. Multi-line boxes get Discord formatting (bold, headers, spoilers…);
 * every box gets "Aa" special letters, which also work in titles.
 */
export function RichInput({ value, onChange, multiline, rows, placeholder, plain }: { value: string; onChange: (v: string) => void; multiline?: boolean; rows?: number; placeholder?: string; plain?: boolean }) {
  const ref = useRef<El>(null);
  const [fonts, setFonts] = useState(false);
  const [stamp, setStamp] = useState(false);
  const [link, setLink] = useState(false);
  const [emojis, setEmojis] = useState(false);

  const sel = () => {
    const el = ref.current;
    return el ? { start: el.selectionStart ?? value.length, end: el.selectionEnd ?? value.length } : { start: value.length, end: value.length };
  };
  const apply = (e: Edit) => {
    onChange(e.value);
    requestAnimationFrame(() => {
      const el = ref.current;
      if (!el) return;
      el.focus({ preventScroll: true });
      el.setSelectionRange(e.start, e.end);
    });
  };
  const w = (before: string, after = before, ph = 'text') => { const { start, end } = sel(); apply(wrap(value, start, end, before, after, ph)); };
  const pre = (p: string) => { const { start, end } = sel(); apply(prefixLines(value, start, end, p)); };
  const selected = () => { const { start, end } = sel(); return value.slice(start, end); };

  // Keep the keyboard and selection when tapping a toolbar button.
  const keep = (e: React.PointerEvent | React.MouseEvent) => e.preventDefault();
  const B = ({ label, title, onClick, cls }: { label: ReactNode; title: string; onClick: () => void; cls?: string }) => (
    <button type="button" className={`tb${cls ? ' ' + cls : ''}`} title={title} aria-label={title} onPointerDown={keep} onMouseDown={keep} onClick={onClick}>{label}</button>
  );

  const fancyBtn = (
    <>
      <B label={<Smile size={16} strokeWidth={2} />} title="Your server emojis" cls="emo" onClick={() => setEmojis(true)} />
      <B label={<span className="aa">𝒜a</span>} title="Special letters" cls="fancy" onClick={() => setFonts(true)} />
    </>
  );
  const sheets = (
    <>
      {fonts && <FontSheet sample={selected() || value} onPick={(id) => { const { start, end } = sel(); apply(fontSelection(value, start, end, id)); setFonts(false); }} onClose={() => setFonts(false)} />}
      {stamp && <StampSheet onPick={(t) => { const { start, end } = sel(); apply(insert(value, start, end, t)); setStamp(false); }} onClose={() => setStamp(false)} />}
      {emojis && <EmojiSheet onPick={(code) => { const { start, end } = sel(); apply(insert(value, start, end, code + ' ')); setEmojis(false); }} onClose={() => setEmojis(false)} />}
      {link && <LinkSheet label={selected()} onPick={(t) => { const { start, end } = sel(); apply(insert(value, start, end, t)); setLink(false); }} onClose={() => setLink(false)} />}
    </>
  );
  if (!multiline) {
    return (
      <div className="rich one">
        <input ref={ref as React.RefObject<HTMLInputElement>} type="text" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
        {fancyBtn}
        {sheets}
      </div>
    );
  }
  return (
    <div className="rich">
      <div className="toolbar">
        {!plain && (
          <>
            <B label={<Bold size={16} strokeWidth={2} />} title="Bold" onClick={() => w('**')} />
            <B label={<Italic size={16} strokeWidth={2} />} title="Italic" onClick={() => w('*')} />
            <B label={<Underline size={16} strokeWidth={2} />} title="Underline" onClick={() => w('__')} />
            <B label={<Strikethrough size={16} strokeWidth={2} />} title="Strikethrough" onClick={() => w('~~')} />
            <B label={<EyeOff size={16} strokeWidth={2} />} title="Spoiler (hidden until tapped)" onClick={() => w('||', '||', 'secret')} />
            <span className="tb-sep" />
            <B label={<Heading1 size={16} strokeWidth={2} />} title="Big header" onClick={() => pre('# ')} />
            <B label={<Heading2 size={16} strokeWidth={2} />} title="Medium header" onClick={() => pre('## ')} />
            <B label={<Heading3 size={16} strokeWidth={2} />} title="Small header" onClick={() => pre('### ')} />
            <B label={<span className="tb-sub">-#</span>} title="Small grey text" onClick={() => pre('-# ')} />
            <B label={<Quote size={16} strokeWidth={2} />} title="Quote" onClick={() => pre('> ')} />
            <B label={<List size={16} strokeWidth={2} />} title="List" onClick={() => pre('- ')} />
            <B label={<Code size={16} strokeWidth={2} />} title="Code" onClick={() => (selected().includes('\n') ? w('```\n', '\n```', 'code') : w('`', '`', 'code'))} />
            <span className="tb-sep" />
            <B label={<Link size={16} strokeWidth={2} />} title="Link" onClick={() => setLink(true)} />
            <B label={<Clock size={16} strokeWidth={2} />} title="Time (shows in everyone's time zone)" onClick={() => setStamp(true)} />
          </>
        )}
        {fancyBtn}
      </div>
      <textarea ref={ref as React.RefObject<HTMLTextAreaElement>} value={value} rows={rows ?? 4} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
      {sheets}
    </div>
  );
}

function FontSheet({ sample, onPick, onClose }: { sample: string; onPick: (fontId: string) => void; onClose: () => void }) {
  const text = toPlain(sample).trim().slice(0, 40) || 'Riftborn Update';
  return (
    <Modal title="Special letters" onClose={onClose}>
      <p className="muted small">Select a word first to change just that, or change the whole box. Works in titles too. Discord search and screen readers can't read these well, so keep them for flavour.</p>
      <div className="fonts">
        <button className="font" onClick={() => onPick('plain')}><span className="muted small">Normal letters</span><b>{text}</b></button>
        {FONTS.map((f) => (
          <button key={f.id} className="font" onClick={() => onPick(f.id)}>
            <span className="muted small">{f.name}</span>
            <b>{toFont(text, f.id)}</b>
          </button>
        ))}
      </div>
    </Modal>
  );
}

const STYLES: ['F' | 'R' | 'f' | 't' | 'D', string][] = [['F', 'Full date and time'], ['R', 'Countdown (“in 3 hours”)'], ['f', 'Date and time'], ['D', 'Date only'], ['t', 'Time only']];

function StampSheet({ onPick, onClose }: { onPick: (tag: string) => void; onClose: () => void }) {
  const [when, setWhen] = useState('');
  const [style, setStyle] = useState<(typeof STYLES)[number][0]>('F');
  const d = when ? new Date(when) : null;
  const tag = d && !Number.isNaN(d.getTime()) ? timeTag(d, style) : '';
  return (
    <Modal title="Insert a time" onClose={onClose} footer={<Button kind="primary" wide disabled={!tag} onClick={() => onPick(tag)}>Insert</Button>}>
      <p className="muted small">Discord shows it in each reader's own time zone, and a countdown keeps ticking.</p>
      <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
      <div className="fonts">
        {STYLES.map(([id, label]) => (
          <button key={id} className={`font${style === id ? ' on' : ''}`} onClick={() => setStyle(id)}>
            <span className="muted small">{label}</span>
            <b dangerouslySetInnerHTML={{ __html: d ? md(timeTag(d, id)) : '—' }} />
          </button>
        ))}
      </div>
    </Modal>
  );
}

function LinkSheet({ label, onPick, onClose }: { label: string; onPick: (text: string) => void; onClose: () => void }) {
  const [text, setText] = useState(label);
  const [url, setUrl] = useState('https://');
  const ok = /^https?:\/\/\S+\.\S+/.test(url);
  return (
    <Modal title="Add a link" onClose={onClose} footer={<Button kind="primary" wide disabled={!ok} onClick={() => onPick(text.trim() ? `[${text.trim()}](${url.trim()})` : url.trim())}>Insert</Button>}>
      <label className="field"><span className="field-label">Text people see</span><input type="text" value={text} placeholder="Play now" onChange={(e) => setText(e.target.value)} /></label>
      <label className="field"><span className="field-label">Link</span><input type="url" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} /></label>
    </Modal>
  );
}

function EmojiSheet({ onPick, onClose }: { onPick: (code: string) => void; onClose: () => void }) {
  const list = useStore((s) => s.settings.emojis ?? []);
  return (
    <Modal title="Your server emojis" onClose={onClose}>
      {!list.length && (
        <>
          <p className="muted">No server emojis added yet. Add them in <b>Setup → Server emojis</b> (paste the emoji's code or link once), then they show up here.</p>
          <Button wide onClick={() => { onClose(); useStore.getState().setTab('setup'); }}>Go to Setup</Button>
        </>
      )}
      <div className="emoji-grid">
        {list.map((e) => (
          <button key={e.id} type="button" className="emoji-pick" onClick={() => onPick(emojiCode(e))}>
            <img src={emojiUrl(e.id, e.animated, 96)} alt="" />
            <span>:{e.name}:</span>
          </button>
        ))}
      </div>
      {list.length > 0 && <p className="hint">Phone emojis: just use the emoji keyboard. Custom emojis show in text and field values; in a title the app puts the title just above the card so they show.</p>}
    </Modal>
  );
}
