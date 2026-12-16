// Riftborn Updates — Cloudflare Worker that lets the app manage your Discord server through your bot.
//
// It keeps your bot token on Cloudflare (never on your phone) and only allows the few things the app needs:
// roles, giving/taking roles, role buttons, server events. Everything else is refused.
//
// Set these in Cloudflare → your Worker → Settings → Variables and Secrets:
//   BOT_TOKEN   (Secret)  your bot's token from the Discord Developer Portal → Bot → Reset Token
//   APP_KEY     (Secret)  the app key the Riftborn Updates app made for you (Server tab → Connect)
//   PUBLIC_KEY  (Text)    Developer Portal → General Information → Public Key (only needed for role buttons)
//
// Role buttons: in the Developer Portal → General Information, set "Interactions Endpoint URL" to
//   https://<your-worker>.workers.dev/interactions

const API = 'https://discord.com/api/v10';

/** The only Discord API calls the app may make: [method, path pattern]. */
const ALLOWED = [
  ['GET', /^\/users\/@me$/],
  ['GET', /^\/users\/@me\/guilds$/],
  ['GET', /^\/guilds\/\d+\/roles$/],
  ['POST', /^\/guilds\/\d+\/roles$/],
  ['PATCH', /^\/guilds\/\d+\/roles\/\d+$/],
  ['DELETE', /^\/guilds\/\d+\/roles\/\d+$/],
  ['GET', /^\/guilds\/\d+\/members\/search$/],
  ['GET', /^\/guilds\/\d+\/members\/\d+$/],
  ['PUT', /^\/guilds\/\d+\/members\/\d+\/roles\/\d+$/],
  ['DELETE', /^\/guilds\/\d+\/members\/\d+\/roles\/\d+$/],
  ['GET', /^\/guilds\/\d+\/channels$/],
  ['POST', /^\/channels\/\d+\/messages$/],
  ['GET', /^\/guilds\/\d+\/scheduled-events$/],
  ['POST', /^\/guilds\/\d+\/scheduled-events$/],
  ['DELETE', /^\/guilds\/\d+\/scheduled-events\/\d+$/],
];

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
  'access-control-allow-headers': 'content-type, x-app-key',
  'access-control-max-age': '86400',
};

function json(body, status = 200, extra = {}) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...extra } });
}

/** Compare secrets without leaking how much matched. */
function same(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

function discord(env, method, path, body) {
  return fetch(API + path, {
    method,
    headers: {
      authorization: `Bot ${env.BOT_TOKEN}`,
      'content-type': 'application/json',
      'x-audit-log-reason': 'Riftborn Updates app',
      'user-agent': 'DiscordBot (riftborn-updates, 1.0)',
    },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
}

/** The app's calls: /api/<discord path>, checked against ALLOWED and the app key. */
async function proxy(request, env, url) {
  if (!env.BOT_TOKEN || !env.APP_KEY) return json({ message: 'The Worker is missing BOT_TOKEN or APP_KEY. Add them in Cloudflare → Settings → Variables and Secrets.' }, 500, CORS);
  if (!same(request.headers.get('x-app-key') ?? '', env.APP_KEY)) return json({ message: 'Wrong app key. Copy it again from the app into the Worker\'s APP_KEY.' }, 401, CORS);
  const path = url.pathname.slice(4);
  if (!ALLOWED.some(([m, re]) => m === request.method && re.test(path))) return json({ message: 'Not allowed.' }, 403, CORS);
  const body = request.method === 'GET' || request.method === 'DELETE' ? undefined : await request.text();
  const r = await discord(env, request.method, path + url.search, body);
  const text = await r.text();
  return new Response(text || null, { status: r.status, headers: { 'content-type': r.headers.get('content-type') ?? 'application/json', ...CORS } });
}

function hex(s) {
  const out = new Uint8Array(s.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(s.substr(i * 2, 2), 16);
  return out;
}

/** Discord signs every interaction; unsigned or wrongly signed requests are refused. */
async function verified(request, env, body) {
  const sig = request.headers.get('x-signature-ed25519');
  const ts = request.headers.get('x-signature-timestamp');
  if (!sig || !ts || !env.PUBLIC_KEY) return false;
  try {
    const data = new TextEncoder().encode(ts + body);
    try {
      const key = await crypto.subtle.importKey('raw', hex(env.PUBLIC_KEY), { name: 'Ed25519' }, false, ['verify']);
      return await crypto.subtle.verify('Ed25519', key, hex(sig), data);
    } catch {
      // Older Workers runtimes call it NODE-ED25519.
      const key = await crypto.subtle.importKey('raw', hex(env.PUBLIC_KEY), { name: 'NODE-ED25519', namedCurve: 'NODE-ED25519' }, false, ['verify']);
      return await crypto.subtle.verify('NODE-ED25519', key, hex(sig), data);
    }
  } catch {
    return false;
  }
}

/** Someone tapped a role button: give the role, or take it away if they already have it. */
async function interaction(request, env) {
  const body = await request.text();
  if (!(await verified(request, env, body))) return new Response('Bad signature', { status: 401 });
  const i = JSON.parse(body);
  if (i.type === 1) return json({ type: 1 }); // Discord checking the endpoint
  const m = i.type === 3 && /^rb_role:(\d+)$/.exec(i.data?.custom_id ?? '');
  if (!m || !i.guild_id || !i.member) return json({ type: 4, data: { content: 'That button doesn\'t do anything.', flags: 64 } });
  const role = m[1];
  const user = i.member.user.id;
  const has = (i.member.roles ?? []).includes(role);
  const r = await discord(env, has ? 'DELETE' : 'PUT', `/guilds/${i.guild_id}/members/${user}/roles/${role}`);
  const content = r.ok
    ? has ? `Removed <@&${role}>.` : `You got <@&${role}>!`
    : 'I couldn\'t change that role. A server admin needs to move my role above it.';
  return json({ type: 4, data: { content, flags: 64, allowed_mentions: { parse: [] } } });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (url.pathname === '/interactions' && request.method === 'POST') return interaction(request, env);
    if (url.pathname.startsWith('/api/')) return proxy(request, env, url);
    if (url.pathname === '/') return json({ ok: true, app: 'riftborn-updates', interactions: !!env.PUBLIC_KEY }, 200, CORS);
    return json({ message: 'Not found' }, 404, CORS);
  },
};
