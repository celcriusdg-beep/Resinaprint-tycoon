// Talking to Discord through channel webhooks. No bot token and no server: each channel's webhook link is
// stored on this device only, and the phone posts straight to Discord.
// Docs: https://discord.com/developers/docs/resources/webhook#execute-webhook

export interface Webhook {
  id: string;
  token: string;
}

/** Discord's limits for one webhook message. */
export const LIMITS = {
  content: 2000,
  title: 256,
  description: 4096,
  fieldName: 256,
  fieldValue: 1024,
  fields: 25,
  embeds: 10,
  embedTotal: 6000,
  files: 10,
  username: 80,
  threadName: 100,
  pollQuestion: 300,
  pollAnswer: 55,
  pollAnswers: 10,
  /** Total upload size we allow (Discord's limit without a server boost is 10 MB). */
  uploadBytes: 9.5 * 1024 * 1024,
};

const HOOK = /^https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/api(?:\/v\d+)?\/webhooks\/(\d{15,22})\/([\w-]{20,})\/?(?:\?.*)?$/i;

/** Read a webhook link (any Discord domain / API version). Returns null if it isn't one. */
export function parseWebhook(url: string): Webhook | null {
  const m = url.trim().match(HOOK);
  return m ? { id: m[1], token: m[2] } : null;
}

export function webhookUrl(h: Webhook): string {
  return `https://discord.com/api/webhooks/${h.id}/${h.token}`;
}

export interface EmbedField { name: string; value: string; inline?: boolean }
export interface Embed {
  title?: string;
  description?: string;
  url?: string;
  color?: number;
  timestamp?: string;
  author?: { name: string; icon_url?: string; url?: string };
  footer?: { text: string; icon_url?: string };
  image?: { url: string };
  thumbnail?: { url: string };
  fields?: EmbedField[];
}

export interface MessagePayload {
  content?: string;
  username?: string;
  avatar_url?: string;
  embeds?: Embed[];
  attachments?: { id: number; filename: string; description?: string }[];
  allowed_mentions: { parse: ('everyone' | 'roles' | 'users')[]; roles?: string[] };
  /** Forum channels: every post becomes a new thread with this name. */
  thread_name?: string;
  /** 4096 = silent (no push notification). */
  flags?: number;
  poll?: Poll;
}

export interface Poll {
  question: { text: string };
  answers: { poll_media: { text: string; emoji?: { id?: string; name?: string } } }[];
  /** Hours, 1–768. */
  duration: number;
  allow_multiselect: boolean;
}

export const SILENT = 4096;

export interface OutFile { name: string; blob: Blob }

/** Characters that count towards Discord's 6,000 per-message embed limit. */
export function embedChars(embeds: Embed[]): number {
  let n = 0;
  for (const e of embeds) {
    n += (e.title ?? '').length + (e.description ?? '').length + (e.footer?.text ?? '').length + (e.author?.name ?? '').length;
    for (const f of e.fields ?? []) n += f.name.length + f.value.length;
  }
  return n;
}

/** Problems that would make Discord refuse the message (empty = fine). */
export function checkMessage(p: MessagePayload, files: OutFile[]): string[] {
  const out: string[] = [];
  const embeds = p.embeds ?? [];
  if (!p.content?.trim() && !embeds.length && !files.length && !p.poll) out.push('The message is empty.');
  if (p.poll) {
    const q = p.poll.question.text.trim();
    if (q.length > LIMITS.pollQuestion) out.push(`The poll question is too long (${q.length}/${LIMITS.pollQuestion}).`);
    if (p.poll.answers.length < 2) out.push('A poll needs at least 2 answers (one per line).');
    if (p.poll.answers.length > LIMITS.pollAnswers) out.push(`A poll can have ${LIMITS.pollAnswers} answers at most.`);
    for (const x of p.poll.answers) if (x.poll_media.text.length > LIMITS.pollAnswer) out.push(`Answer “${x.poll_media.text.slice(0, 20)}…” is too long (${x.poll_media.text.length}/${LIMITS.pollAnswer}).`);
  }
  if ((p.content ?? '').length > LIMITS.content) out.push(`The text is ${(p.content ?? '').length} characters; Discord allows ${LIMITS.content}.`);
  if (embeds.length > LIMITS.embeds) out.push(`Too many embeds (${embeds.length}/${LIMITS.embeds}).`);
  for (const e of embeds) {
    if ((e.title ?? '').length > LIMITS.title) out.push(`The title is too long (${(e.title ?? '').length}/${LIMITS.title}).`);
    if ((e.description ?? '').length > LIMITS.description) out.push(`The text is too long (${(e.description ?? '').length}/${LIMITS.description}).`);
    if ((e.fields ?? []).length > LIMITS.fields) out.push('Too many fields.');
    for (const f of e.fields ?? []) if (f.value.length > LIMITS.fieldValue) out.push(`"${f.name}" is too long (${f.value.length}/${LIMITS.fieldValue}).`);
  }
  if (embedChars(embeds) > LIMITS.embedTotal) out.push(`All text together is ${embedChars(embeds)} characters; Discord allows ${LIMITS.embedTotal}.`);
  if (files.length > LIMITS.files) out.push(`Too many photos (${files.length}/${LIMITS.files}).`);
  const bytes = files.reduce((t, f) => t + f.blob.size, 0);
  if (bytes > LIMITS.uploadBytes) out.push(`Photos are ${(bytes / 1024 / 1024).toFixed(1)} MB; Discord allows about 10 MB per message.`);
  if (p.thread_name !== undefined && !p.thread_name.trim()) out.push('Forum posts need a title (it becomes the thread name).');
  return out;
}

/** The multipart body Discord expects: payload_json + files[n]. */
export function formData(p: MessagePayload, files: OutFile[]): FormData {
  const fd = new FormData();
  fd.append('payload_json', JSON.stringify({ ...p, attachments: files.map((f, i) => ({ id: i, filename: f.name })) }));
  files.forEach((f, i) => fd.append(`files[${i}]`, f.blob, f.name));
  return fd;
}

export interface SentMessage { id: string; channel_id: string }

export class DiscordError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function explain(r: Response): Promise<DiscordError> {
  let detail = '';
  try {
    const j = await r.json();
    detail = j.message ?? '';
    if (j.errors) detail += ` (${JSON.stringify(j.errors).slice(0, 300)})`;
  } catch { /* not JSON */ }
  if (r.status === 401 || r.status === 404) return new DiscordError('Discord says this webhook doesn\'t exist anymore. Make a new one in the channel settings and paste it in Setup.', r.status);
  if (r.status === 413) return new DiscordError('The photos are too big for Discord. Remove one or two and try again.', r.status);
  if (r.status === 429) return new DiscordError('Discord says slow down. Wait a few seconds and try again.', r.status);
  return new DiscordError(`Discord refused the post${detail ? `: ${detail}` : ` (error ${r.status})`}.`, r.status);
}

const wait = (ms: number) => new Promise((res) => setTimeout(res, ms));

/** Post a message. `threadId` posts inside an existing thread. Retries once if Discord rate-limits. */
export async function send(h: Webhook, p: MessagePayload, files: OutFile[], threadId?: string, f: typeof fetch = fetch): Promise<SentMessage> {
  const q = new URLSearchParams({ wait: 'true' });
  if (threadId) q.set('thread_id', threadId);
  for (let attempt = 0; attempt < 2; attempt++) {
    let r: Response;
    try {
      r = await f(`${webhookUrl(h)}?${q}`, { method: 'POST', body: formData(p, files) });
    } catch {
      throw new DiscordError('Couldn\'t reach Discord. Check your internet connection — your post is still here.', 0);
    }
    if (r.status === 429 && attempt === 0) {
      let after = 2;
      try { after = Math.min(10, (await r.clone().json()).retry_after ?? 2); } catch { /* ignore */ }
      await wait(after * 1000);
      continue;
    }
    if (!r.ok) throw await explain(r);
    return (await r.json()) as SentMessage;
  }
  throw new DiscordError('Discord says slow down. Wait a few seconds and try again.', 429);
}

export interface WebhookInfo { name: string; channel_id: string; guild_id?: string; avatar?: string | null }

/** Check a webhook works and find its channel and server. */
export async function webhookInfo(h: Webhook, f: typeof fetch = fetch): Promise<WebhookInfo> {
  let r: Response;
  try {
    r = await f(webhookUrl(h));
  } catch {
    throw new DiscordError('Couldn\'t reach Discord. Check your internet connection.', 0);
  }
  if (!r.ok) throw await explain(r);
  return (await r.json()) as WebhookInfo;
}

/** Delete a message this webhook sent. */
export async function deleteMessage(h: Webhook, messageId: string, threadId?: string, f: typeof fetch = fetch): Promise<void> {
  const q = threadId ? `?thread_id=${threadId}` : '';
  let r: Response;
  try {
    r = await f(`${webhookUrl(h)}/messages/${messageId}${q}`, { method: 'DELETE' });
  } catch {
    throw new DiscordError('Couldn\'t reach Discord. Check your internet connection.', 0);
  }
  if (!r.ok && r.status !== 404) throw await explain(r);
}

/** Link that opens the message in the Discord app. */
export function messageLink(guildId: string | undefined, channelId: string, messageId: string): string {
  return `https://discord.com/channels/${guildId ?? '@me'}/${channelId}/${messageId}`;
}

/** Discord timestamp tag that shows in each reader's own time zone. Styles: F full, R "in 2 hours", f short. */
export function timeTag(date: Date, style: 'F' | 'R' | 'f' | 't' | 'D' = 'F'): string {
  return `<t:${Math.floor(date.getTime() / 1000)}:${style}>`;
}
