// Your server's own (custom) emojis. In a message Discord writes them as <:name:id> (or <a:name:id> when animated).
// Where they show: message text, card text and field values. Where they DON'T: card titles, field headings, footers —
// posts.ts moves them to a place that works.

export interface CustomEmoji {
  name: string;
  id: string;
  animated: boolean;
}

export const CUSTOM_RE = /<(a?):(\w{2,32}):(\d{15,22})>/g;

function cleanName(n: string): string {
  const c = n.replace(/[^\w]/g, '_').replace(/_+/g, '_').replace(/^_|_$/g, '').slice(0, 32);
  return c.length >= 2 ? c : 'emoji';
}

/**
 * Read an emoji from what people can copy in Discord:
 * - the code `<:xenako:123…>` (type `\:xenako:` in a message to see it),
 * - the emoji's link `https://cdn.discordapp.com/emojis/123….webp?size=96&animated=true` (Copy Link on an emoji),
 * - `name:id`, or just the ID number.
 */
export function parseEmoji(input: string, name = ''): CustomEmoji | null {
  const s = input.trim();
  let m = s.match(/^<(a?):(\w{2,32}):(\d{15,22})>$/);
  if (m) return { animated: m[1] === 'a', name: name.trim() ? cleanName(name) : m[2], id: m[3] };
  m = s.match(/^https?:\/\/(?:cdn|media)\.discordapp\.(?:com|net)\/emojis\/(\d{15,22})\.(png|webp|gif|jpe?g)(\?.*)?$/i);
  if (m) return { id: m[1], animated: m[2].toLowerCase() === 'gif' || /animated=true/i.test(m[3] ?? ''), name: cleanName(name || 'emoji') };
  m = s.match(/^:?(\w{2,32}):(\d{15,22})>?$/);
  if (m) return { name: name.trim() ? cleanName(name) : m[1], id: m[2], animated: false };
  m = s.match(/^(\d{15,22})$/);
  if (m) return { name: cleanName(name || 'emoji'), id: m[1], animated: false };
  return null;
}

/** Every emoji code in a pasted message (e.g. what Discord shows after you send \:rb_star: \:rb_monster: …). */
export function parseAll(text: string): CustomEmoji[] {
  const seen = new Set<string>();
  const out: CustomEmoji[] = [];
  for (const m of text.matchAll(new RegExp(CUSTOM_RE.source, 'g'))) {
    if (seen.has(m[3])) continue;
    seen.add(m[3]);
    out.push({ animated: m[1] === 'a', name: m[2], id: m[3] });
  }
  return out;
}

export function emojiCode(e: CustomEmoji): string {
  return `<${e.animated ? 'a' : ''}:${e.name}:${e.id}>`;
}

export function emojiUrl(id: string, animated: boolean, size = 48): string {
  return `https://cdn.discordapp.com/emojis/${id}.${animated ? 'gif' : 'webp'}?size=${size}&quality=lossless`;
}

export function hasCustom(text: string): boolean {
  return new RegExp(CUSTOM_RE.source).test(text);
}

/** Remove custom emoji codes (for thread names and places that can't show them). */
export function stripCustom(text: string): string {
  return text.replace(new RegExp(`${CUSTOM_RE.source}\\s*`, 'g'), '').trim();
}

/** A leading custom emoji, e.g. for poll answers ("<:wyvern:123> Venom wyvern"). */
export function leadingCustom(text: string): { emoji: CustomEmoji; rest: string } | null {
  const m = text.match(/^<(a?):(\w{2,32}):(\d{15,22})>\s*(.*)$/);
  return m ? { emoji: { animated: m[1] === 'a', name: m[2], id: m[3] }, rest: m[4] } : null;
}
