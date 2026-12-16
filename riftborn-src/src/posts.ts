import { LIMITS, SILENT, timeTag, type Embed, type EmbedField, type MessagePayload, type OutFile } from './discord';
import { hasCustom, leadingCustom, stripCustom, type CustomEmoji } from './emoji';

// The kinds of game updates you can post, and how each becomes a Discord message.

export type PostType = 'update' | 'patch' | 'peek' | 'announce' | 'event' | 'monster' | 'poll' | 'maintenance';

export interface FieldDef {
  key: string;
  label: string;
  kind: 'text' | 'textarea' | 'lines' | 'datetime' | 'threat' | 'select' | 'toggle' | 'elements';
  placeholder?: string;
  /** For 'select': [value, label]. */
  options?: [string, string][];
  /** Discord ignores formatting here (poll answers): only special letters. */
  plain?: boolean;
  required?: boolean;
  /** Shown under the field. */
  hint?: string;
}

export interface PostTypeDef {
  id: PostType;
  name: string;
  icon: string;
  color: number;
  blurb: string;
  fields: FieldDef[];
  /** Add the "Play on Roblox" link by default. */
  play: boolean;
}

const LINES_HINT = 'One per line — they become bullet points.';

export const POST_TYPES: PostTypeDef[] = [
  {
    id: 'update', name: 'Update', icon: '🚀', color: 0x8b5cf6, play: true, blurb: 'A new version is live.',
    fields: [
      { key: 'version', label: 'Version', kind: 'text', placeholder: 'v1.4' },
      { key: 'title', label: 'Title', kind: 'text', placeholder: 'The Frost Rift', required: true },
      { key: 'body', label: "What's new", kind: 'textarea', placeholder: 'A new region opened up past the glacier…' },
      { key: 'highlights', label: 'Highlights', kind: 'lines', placeholder: 'New monster: Glaciarch\nIce weapons tree\nCo-op for 4 hunters', hint: LINES_HINT },
    ],
  },
  {
    id: 'patch', name: 'Patch notes', icon: '🛠️', color: 0x3b82f6, play: true, blurb: 'New, changed and fixed.',
    fields: [
      { key: 'version', label: 'Version', kind: 'text', placeholder: 'v1.4.2', required: true },
      { key: 'title', label: 'Title (optional)', kind: 'text', placeholder: 'Balance pass' },
      { key: 'note', label: 'Intro (optional)', kind: 'textarea', placeholder: 'Thanks for all the bug reports!' },
      { key: 'added', label: '✨ New', kind: 'lines', placeholder: 'Great sword charge attack', hint: LINES_HINT },
      { key: 'changed', label: '🔧 Changed', kind: 'lines', placeholder: 'Glaciarch has 10% less HP' },
      { key: 'fixed', label: '🐞 Fixed', kind: 'lines', placeholder: 'Falling through the map in the Ember Caves' },
    ],
  },
  {
    id: 'peek', name: 'Sneak peek', icon: '👀', color: 0xf59e0b, play: false, blurb: 'Photos first, a short caption.',
    fields: [
      { key: 'title', label: 'Title (optional)', kind: 'text', placeholder: 'Sneak peek' },
      { key: 'body', label: 'Caption', kind: 'textarea', placeholder: 'Something big is waking up in the deep rift… 👀' },
    ],
  },
  {
    id: 'announce', name: 'Announcement', icon: '📢', color: 0xef4444, play: true, blurb: 'News for the community.',
    fields: [
      { key: 'title', label: 'Title', kind: 'text', placeholder: 'Riftborn hit 10,000 visits!', required: true },
      { key: 'body', label: 'Message', kind: 'textarea', placeholder: 'Thank you hunters…', required: true },
    ],
  },
  {
    id: 'event', name: 'Event', icon: '🎉', color: 0x10b981, play: true, blurb: 'With a live countdown.',
    fields: [
      { key: 'title', label: 'Event name', kind: 'text', placeholder: 'Double XP weekend', required: true },
      { key: 'start', label: 'Starts', kind: 'datetime', required: true, hint: 'Everyone sees it in their own time zone, with a countdown.' },
      { key: 'end', label: 'Ends (optional)', kind: 'datetime' },
      { key: 'body', label: 'Details', kind: 'textarea', placeholder: 'Hunt anything for double XP and rare drops…' },
      { key: 'rewards', label: 'Rewards (optional)', kind: 'lines', placeholder: 'Event title: Riftwalker\nGolden hunting horn', hint: LINES_HINT },
    ],
  },
  {
    id: 'monster', name: 'New monster', icon: '🐉', color: 0xdc2626, play: true, blurb: 'Show off a new monster.',
    fields: [
      { key: 'name', label: 'Monster name', kind: 'text', placeholder: 'Glaciarch', required: true },
      { key: 'epithet', label: 'Nickname (optional)', kind: 'text', placeholder: 'The Frozen Tyrant' },
      { key: 'threat', label: 'Threat level (0–10)', kind: 'threat' },
      { key: 'hard', label: '🟣 Harder monster — purple flame stars', kind: 'toggle' },
      { key: 'habitat', label: 'Habitat', kind: 'text', placeholder: 'Frost Rift' },
      { key: 'elements', label: 'Weak to', kind: 'elements', hint: 'Tap the elements it is weak to (in order, strongest first).' },
      { key: 'weakness', label: 'Weak spots / other (optional)', kind: 'text', placeholder: 'Head, tail · Sleep' },
      { key: 'drops', label: 'Drops (optional)', kind: 'text', placeholder: 'Glacial Fang, Frozen Core' },
      { key: 'body', label: 'Lore / description', kind: 'textarea', placeholder: 'Ancient, patient, and very cold…' },
    ],
  },
  {
    id: 'poll', name: 'Poll', icon: '📊', color: 0x5865f2, play: false, blurb: 'Let the community vote.',
    fields: [
      { key: 'question', label: 'Question', kind: 'text', placeholder: 'Which monster should we add next?', required: true },
      { key: 'answers', label: 'Answers', kind: 'lines', placeholder: '🐍 Venom wyvern\n🦅 Storm griffin\n🐢 Lava tortoise', required: true, plain: true, hint: 'One per line, 2–10 answers, up to 55 letters each. Emojis at the start look nice.' },
      { key: 'duration', label: 'Voting open for', kind: 'select', options: [['1', '1 hour'], ['4', '4 hours'], ['8', '8 hours'], ['24', '1 day'], ['72', '3 days'], ['168', '1 week'], ['336', '2 weeks']] },
      { key: 'multi', label: 'People can pick more than one answer', kind: 'toggle' },
      { key: 'body', label: 'Message above the poll (optional)', kind: 'textarea', placeholder: 'You decide what we build next!' },
    ],
  },
  {
    id: 'maintenance', name: 'Maintenance', icon: '🔧', color: 0x64748b, play: false, blurb: 'Servers down for a bit.',
    fields: [
      { key: 'start', label: 'Starts', kind: 'datetime', required: true },
      { key: 'end', label: 'Back online (optional)', kind: 'datetime' },
      { key: 'body', label: 'Why', kind: 'textarea', placeholder: 'Shutting down servers for the v1.5 update.' },
      { key: 'compensation', label: 'Compensation (optional)', kind: 'text', placeholder: '500 gold for everyone who logs in this week' },
    ],
  },
];

export const TYPE_BY_ID = Object.fromEntries(POST_TYPES.map((t) => [t.id, t])) as Record<PostType, PostTypeDef>;

export type Ping = 'none' | 'here' | 'everyone' | 'role';
export type Style = 'embed' | 'plain';

export interface Channel {
  /** Local id. */
  id: string;
  name: string;
  url: string;
  /** Forum channel: each post starts a new thread named after the title. */
  forum: boolean;
  /** Filled in when the webhook is tested. */
  guildId?: string;
  discordChannelId?: string;
  hookName?: string;
}

export interface Settings {
  gameName: string;
  /** Your Roblox game page. */
  gameLink: string;
  /** Name and picture the posts show (your bot's). */
  botName: string;
  avatarUrl: string;
  /** A role to ping (its ID: Server settings → Roles → ⋯ → Copy role ID). */
  roleId: string;
  roleName: string;
  channels: Channel[];
  /** Default channel per post type. */
  defaults: Partial<Record<PostType, string>>;
  /** Your server's own emojis, to insert in posts. */
  emojis: CustomEmoji[];
  /** Emoji used for each icon slot (see ICONS): a custom emoji code or a normal emoji. Empty = default. */
  icons: Partial<Record<string, string>>;
  /** Server tab: your Cloudflare Worker link and the app key it checks (the bot token stays in the Worker). */
  botUrl: string;
  botKey: string;
  guildId: string;
  guildName: string;
}

/** Every emoji the app puts in posts, which you can swap for your own server emojis. */
/** `pack`: the name we suggest when you upload your own emoji for this spot (pasting codes with these names fills the spot). */
export const ICONS: { key: string; label: string; def: string; pack: string }[] = [
  { key: 'update', label: 'Update', def: '🚀', pack: 'rb_update' },
  { key: 'patch', label: 'Patch notes', def: '🛠️', pack: 'rb_patch' },
  { key: 'peek', label: 'Sneak peek', def: '👀', pack: 'rb_peek' },
  { key: 'announce', label: 'Announcement', def: '📢', pack: 'rb_announce' },
  { key: 'event', label: 'Event', def: '🎉', pack: 'rb_event' },
  { key: 'monster', label: 'New monster', def: '🐉', pack: 'rb_monster' },
  { key: 'poll', label: 'Poll', def: '📊', pack: 'rb_poll' },
  { key: 'maintenance', label: 'Maintenance', def: '🔧', pack: 'rb_maintenance' },
  { key: 'added', label: 'Patch: New', def: '✨', pack: 'rb_new' },
  { key: 'changed', label: 'Patch: Changed', def: '🔧', pack: 'rb_changed' },
  { key: 'fixed', label: 'Patch: Fixed', def: '🐞', pack: 'rb_fixed' },
  { key: 'threat', label: 'Monster: Threat', def: '☠️', pack: 'rb_threat' },
  { key: 'star', label: 'Threat star', def: '★', pack: 'rb_star' },
  { key: 'starhard', label: 'Threat star (harder monster)', def: '🔥', pack: 'rb_star_hard' },
  { key: 'starempty', label: 'Threat star (empty)', def: '☆', pack: 'rb_star_empty' },
  { key: 'fire', label: 'Element: Fire', def: '🔥', pack: 'rb_fire' },
  { key: 'water', label: 'Element: Water', def: '💧', pack: 'rb_water' },
  { key: 'thunder', label: 'Element: Thunder', def: '⚡', pack: 'rb_thunder' },
  { key: 'ice', label: 'Element: Ice', def: '❄️', pack: 'rb_ice' },
  { key: 'dragon', label: 'Element: Dragon', def: '🐲', pack: 'rb_dragon' },
  { key: 'drops', label: 'Monster: Drops', def: '💎', pack: 'rb_drops' },
  { key: 'starts', label: 'Event: Starts', def: '🕒', pack: 'rb_starts' },
  { key: 'ends', label: 'Event: Ends', def: '🏁', pack: 'rb_ends' },
  { key: 'rewards', label: 'Event: Rewards', def: '🎁', pack: 'rb_rewards' },
  { key: 'down', label: 'Maintenance: Starts', def: '⏳', pack: 'rb_down' },
  { key: 'back', label: 'Maintenance: Back online', def: '✅', pack: 'rb_online' },
  { key: 'compensation', label: 'Maintenance: Compensation', def: '🎁', pack: 'rb_gift' },
  { key: 'play', label: 'Play on Roblox', def: '▶️', pack: 'rb_play' },
];
const ICON_DEFAULT = Object.fromEntries(ICONS.map((i) => [i.key, i.def]));
const norm = (n: string) => n.toLowerCase().replace(/[^a-z0-9]/g, '').replace(/^rb/, '').replace(/^riftborn/, '');
/** Other names people might give an emoji for the same spot. */
const ALIASES: Record<string, string[]> = {
  star: ['star', 'yellowstar', 'goldstar', 'starfull', 'fullstar', 'threatstar', 'starfilled', 'filledstar', 'staryellow'],
  starhard: ['starhard', 'hardstar', 'purplestar', 'starpurple', 'flamestar', 'starflame', 'purpleflame', 'purpleflamestar', 'firestar', 'starfire', 'hard'],
  fire: ['fire', 'flame', 'fireelement'],
  water: ['water', 'waterelement', 'droplet'],
  thunder: ['thunder', 'lightning', 'electric', 'thunderelement', 'bolt'],
  ice: ['ice', 'frost', 'snow', 'iceelement', 'snowflake'],
  dragon: ['dragon', 'dragonelement'],
  starempty: ['starempty', 'emptystar', 'staroutline', 'outlinestar', 'greystar', 'graystar', 'starblank', 'blankstar', 'empty'],
  monster: ['monster', 'newmonster'],
  added: ['new', 'added', 'sparkle'],
  back: ['online', 'backonline', 'back'],
  compensation: ['gift', 'compensation'],
};
const SLOT_BY_NAME: Record<string, string> = {};
for (const i of ICONS) SLOT_BY_NAME[norm(i.pack)] = i.key;
for (const [slot, names] of Object.entries(ALIASES)) for (const n of names) SLOT_BY_NAME[n] = slot;

/** Extra emojis worth making (not tied to a spot): element icons for monster weaknesses, and the logo. */
export const EXTRA_EMOJIS = ['rb_logo'];

/** Elements for the weakness picker (each uses its emoji spot, so your rb_fire… emojis show). */
export const ELEMENTS: { id: string; name: string }[] = [
  { id: 'fire', name: 'Fire' },
  { id: 'water', name: 'Water' },
  { id: 'thunder', name: 'Thunder' },
  { id: 'ice', name: 'Ice' },
  { id: 'dragon', name: 'Dragon' },
];
const ELEMENT_NAME = Object.fromEntries(ELEMENTS.map((e) => [e.id, e.name]));

/** "fire,ice" → ['fire', 'ice'] (unknown ones dropped, no repeats). */
export function pickedElements(raw: string | undefined): string[] {
  return [...new Set((raw ?? '').split(',').map((x) => x.trim()).filter((x) => ELEMENT_NAME[x]))];
}

/** Which spot an emoji with this name fills (rb_star → threat star …), if any. */
export function slotFor(name: string): string | undefined {
  return SLOT_BY_NAME[norm(name)];
}

/** Put emojis whose names match a spot (rb_star, rb_star_hard…) into the empty spots. Returns how many were filled. */
export function autoFill(s: Settings, overwrite = false): { settings: Settings; filled: number } {
  const icons = { ...(s.icons ?? {}) };
  let filled = 0;
  for (const e of s.emojis ?? []) {
    const slot = slotFor(e.name);
    if (!slot || (icons[slot] && !overwrite)) continue;
    const code = `<${e.animated ? 'a' : ''}:${e.name}:${e.id}>`;
    if (icons[slot] !== code) { icons[slot] = code; filled++; }
  }
  return { settings: { ...s, icons }, filled };
}

export function icon(s: Pick<Settings, 'icons'> | undefined, key: string): string {
  return (s?.icons?.[key] ?? '').trim() || ICON_DEFAULT[key] || '';
}

export const DEFAULT_SETTINGS: Settings = {
  gameName: 'Riftborn',
  gameLink: '',
  botName: 'Riftborn',
  avatarUrl: '',
  roleId: '',
  roleName: '',
  channels: [],
  defaults: {},
  emojis: [],
  icons: {},
  botUrl: '',
  botKey: '',
  guildId: '',
  guildName: '',
};

export interface Draft {
  type: PostType;
  channelId: string;
  values: Record<string, string>;
  ping: Ping;
  style: Style;
  play: boolean;
  /** Card colour (null = the post type's colour). */
  color: number | null;
  /** Small line at the bottom of the card ('' = game name). */
  footer: string;
  /** No notification sound or push. */
  silent: boolean;
  /** Photos are blurred until tapped. */
  spoiler: boolean;
  /** Index of the photo shown small in the card's corner (-1 = none). */
  corner: number;
}

export function newDraft(type: PostType, s: Settings): Draft {
  return { type, channelId: s.defaults[type] ?? s.channels[0]?.id ?? '', values: {}, ping: 'none', style: 'embed', play: TYPE_BY_ID[type].play, color: null, footer: '', silent: false, spoiler: false, corner: -1 };
}

/** Fill in options added since a draft was saved. */
export function fixDraft(d: Partial<Draft>, s: Settings): Draft {
  const type = d.type && TYPE_BY_ID[d.type] ? d.type : 'update';
  return { ...newDraft(type, s), ...d, type };
}

/** Colours to pick from for the card's edge. */
export const COLORS: [number, string][] = [
  [0x8b5cf6, 'Violet'], [0x3b82f6, 'Blue'], [0x22d3ee, 'Ice'], [0x10b981, 'Green'], [0xf59e0b, 'Gold'],
  [0xf97316, 'Ember'], [0xef4444, 'Red'], [0xec4899, 'Pink'], [0xf8fafc, 'White'], [0x111827, 'Black'],
];

/** "a\n- b\n• c" → "• a\n• b\n• c" */
export function bullets(text: string): string {
  return text.split('\n').map((l) => l.trim().replace(/^[-•*]\s*/, '')).filter(Boolean).map((l) => `• ${l}`).join('\n');
}

/** 0–10 from the slider's value ('' = the default 5). */
export function threatLevel(raw: string | undefined): number {
  const n = raw === undefined || raw === '' ? 5 : parseFloat(raw);
  return Number.isFinite(n) ? Math.max(0, Math.min(10, Math.round(n))) : 5;
}

/**
 * The threat stars: filled stars (or purple flames for harder monsters), then empty ones. Each can be your own
 * server emoji (Setup → Server emojis); custom emojis show fine here because the stars are in the field's value.
 */
export function threatBar(n: number, hard = false, s?: Pick<Settings, 'icons'>): string {
  const v = Math.max(0, Math.min(10, Math.round(n)));
  return `${icon(s, hard ? 'starhard' : 'star').repeat(v)}${icon(s, 'starempty').repeat(10 - v)} ${v}/10`;
}

/** Date from an <input type="datetime-local"> value (local time). */
export function parseLocal(v: string | undefined): Date | null {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Fields the post still needs before it can go out. */
export function missing(d: Draft): string[] {
  return TYPE_BY_ID[d.type].fields.filter((f) => f.required && !(d.values[f.key] ?? '').trim()).map((f) => f.label);
}

interface Parts { title: string; description: string; fields: EmbedField[] }

function parts(d: Draft, s?: Settings): Parts {
  const v = (k: string) => (d.values[k] ?? '').trim();
  const i = (k: string) => icon(s, k);
  const fields: EmbedField[] = [];
  const when = (k: string, label: string, countdown: boolean) => {
    const t = parseLocal(v(k));
    if (t) fields.push({ name: label, value: countdown ? `${timeTag(t, 'F')}\n${timeTag(t, 'R')}` : timeTag(t, 'F'), inline: true });
  };
  const join = (...xs: string[]) => xs.filter(Boolean).join('\n\n');
  switch (d.type) {
    case 'update':
      return { title: `${i('update')} ${v('version') ? `${v('version')} — ` : ''}${v('title')}`, description: join(v('body'), bullets(v('highlights'))), fields };
    case 'patch': {
      const sec = (label: string, k: string) => (v(k) ? `**${label}**\n${bullets(v(k))}` : '');
      return { title: `${i('patch')} Patch notes ${v('version')}${v('title') ? ` — ${v('title')}` : ''}`, description: join(v('note'), sec(`${i('added')} New`, 'added'), sec(`${i('changed')} Changed`, 'changed'), sec(`${i('fixed')} Fixed`, 'fixed')), fields };
    }
    case 'peek':
      return { title: `${i('peek')} ${v('title') || 'Sneak peek'}`, description: v('body'), fields };
    case 'announce':
      return { title: `${i('announce')} ${v('title')}`, description: v('body'), fields };
    case 'event':
      when('start', `${i('starts')} Starts`, true);
      when('end', `${i('ends')} Ends`, false);
      if (v('rewards')) fields.push({ name: `${i('rewards')} Rewards`, value: bullets(v('rewards')) });
      return { title: `${i('event')} ${v('title')}`, description: v('body'), fields };
    case 'monster':
      fields.push({ name: `${i('threat')} Threat${v('hard') ? ' — Hard' : ''}`, value: threatBar(threatLevel(v('threat')), !!v('hard'), s) });
      // No emoji on Habitat and Weakness: the element emojis are enough (user's call).
      if (v('habitat')) fields.push({ name: 'Habitat', value: v('habitat'), inline: true });
      {
        const weak = [pickedElements(v('elements')).map((e) => `${i(e)} ${ELEMENT_NAME[e]}`).join('  '), v('weakness')].filter(Boolean).join('\n');
        if (weak) fields.push({ name: 'Weakness', value: weak, inline: true });
      }
      if (v('drops')) fields.push({ name: `${i('drops')} Drops`, value: v('drops'), inline: true });
      return { title: `${i('monster')} New monster: ${v('name')}${v('epithet') ? ` — ${v('epithet')}` : ''}`, description: v('body'), fields };
    case 'poll':
      return { title: `${i('poll')} ${v('question')}`, description: v('body'), fields };
    case 'maintenance':
      when('start', `${i('down')} Starts`, true);
      when('end', `${i('back')} Back online`, false);
      if (v('compensation')) fields.push({ name: `${i('compensation')} Compensation`, value: v('compensation') });
      return { title: `${i('maintenance')} Maintenance`, description: v('body'), fields };
  }
}

/** Plain title for a forum thread name or the history list (custom emojis can't show there). */
export function plainTitle(d: Draft, s?: Settings): string {
  return stripCustom(parts(d, s).title).slice(0, LIMITS.threadName);
}

export interface Photo { name: string; blob: Blob }

/**
 * Build the Discord message. Photos become attachments: the first is the big picture in the card,
 * up to three more join it as a gallery (needs your game link, Discord groups cards that share a link).
 */
export function buildPost(d: Draft, s: Settings, photos: Photo[], now = new Date()): { payload: MessagePayload; files: OutFile[] } {
  const t = TYPE_BY_ID[d.type];
  const p = parts(d, s);
  const poll = d.type === 'poll';
  const files: OutFile[] = poll ? [] : photos.map((ph, i) => ({ name: `${d.spoiler ? 'SPOILER_' : ''}photo${i + 1}${extension(ph)}`, blob: ph.blob }));
  const link = s.gameLink.trim();
  const fields = [...p.fields];
  if (d.play && link) fields.push({ name: `${icon(s, 'play')} Play`, value: `[Play ${s.gameName || 'the game'} on Roblox](${link})` });

  const mention = d.ping === 'here' ? '@here' : d.ping === 'everyone' ? '@everyone' : d.ping === 'role' && s.roleId ? `<@&${s.roleId}>` : '';
  const allowed: MessagePayload['allowed_mentions'] = d.ping === 'here' || d.ping === 'everyone' ? { parse: ['everyone'] } : d.ping === 'role' && s.roleId ? { parse: [], roles: [s.roleId] } : { parse: [] };

  const payload: MessagePayload = { allowed_mentions: allowed };
  if (s.botName.trim()) payload.username = s.botName.trim().slice(0, LIMITS.username);
  if (/^https?:\/\//.test(s.avatarUrl.trim())) payload.avatar_url = s.avatarUrl.trim();
  if (d.silent) payload.flags = SILENT;

  if (poll) {
    // A Discord poll: the text goes above it; polls can't carry a card or photos.
    const answers = (d.values.answers ?? '').split('\n').map((l) => l.trim().replace(/^[-•*]\s*/, '')).filter(Boolean);
    payload.poll = {
      question: { text: (d.values.question ?? '').trim() },
      // A custom emoji at the start of an answer becomes the answer's icon.
      answers: answers.map((text) => {
        const lead = leadingCustom(text);
        return lead ? { poll_media: { text: stripCustom(lead.rest), emoji: { id: lead.emoji.id } } } : { poll_media: { text: stripCustom(text) } };
      }),
      duration: Math.max(1, Math.min(768, parseInt(d.values.duration ?? '24', 10) || 24)),
      allow_multiselect: d.values.multi === '1',
    };
    const text = [mention, (d.values.body ?? '').trim()].filter(Boolean).join('\n');
    if (text) payload.content = text;
  } else if (d.style === 'plain') {
    const lines = [mention, `**${p.title}**`, p.description, ...fields.map((f) => `**${f.name}:** ${f.value.replace(/\n/g, ' · ')}`)].filter(Boolean);
    payload.content = lines.join('\n');
  } else {
    // Discord doesn't show custom emojis in card titles or field headings: a title with one goes above the card as a
    // big heading, and a field's emoji moves to the start of its value.
    const titleAbove = hasCustom(p.title);
    for (const f of fields) {
      if (!hasCustom(f.name)) continue;
      const emo = f.name.match(/<a?:\w{2,32}:\d{15,22}>/g)!.join(' ');
      f.name = stripCustom(f.name) || '\u200b';
      f.value = `${emo} ${f.value}`;
    }
    const main: Embed = {
      title: titleAbove ? undefined : p.title.slice(0, LIMITS.title),
      color: d.color ?? t.color,
      timestamp: now.toISOString(),
      footer: { text: d.footer.trim() || s.gameName || 'Riftborn' },
    };
    if (p.description) main.description = p.description;
    if (fields.length) main.fields = fields;
    if (link) main.url = link;
    const embeds: Embed[] = [main];
    // One photo can sit small in the card's top-right corner (a monster icon, a logo…).
    const corner = files[d.corner];
    if (corner) main.thumbnail = { url: `attachment://${corner.name}` };
    const big = files.filter((f) => f !== corner);
    if (big[0]) main.image = { url: `attachment://${big[0].name}` };
    // Gallery: Discord shows up to 4 pictures together when the cards share the same link.
    if (link) for (const f of big.slice(1, 4)) embeds.push({ url: link, image: { url: `attachment://${f.name}` } });
    payload.embeds = embeds;
    const above = [mention, titleAbove ? `## ${p.title}` : ''].filter(Boolean).join('\n');
    if (above) payload.content = above;
    if (titleAbove) delete main.title;
  }
  const ch = s.channels.find((c) => c.id === d.channelId);
  if (ch?.forum) payload.thread_name = plainTitle(d, s);
  return { payload, files };
}

function extension(p: Photo): string {
  const m = p.blob.type.match(/image\/(png|gif|webp|jpe?g)/);
  if (m) return m[1] === 'jpeg' ? '.jpg' : `.${m[1]}`;
  const n = p.name.match(/\.(png|gif|webp|jpe?g)$/i);
  return n ? n[0].toLowerCase() : '.jpg';
}

// ── Setup code: move your channels to another device ──

const PREFIX = 'RIFTBORN-';

export function exportCode(s: Settings): string {
  const json = JSON.stringify({ v: 1, s });
  const b64 = btoa(unescape(encodeURIComponent(json))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return PREFIX + b64;
}

export function importCode(code: string): Settings | null {
  try {
    const raw = code.trim().replace(/^RIFTBORN-/i, '').replace(/-/g, '+').replace(/_/g, '/');
    const json = decodeURIComponent(escape(atob(raw + '='.repeat((4 - (raw.length % 4)) % 4))));
    const o = JSON.parse(json);
    if (o?.v !== 1 || !Array.isArray(o.s?.channels)) return null;
    return { ...DEFAULT_SETTINGS, ...o.s };
  } catch {
    return null;
  }
}
