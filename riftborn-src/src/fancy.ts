// "Special letters": Unicode look-alike alphabets (𝐁𝐨𝐥𝐝, 𝓢𝓬𝓻𝓲𝓹𝓽, 𝔊𝔬𝔱𝔥𝔦𝔠 …). They are real characters, so they work
// anywhere in Discord — titles, names, fields — unlike **markdown**, which titles ignore. Downsides: Discord search
// and screen readers don't read them as normal letters, so use them for flavour, not whole posts.

export interface Font {
  id: string;
  name: string;
  map: (ch: string) => string;
}

const A = 65, a = 97, ZERO = 48;
const cp = (n: number) => String.fromCodePoint(n);

/** Mathematical alphanumeric fonts: A–Z, a–z (and 0–9) start at fixed code points, with a few holes filled elsewhere. */
function math(upper: number, lower: number, digits?: number, holes: Record<string, number> = {}): (ch: string) => string {
  return (ch) => {
    if (holes[ch]) return cp(holes[ch]);
    const c = ch.charCodeAt(0);
    if (c >= A && c < A + 26) return cp(upper + c - A);
    if (c >= a && c < a + 26) return cp(lower + c - a);
    if (digits && c >= ZERO && c < ZERO + 10) return cp(digits + c - ZERO);
    return ch;
  };
}

const SMALL_CAPS = 'ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀꜱᴛᴜᴠᴡxʏᴢ';
const smallCaps = (ch: string) => {
  const i = ch.toLowerCase().charCodeAt(0) - a;
  return i >= 0 && i < 26 ? SMALL_CAPS[i] : ch;
};

const wide = (ch: string) => {
  const c = ch.charCodeAt(0);
  if (c === 32) return '　';
  return c > 32 && c < 127 ? cp(c + 0xfee0) : ch;
};

const circled = (ch: string) => {
  const c = ch.charCodeAt(0);
  if (c >= A && c < A + 26) return cp(0x24b6 + c - A);
  if (c >= a && c < a + 26) return cp(0x24d0 + c - a);
  if (c === ZERO) return '⓪';
  if (c > ZERO && c <= ZERO + 9) return cp(0x2460 + c - ZERO - 1);
  return ch;
};

const boxed = (ch: string) => {
  const c = ch.toUpperCase().charCodeAt(0);
  return c >= A && c < A + 26 ? cp(0x1f170 + c - A) : ch;
};

export const FONTS: Font[] = [
  { id: 'bold', name: 'Bold', map: math(0x1d400, 0x1d41a, 0x1d7ce) },
  { id: 'italic', name: 'Italic', map: math(0x1d434, 0x1d44e, undefined, { h: 0x210e }) },
  { id: 'bolditalic', name: 'Bold italic', map: math(0x1d468, 0x1d482) },
  { id: 'sans', name: 'Sans bold', map: math(0x1d5d4, 0x1d5ee, 0x1d7ec) },
  { id: 'sansitalic', name: 'Sans italic', map: math(0x1d608, 0x1d622) },
  { id: 'script', name: 'Script', map: math(0x1d49c, 0x1d4b6, undefined, { B: 0x212c, E: 0x2130, F: 0x2131, H: 0x210b, I: 0x2110, L: 0x2112, M: 0x2133, R: 0x211b, e: 0x212f, g: 0x210a, o: 0x2134 }) },
  { id: 'boldscript', name: 'Bold script', map: math(0x1d4d0, 0x1d4ea) },
  { id: 'gothic', name: 'Gothic', map: math(0x1d504, 0x1d51e, undefined, { C: 0x212d, H: 0x210c, I: 0x2111, R: 0x211c, Z: 0x2128 }) },
  { id: 'boldgothic', name: 'Bold gothic', map: math(0x1d56c, 0x1d586) },
  { id: 'outline', name: 'Outline', map: math(0x1d538, 0x1d552, 0x1d7d8, { C: 0x2102, H: 0x210d, N: 0x2115, P: 0x2119, Q: 0x211a, R: 0x211d, Z: 0x2124 }) },
  { id: 'mono', name: 'Typewriter', map: math(0x1d670, 0x1d68a, 0x1d7f6) },
  { id: 'smallcaps', name: 'Small caps', map: smallCaps },
  { id: 'wide', name: 'Wide', map: wide },
  { id: 'circled', name: 'Bubbles', map: circled },
  { id: 'boxed', name: 'Boxes', map: boxed },
];

const SOURCE = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

/** Every fancy character back to its plain letter. */
const PLAIN = new Map<string, string>();
for (const f of FONTS) {
  for (const ch of SOURCE) {
    const out = f.map(ch);
    if (out !== ch && !PLAIN.has(out)) PLAIN.set(out, f.id === 'smallcaps' ? ch.toLowerCase() : f.id === 'boxed' ? ch.toUpperCase() : ch);
  }
}
PLAIN.set('　', ' ');

/** Turn text into normal letters first, then into the font (so you can switch fonts back and forth). */
export function toFont(text: string, fontId: string): string {
  const plain = toPlain(text);
  const f = FONTS.find((x) => x.id === fontId);
  if (!f) return plain;
  return [...plain].map(f.map).join('');
}

export function toPlain(text: string): string {
  return [...text].map((ch) => PLAIN.get(ch) ?? ch).join('');
}

// ── Discord formatting (markdown) ──

export interface Edit { value: string; start: number; end: number }

/** Wrap the selected text (or a placeholder) in markers, e.g. **bold**. Tapping again on wrapped text unwraps it. */
export function wrap(value: string, start: number, end: number, before: string, after = before, placeholder = 'text'): Edit {
  const sel = value.slice(start, end);
  // Already wrapped around the selection → remove.
  if (value.slice(start - before.length, start) === before && value.slice(end, end + after.length) === after) {
    const v = value.slice(0, start - before.length) + sel + value.slice(end + after.length);
    return { value: v, start: start - before.length, end: end - before.length };
  }
  const inner = sel || placeholder;
  const v = value.slice(0, start) + before + inner + after + value.slice(end);
  return { value: v, start: start + before.length, end: start + before.length + inner.length };
}

/** Put a prefix in front of every selected line ("# ", "> ", "-# ", "- "). Again removes it. */
export function prefixLines(value: string, start: number, end: number, prefix: string): Edit {
  const ls = value.lastIndexOf('\n', start - 1) + 1;
  let le = value.indexOf('\n', end);
  if (le < 0) le = value.length;
  const lines = value.slice(ls, le).split('\n');
  const strip = (l: string) => l.replace(/^(#{1,3} |-# |> |- )/, '');
  const all = lines.every((l) => l.startsWith(prefix));
  const out = lines.map((l) => (all ? l.slice(prefix.length) : prefix + strip(l))).join('\n');
  const v = value.slice(0, ls) + out + value.slice(le);
  return { value: v, start: ls, end: ls + out.length };
}

/** Replace the selection (or insert at the cursor). */
export function insert(value: string, start: number, end: number, text: string): Edit {
  return { value: value.slice(0, start) + text + value.slice(end), start: start + text.length, end: start + text.length };
}

/** Apply a font to the selection, or to everything when nothing is selected. */
export function fontSelection(value: string, start: number, end: number, fontId: string): Edit {
  if (start === end) {
    const v = toFont(value, fontId);
    return { value: v, start: v.length, end: v.length };
  }
  const mid = toFont(value.slice(start, end), fontId);
  return { value: value.slice(0, start) + mid + value.slice(end), start, end: start + mid.length };
}
