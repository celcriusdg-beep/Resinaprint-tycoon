// Managing the Discord server through your bot. The app never holds the bot token: it talks to your own
// Cloudflare Worker (public/worker.js), which holds the token and only allows a few safe actions.

export interface BotConn {
  botUrl: string;
  botKey: string;
}

export interface Role {
  id: string;
  name: string;
  color: number;
  hoist: boolean;
  position: number;
  managed: boolean;
  mentionable: boolean;
}

export interface User { id: string; username: string; global_name?: string | null; avatar?: string | null; bot?: boolean }
export interface Member { user: User; nick?: string | null; roles: string[] }
export interface Guild { id: string; name: string; icon?: string | null }
export interface GuildChannel { id: string; name: string; type: number; position: number }
export interface ServerEvent {
  id: string;
  name: string;
  description?: string | null;
  scheduled_start_time: string;
  scheduled_end_time?: string | null;
  entity_metadata?: { location?: string } | null;
  user_count?: number;
}

export class BotError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

/** Call Discord through the Worker. */
export async function bot<T>(c: BotConn, method: string, path: string, body?: unknown, f: typeof fetch = fetch): Promise<T> {
  const base = c.botUrl.trim().replace(/\/+$/, '');
  if (!/^https:\/\//.test(base)) throw new BotError('Add your Worker link first (it starts with https://).', 0);
  let r: Response;
  try {
    r = await f(`${base}/api${path}`, {
      method,
      headers: { 'x-app-key': c.botKey, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new BotError('Couldn\'t reach your Worker. Check the Worker link and your internet.', 0);
  }
  if (r.status === 204) return undefined as T;
  let data: { message?: string; code?: number; errors?: unknown } | undefined;
  const text = await r.text();
  try { data = text ? JSON.parse(text) : undefined; } catch { data = undefined; }
  if (r.ok) return data as T;
  if (r.status === 401 && data?.message?.includes('app key')) throw new BotError('Wrong app key: the APP_KEY in Cloudflare doesn\'t match the one in this app.', 401);
  if (r.status === 401) throw new BotError('Discord refused the bot token. Copy a fresh token (Developer Portal → Bot → Reset Token) into the Worker\'s BOT_TOKEN.', 401);
  if (data?.code === 50013 || (r.status === 403 && data?.message === 'Missing Permissions')) {
    throw new BotError('Your bot isn\'t allowed to do that. In Server Settings → Roles, drag the bot\'s role above the roles it should manage, and make sure it has “Manage Roles” (and “Manage Events” for events).', 403);
  }
  if (r.status === 403 && data?.message === 'Not allowed.') throw new BotError('The Worker doesn\'t allow that. Update the Worker code from the app (Copy Worker code).', 403);
  if (r.status === 500 && data?.message) throw new BotError(data.message, 500);
  if (r.status === 429) throw new BotError('Discord says slow down. Wait a few seconds.', 429);
  throw new BotError(`Discord said no${data?.message ? `: ${data.message}` : ` (error ${r.status})`}.`, r.status);
}

export const getMe = (c: BotConn) => bot<User>(c, 'GET', '/users/@me');
export const getGuilds = (c: BotConn) => bot<Guild[]>(c, 'GET', '/users/@me/guilds');
export const getRoles = (c: BotConn, g: string) => bot<Role[]>(c, 'GET', `/guilds/${g}/roles`);
export const createRole = (c: BotConn, g: string, r: Partial<Role>) => bot<Role>(c, 'POST', `/guilds/${g}/roles`, roleBody(r));
export const editRole = (c: BotConn, g: string, id: string, r: Partial<Role>) => bot<Role>(c, 'PATCH', `/guilds/${g}/roles/${id}`, roleBody(r));
export const deleteRole = (c: BotConn, g: string, id: string) => bot<void>(c, 'DELETE', `/guilds/${g}/roles/${id}`);
export const searchMembers = (c: BotConn, g: string, q: string) => bot<Member[]>(c, 'GET', `/guilds/${g}/members/search?${new URLSearchParams({ query: q, limit: '25' })}`);
export const getMember = (c: BotConn, g: string, u: string) => bot<Member>(c, 'GET', `/guilds/${g}/members/${u}`);
export const addRole = (c: BotConn, g: string, u: string, r: string) => bot<void>(c, 'PUT', `/guilds/${g}/members/${u}/roles/${r}`);
export const removeRole = (c: BotConn, g: string, u: string, r: string) => bot<void>(c, 'DELETE', `/guilds/${g}/members/${u}/roles/${r}`);
export const getChannels = (c: BotConn, g: string) => bot<GuildChannel[]>(c, 'GET', `/guilds/${g}/channels`);
export const getEvents = (c: BotConn, g: string) => bot<ServerEvent[]>(c, 'GET', `/guilds/${g}/scheduled-events`);
export const createEvent = (c: BotConn, g: string, body: unknown) => bot<ServerEvent>(c, 'POST', `/guilds/${g}/scheduled-events`, body);
export const deleteEvent = (c: BotConn, g: string, id: string) => bot<void>(c, 'DELETE', `/guilds/${g}/scheduled-events/${id}`);
export const postMessage = (c: BotConn, channel: string, body: unknown) => bot<{ id: string; channel_id: string }>(c, 'POST', `/channels/${channel}/messages`, body);

function roleBody(r: Partial<Role>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (r.name !== undefined) out.name = r.name.trim().slice(0, 100);
  if (r.color !== undefined) out.color = r.color;
  if (r.hoist !== undefined) out.hoist = r.hoist;
  if (r.mentionable !== undefined) out.mentionable = r.mentionable;
  return out;
}

/** The bot can only change roles below its own highest role, and never @everyone or bot/integration roles. */
export function manageable(r: Role, botTop: number, guildId: string): boolean {
  return !r.managed && r.id !== guildId && r.position < botTop;
}

/** Position of the bot's highest role. */
export function topPosition(roles: Role[], memberRoles: string[]): number {
  return Math.max(0, ...roles.filter((r) => memberRoles.includes(r.id)).map((r) => r.position));
}

export function displayName(m: Member): string {
  return m.nick || m.user.global_name || m.user.username;
}

export function avatarUrl(u: User): string {
  if (u.avatar) return `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.webp?size=64`;
  try {
    return `https://cdn.discordapp.com/embed/avatars/${Number((BigInt(u.id) >> 22n) % 6n)}.png`;
  } catch {
    return 'https://cdn.discordapp.com/embed/avatars/0.png';
  }
}

export function roleHex(color: number): string {
  return color ? `#${color.toString(16).padStart(6, '0')}` : '#99aab5';
}

/** A long random key for the Worker's APP_KEY. */
export function newAppKey(): string {
  const b = new Uint8Array(24);
  crypto.getRandomValues(b);
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// ── Role buttons ──

export type ButtonStyle = 1 | 2 | 3 | 4;
export interface PickerRole { id: string; name: string; emoji?: string }

/** "<:name:123>" → { id }, "🔥" → { name } (button emojis). */
function buttonEmoji(e?: string): { id?: string; name?: string; animated?: boolean } | undefined {
  const s = (e ?? '').trim();
  if (!s) return undefined;
  const m = s.match(/^<(a?):(\w{2,32}):(\d{15,22})>$/);
  return m ? { id: m[3], name: m[2], animated: m[1] === 'a' } : { name: s };
}

/** A message with role buttons (up to 25: rows of 5). Tapping one gives or removes that role (via the Worker). */
export function rolePickerMessage(title: string, text: string, roles: PickerRole[], style: ButtonStyle, color: number): Record<string, unknown> {
  const buttons = roles.slice(0, 25).map((r) => {
    const b: Record<string, unknown> = { type: 2, style, label: r.name.slice(0, 80), custom_id: `rb_role:${r.id}` };
    const emoji = buttonEmoji(r.emoji);
    if (emoji) b.emoji = emoji;
    return b;
  });
  const rows = [];
  for (let i = 0; i < buttons.length; i += 5) rows.push({ type: 1, components: buttons.slice(i, i + 5) });
  const embed: Record<string, unknown> = { color };
  if (title.trim()) embed.title = title.trim().slice(0, 256);
  if (text.trim()) embed.description = text.trim();
  return { embeds: embed.title || embed.description ? [embed] : [], components: rows, allowed_mentions: { parse: [] } };
}

// ── Server events ──

/** A Discord server event that happens somewhere else (your game). Discord needs an end time for those. */
export function eventBody(o: { name: string; description: string; start: Date; end?: Date | null; location: string; image?: string }): Record<string, unknown> {
  const end = o.end && o.end > o.start ? o.end : new Date(o.start.getTime() + 2 * 3600_000);
  const body: Record<string, unknown> = {
    name: o.name.trim().slice(0, 100),
    privacy_level: 2,
    entity_type: 3,
    scheduled_start_time: o.start.toISOString(),
    scheduled_end_time: end.toISOString(),
    entity_metadata: { location: (o.location.trim() || 'Riftborn on Roblox').slice(0, 100) },
  };
  if (o.description.trim()) body.description = o.description.trim().slice(0, 1000);
  if (o.image) body.image = o.image;
  return body;
}

export function blobToDataUrl(b: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    r.readAsDataURL(b);
  });
}
