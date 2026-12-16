// Browser check of the whole app against a fake Discord (no real webhooks are called).
//   npx vite preview --port 4174
//   PLAYWRIGHT_PATH=$(npm root -g)/playwright node tools/smoke.mjs http://localhost:4174/ <outDir>
import { createRequire } from 'module';
import { readFileSync } from 'fs';
const require = createRequire(process.env.PLAYWRIGHT_PATH + '/');
const { chromium, devices } = require(process.env.PLAYWRIGHT_PATH);

const base = process.argv[2] ?? 'http://localhost:4174/';
const out = process.argv[3] ?? '.';
const HOOK = 'https://discord.com/api/webhooks/123456789012345678/AbCdEfGhIjKlMnOpQrStUvWxYz_0123456789-abcdefghijklmnop';
const FORUM = 'https://discord.com/api/webhooks/223456789012345678/ZyXwVuTsRqPoNmLkJiHgFeDcBa_9876543210-zyxwvutsrqponmlk';

let fails = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${extra}`); if (!ok) fails++; };
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['iPhone 13'] });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('Failed to load resource')) errors.push(m.text()); });
page.on('dialog', (d) => d.accept());

// Fake Discord
const posts = [];
const deletes = [];
await ctx.route('https://discord.com/api/webhooks/**', async (route) => {
  const r = route.request();
  const cors = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
  if (r.method() === 'GET') return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ name: 'Riftborn Hook', channel_id: '900', guild_id: '800' }) });
  if (r.method() === 'DELETE') { deletes.push(r.url()); return route.fulfill({ status: 204, headers: cors, body: '' }); }
  const body = r.postDataBuffer()?.toString('latin1') ?? '';
  const pj = body.match(/name="payload_json"\r\n(?:Content-Type: [^\r]+\r\n)?\r\n([\s\S]*?)\r\n--/);
  posts.push({ url: r.url(), payload: pj ? JSON.parse(Buffer.from(pj[1], 'latin1').toString('utf8')) : null, files: [...body.matchAll(/name="files\[\d+\]"; filename="([^"]+)"/g)].map((m) => m[1]), bytes: body.length });
  return route.fulfill({ status: 200, headers: cors, body: JSON.stringify({ id: String(1000 + posts.length), channel_id: r.url().includes('223456') ? '7001' : '900' }) });
});

const click = (text, sel = 'button') => page.evaluate(([t, s]) => { const el = [...document.querySelectorAll(s)].find((x) => x.textContent.trim().includes(t) && !x.disabled); if (!el) return false; el.click(); return true; }, [text, sel]);
const wait = (ms = 300) => page.waitForTimeout(ms);
const shot = (n) => page.screenshot({ path: `${out}/${n}.png` });

await page.goto(base);
await wait(800);
check('opens on Setup when nothing is connected', await page.evaluate(() => !!document.querySelector('.add-channel')));
await shot('01-setup-empty');

// Add two channels
async function addChannel(name, url, forum) {
  await page.fill('.add-channel input[type=text]', name);
  await page.fill('.add-channel input[type=url]', url);
  if (forum) await page.check('.add-channel input[type=checkbox]');
  await click('Add channel');
  await wait(500);
}
await page.fill('.add-channel input[type=url]', 'https://example.com/nope');
check('rejects a non-webhook link', await page.evaluate(() => !!document.querySelector('.add-channel .err')));
await page.fill('.add-channel input[type=url]', '');
await addChannel('updates', HOOK, false);
await addChannel('#Patch Notes', FORUM, true);
check('channels added and tested', await page.evaluate(() => document.querySelectorAll('.channel').length === 2 && document.querySelector('.channel').textContent.includes('Riftborn Hook')));
check('channel name cleaned up', await page.evaluate(() => document.body.textContent.includes('#patch-notes')));
// Game link + bot look
await page.fill('input[placeholder^="https://www.roblox.com"]', 'https://www.roblox.com/games/1234567/Riftborn');
await page.fill('input[placeholder="Hunters"]', 'Hunters');
await page.fill('input[placeholder="123456789012345678"]', '998877665544332211');
await page.selectOption('.defaults select >> nth=1', { label: '#patch-notes' });
await shot('02-setup-filled');

// Write an update with photos
await click('Post', '.tabs button');
await wait(300);
check('post screen', await page.evaluate(() => !!document.querySelector('.types')));
check('send blocked until required fields filled', await page.evaluate(() => document.querySelector('.send-bar .btn.primary').disabled && document.querySelector('.problems').textContent.includes('Title')));
await page.fill('input[placeholder="v1.4"]', 'v1.4');
await page.fill('input[placeholder="The Frost Rift"]', 'The Frost Rift');
await page.fill('textarea[placeholder^="A new region"]', 'A new region opened up past the glacier. Bring **fire**.');
await page.fill('textarea[placeholder^="New monster"]', 'New monster: Glaciarch\nIce weapons\nCo-op for 4');
const imgs = ['../ui-hub.png', '../ui-printers.png', '../dl2.png'].map((p) => ({ name: p.split('/').pop(), mimeType: 'image/png', buffer: readFileSync(new URL(p, `file://${process.cwd()}/`)) }));
await page.setInputFiles('input[type=file]', imgs);
await page.waitForFunction(() => document.querySelectorAll('.photo:not(.add)').length === 3, null, { timeout: 15000 });
check('3 photos added (shrunk to jpg)', await page.evaluate(() => document.querySelectorAll('.photo:not(.add)').length === 3));
await page.evaluate(() => document.querySelectorAll('.photo .star')[1]?.click());
await wait(200);
await page.evaluate(() => [...document.querySelectorAll('.seg button')].find((b) => b.textContent.includes('@Hunters'))?.click());
await shot('03-compose');
await click('Preview');
await wait(500);
check('preview shows card, gallery and role ping', await page.evaluate(() => {
  const d = document.querySelector('.dc');
  return !!d && d.querySelector('.dc-title').textContent.includes('v1.4 — The Frost Rift') && d.querySelectorAll('.dc-gallery img').length === 3 && d.querySelector('.mention')?.textContent === '@Hunters';
}));
await shot('04-preview');
await page.click('.modal-foot .btn.primary');
await page.waitForFunction(() => document.querySelector('.toast'), null, { timeout: 10000 });
await wait(300);
const p1 = posts[0];
check('sent to the right webhook with ?wait=true', !!p1 && p1.url === `${HOOK}?wait=true`, p1?.url);
check('payload: embed, gallery, role ping, bot name', !!p1 && p1.payload.embeds.length === 3 && p1.payload.embeds[0].title === '🚀 v1.4 — The Frost Rift' && p1.payload.content === '<@&998877665544332211>' && p1.payload.username === 'Riftborn' && p1.payload.allowed_mentions.roles[0] === '998877665544332211');
check('3 photos attached (small screenshots stay PNG)', !!p1 && p1.files.length === 3 && p1.files.every((f) => /^photo\d\.(png|jpg)$/.test(f)), JSON.stringify(p1?.files));
check('success toast with Discord link', await page.evaluate(() => document.querySelector('.toast a')?.href === 'https://discord.com/channels/800/900/1001'));
check('draft cleared after sending', await page.evaluate(() => !document.querySelector('.photo:not(.add)') && document.querySelector('input[placeholder="The Frost Rift"]').value === ''));
await shot('05-sent-toast');

// Patch notes go to the forum channel by default and start a thread
await page.evaluate(() => [...document.querySelectorAll('.type')].find((b) => b.textContent.includes('Patch'))?.click());
await wait(200);
check('patch notes default to #patch-notes', await page.evaluate(() => document.querySelector('.card select').selectedOptions[0].textContent.includes('patch-notes')));
await page.fill('input[placeholder="v1.4.2"]', 'v1.4.2');
await page.fill('textarea[placeholder="Great sword charge attack"]', 'Charge attack\nNew armor set');
await page.fill('textarea[placeholder^="Falling through"]', 'Falling through the map');
await page.click('.send-bar .btn.primary');
await page.waitForFunction((n) => window.__n !== n, posts.length, { timeout: 1000 }).catch(() => {});
await wait(800);
const p2 = posts[1];
check('forum post starts a thread', !!p2 && p2.payload.thread_name === '🛠️ Patch notes v1.4.2' && p2.url.startsWith(FORUM), JSON.stringify(p2?.payload?.thread_name));
check('patch notes sections', !!p2 && p2.payload.embeds[0].description.includes('**✨ New**\n• Charge attack\n• New armor set'));

// History + delete
await click('Sent', '.tabs button');
await wait(300);
check('history lists both posts', await page.evaluate(() => document.querySelectorAll('.sent').length === 2));
await shot('06-history');
await page.evaluate(() => [...document.querySelectorAll('.sent')][1].querySelector('.btn.danger').click());
await wait(600);
check('delete calls Discord', deletes.length === 1 && deletes[0] === `${HOOK}/messages/1001`, deletes[0]);
check('marked deleted', await page.evaluate(() => document.querySelectorAll('.sent.deleted').length === 1));
// Post again
await page.evaluate(() => [...document.querySelectorAll('.sent')][1].querySelectorAll('.btn')[0].click());
await wait(300);
check('post again loads the text', await page.evaluate(() => document.querySelector('input[placeholder="The Frost Rift"]')?.value === 'The Frost Rift'));

// A big phone photo gets shrunk to fit Discord's limit
if (process.env.BIG_PHOTO) {
  await page.setInputFiles('input[type=file]', [{ name: 'IMG_0001.png', mimeType: 'image/png', buffer: readFileSync(process.env.BIG_PHOTO) }]);
  await page.waitForFunction(() => document.querySelectorAll('.photo:not(.add)').length === 1, null, { timeout: 20000 });
  const mb = await page.evaluate(() => parseFloat([...document.querySelectorAll('.card-head')].find((h) => h.textContent.includes('Photos')).querySelector('.muted').textContent.match(/([\d.]+) MB/)?.[1] ?? '99'));
  check('30 MB photo shrunk to about 1 MB or less', mb <= 1.1, `${mb} MB`);
  await page.evaluate(() => document.querySelector('.photo .rm').click());
  await wait(200);
}

// Photos survive a reload
await page.setInputFiles('input[type=file]', [imgs[0]]);
await page.waitForFunction(() => document.querySelectorAll('.photo:not(.add)').length === 1, null, { timeout: 15000 });
await wait(500);
await page.reload();
await wait(1200);
check('draft and photo survive closing the app', await page.evaluate(() => document.querySelectorAll('.photo:not(.add)').length === 1 && document.querySelector('input[placeholder="The Frost Rift"]')?.value === 'The Frost Rift'));

// Setup code moves everything to another device
await click('Setup', '.tabs button');
await wait(300);
await click('Copy my setup code');
await wait(300);
const code = await page.evaluate(async () => document.querySelector('textarea.code')?.value ?? await navigator.clipboard.readText().catch(() => ''));
check('setup code made', code.startsWith('RIFTBORN-'), code.slice(0, 20));
check('no sideways scroll', await page.evaluate(() => document.querySelector('.content').scrollWidth <= document.querySelector('.content').clientWidth));
const ctx2 = await browser.newContext({ ...devices['iPhone 13'] });
const p2page = await ctx2.newPage();
p2page.on('dialog', (d) => d.accept());
await p2page.goto(base);
await p2page.waitForTimeout(800);
await p2page.fill('textarea[placeholder="RIFTBORN-…"]', code);
await p2page.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.textContent.includes('Load setup')).click());
await p2page.waitForTimeout(400);
check('setup code loads on another device', await p2page.evaluate(() => document.querySelectorAll('.channel').length === 2 && document.querySelector('input[placeholder^="https://www.roblox.com"]').value.includes('1234567')));

// Monster card look
await click('Post', '.tabs button');
await page.evaluate(() => [...document.querySelectorAll('.type')].find((b) => b.textContent.includes('monster'))?.click());
await wait(200);
await page.fill('input[placeholder="Glaciarch"]', 'Glaciarch');
await page.fill('input[placeholder="The Frozen Tyrant"]', 'The Frozen Tyrant');
await page.fill('input[placeholder="Frost Rift"]', 'Frost Rift');
await page.evaluate(() => ['Fire', 'Thunder'].forEach((n) => [...document.querySelectorAll('.element')].find((x) => x.textContent.includes(n)).click()));
await click('Preview');
await wait(400);
await shot('07-monster-preview');
await page.evaluate(() => document.querySelector('.modal .x').click());

// Formatting bar, special letters, colour, silent
await page.evaluate(() => document.querySelector('.modal .x')?.click());
await page.evaluate(() => [...document.querySelectorAll('.type')].find((b) => b.textContent.includes('Update'))?.click());
await wait(200);
await page.fill('input[placeholder="The Frost Rift"]', 'Frost Rift');
await page.evaluate(() => document.querySelector('input[placeholder="The Frost Rift"]').setSelectionRange(0, 5));
await page.evaluate(() => document.querySelector('input[placeholder="The Frost Rift"]').closest('.rich').querySelector('button[title="Special letters"]').click());
await wait(300);
await shot('08-fonts');
await page.evaluate(() => [...document.querySelectorAll('.font')].find((b) => b.textContent.startsWith('Bold') && !b.textContent.startsWith('Bold italic') && !b.textContent.startsWith('Bold script') && !b.textContent.startsWith('Bold gothic')).click());
await wait(300);
check('special letters on the selected word', await page.evaluate(() => document.querySelector('input[placeholder="The Frost Rift"]').value === '𝐅𝐫𝐨𝐬𝐭 Rift'));
const body = 'textarea[placeholder^="A new region"]';
await page.fill(body, 'Bring fire');
await page.evaluate((sel) => document.querySelector(sel).setSelectionRange(6, 10), body);
await page.evaluate((sel) => document.querySelector(sel).closest('.rich').querySelector('button[title="Bold"]').click(), body);
await wait(200);
await page.evaluate((sel) => document.querySelector(sel).setSelectionRange(0, 0), body);
await page.evaluate((sel) => document.querySelector(sel).closest('.rich').querySelector('button[title="Big header"]').click(), body);
await wait(200);
check('bold + header buttons', await page.evaluate((sel) => document.querySelector(sel).value === '# Bring **fire**', body));
await page.evaluate(() => { const d = document.querySelector('details.more'); d.open = true; });
await page.evaluate(() => document.querySelector('.swatch[title="Ember"]').click());
await page.evaluate(() => [...document.querySelectorAll('details.more .check input')][0].click());
await wait(200);
await page.evaluate(() => document.querySelector('details.more').scrollIntoView());
await shot('09-more-options');
await click('Preview');
await wait(400);
check('preview renders header and silent note', await page.evaluate(() => !!document.querySelector('.dc .h1') && document.querySelector('.dc').textContent.includes('Silent')));
await shot('10-preview-format');
const before = posts.length;
await page.click('.modal-foot .btn.primary');
await page.waitForFunction(() => document.querySelector('.toast'), null, { timeout: 10000 });
await wait(400);
const p3 = posts[before];
check('sent: fancy title, markdown, colour, silent', !!p3 && p3.payload.embeds[0].title.includes('𝐅𝐫𝐨𝐬𝐭') && p3.payload.embeds[0].description.startsWith('# Bring **fire**') && p3.payload.embeds[0].color === 0xf97316 && p3.payload.flags === 4096, JSON.stringify(p3?.payload?.embeds?.[0]?.title));

// Poll
await page.evaluate(() => [...document.querySelectorAll('.type')].find((b) => b.textContent.includes('Poll'))?.click());
await wait(200);
check('poll hides photos', await page.evaluate(() => ![...document.querySelectorAll('.card-head')].some((h) => h.textContent.includes('Photos'))));
await page.fill('input[placeholder="Which monster should we add next?"]', 'Which monster next?');
await page.fill('textarea[placeholder^="🐍"]', '🐍 Venom wyvern\n🦅 Storm griffin\n🐢 Lava tortoise');
await page.evaluate(() => [...document.querySelectorAll('.check')].find((l) => l.textContent.includes('more than one'))?.querySelector('input').click());
await click('Preview');
await wait(400);
check('poll preview', await page.evaluate(() => document.querySelectorAll('.dc-answer').length === 3));
await shot('11-poll-preview');
const before2 = posts.length;
await page.click('.modal-foot .btn.primary');
await page.waitForFunction(() => document.querySelector('.toast'), null, { timeout: 10000 });
await wait(400);
const p4 = posts[before2];
check('poll sent', !!p4 && p4.payload.poll?.answers.length === 3 && p4.payload.poll.allow_multiselect === true && p4.files.length === 0, JSON.stringify(p4?.payload?.poll));

// Server emojis
await click('Setup', '.tabs button');
await wait(300);
await page.fill('[placeholder="<:xenako:123456789012345678>"]', '<:xenako:112233445566778899>');
await click('Add emoji');
await page.fill('[placeholder="<:xenako:123456789012345678>"]', 'https://cdn.discordapp.com/emojis/223344556677889900.gif?size=96');
await page.locator('label:has-text("Name (optional)") input').fill('skull');
await click('Add emoji');
await wait(200);
check('two server emojis added', await page.evaluate(() => document.querySelectorAll('.emoji-grid .emoji-pick').length === 2));
await page.fill('[placeholder="<:xenako:123456789012345678>"]', '<:fake:100000000000000001>');
const warned = await page.waitForFunction(() => [...document.querySelectorAll('.hint.err')].some((e) => e.textContent.includes('no emoji with ID')), null, { timeout: 15000 }).then(() => true, () => false);
check('warns when an emoji ID does not exist', warned);
await page.fill('[placeholder="<:xenako:123456789012345678>"]', '');
await page.evaluate(() => [...document.querySelectorAll('details.howto')].find((d) => d.textContent.includes('Swap the app')).open = true);
await page.evaluate(() => {
  const slot = (label, text) => { const el = [...document.querySelectorAll('.icon-slot')].find((x) => x.textContent.includes(label)); const sel = el.querySelector('select'); const opt = [...sel.options].find((o) => o.textContent.includes(text)); sel.value = opt.value; sel.dispatchEvent(new Event('change', { bubbles: true })); };
  slot('New monster', ':xenako:');
  slot('Monster: Threat', ':skull:');
});
await wait(200);
await page.evaluate(() => document.querySelector('.icon-slots').scrollIntoView());
await shot('12-emoji-setup');
await click('Post', '.tabs button');
await page.evaluate(() => [...document.querySelectorAll('.type')].find((b) => b.textContent.includes('monster'))?.click());
await wait(200);
await page.fill('input[placeholder="Glaciarch"]', 'XENAKO');
await page.fill('input[placeholder="The Frozen Tyrant"]', 'The awakened star');
const lore = 'textarea[placeholder^="Ancient"]';
await page.fill(lore, 'It wakes ');
await page.evaluate((sel) => { const t = document.querySelector(sel); t.setSelectionRange(t.value.length, t.value.length); t.closest('.rich').querySelector('button[title="Your server emojis"]').click(); }, lore);
await wait(300);
await page.evaluate(() => document.querySelector('.modal .emoji-pick').click());
await wait(200);
check('emoji inserted from picker', await page.evaluate((sel) => document.querySelector(sel).value === 'It wakes <:xenako:112233445566778899> ', lore));
await click('Preview');
await wait(400);
check('preview: heading above the card (missing emoji shows as :name: like Discord)', await page.evaluate(() => { const c = document.querySelector('.dc-content'); return !!c?.querySelector('.h2') && c.textContent.includes('New monster: XENAKO') && !document.querySelector('.dc-title'); }));
await shot('13-emoji-preview');
const before3 = posts.length;
await page.click('.modal-foot .btn.primary');
await page.waitForFunction(() => document.querySelector('.toast'), null, { timeout: 10000 });
await wait(400);
const p5 = posts[before3];
check('sent with server emojis', !!p5 && p5.payload.content.includes('## <:xenako:112233445566778899> New monster: XENAKO') && p5.payload.embeds[0].fields[0].value.startsWith('<a:skull:223344556677889900>') && p5.payload.embeds[0].description.includes('<:xenako:112233445566778899>'), JSON.stringify(p5?.payload?.content));

// Whole emoji set at once + threat stars
await click('Setup', '.tabs button');
await wait(300);
await page.fill('[placeholder="<:xenako:123456789012345678>"]', '<:rb_star:300000000000000001> <a:rb_star_hard:300000000000000002> <:rb_star_empty:300000000000000003>\n<:rb_fire:300000000000000005>');
await wait(200);
check('bulk paste recognised', await page.evaluate(() => [...document.querySelectorAll('.ok')].some((e) => e.textContent.includes('Found 4 emojis — 4 go straight'))));
await click('Add 4 emojis');
await wait(300);
check('stars filled into their spots', await page.evaluate(() => { const st = JSON.parse(localStorage.getItem('riftborn-settings')); return st.icons.star === '<:rb_star:300000000000000001>' && st.icons.starhard === '<a:rb_star_hard:300000000000000002>' && st.icons.starempty === '<:rb_star_empty:300000000000000003>'; }));
await click('Post', '.tabs button');
await page.evaluate(() => [...document.querySelectorAll('.type')].find((b) => b.textContent.includes('monster'))?.click());
await wait(200);
await page.fill('input[placeholder="Glaciarch"]', 'Xenako');
await page.fill('input[type=range]', '8');
await page.evaluate(() => [...document.querySelectorAll('.check')].find((l) => l.textContent.includes('Harder monster'))?.querySelector('input').click());
await wait(200);
check('star preview under the slider', await page.evaluate(() => document.querySelector('.stars')?.textContent.includes('8/10') && document.querySelectorAll('.stars img, .stars').length > 0));
const before4 = posts.length;
await page.click('.send-bar .btn.primary');
await page.waitForFunction((n) => true, null);
await wait(1200);
const p6 = posts[before4];
const tf = p6?.payload?.embeds?.[0]?.fields?.[0];
check('sent with 8 purple flame stars + 2 empty', !!tf && tf.name.endsWith('Threat — Hard') && tf.value.includes('<a:rb_star_hard:300000000000000002>'.repeat(8) + '<:rb_star_empty:300000000000000003>'.repeat(2) + ' 8/10'), JSON.stringify(tf));

// Emojis added earlier without their spots get filled when the app opens
await page.evaluate(() => { const st = JSON.parse(localStorage.getItem('riftborn-settings')); st.icons = {}; localStorage.setItem('riftborn-settings', JSON.stringify(st)); });
await page.reload();
await wait(1000);
await click('Setup', '.tabs button');
await wait(300);
check('star spots filled again on open (setup shows all three)', await page.evaluate(() => document.querySelector('.star-status')?.textContent.includes('All three stars are your own')));
check('version shown', await page.evaluate(() => /Version \d{4}-\d\d-\d\d/.test(document.body.textContent)));
await page.evaluate(() => document.querySelector('.star-status').scrollIntoView());
await shot('14-star-status');

// Weakness picker
await click('Post', '.tabs button');
await page.evaluate(() => [...document.querySelectorAll('.type')].find((b) => b.textContent.includes('monster'))?.click());
await wait(200);
await page.fill('input[placeholder="Glaciarch"]', 'Xenako');
await page.evaluate(() => { const b = (n) => [...document.querySelectorAll('.element')].find((x) => x.textContent.includes(n)); b('Ice').click(); });
await page.evaluate(() => { const b = (n) => [...document.querySelectorAll('.element')].find((x) => x.textContent.includes(n)); b('Fire').click(); });
await wait(200);
check('elements picked in order', await page.evaluate(() => document.querySelectorAll('.element.on').length === 2 && [...document.querySelectorAll('.element.on')].find((x) => x.textContent.includes('Ice')).textContent.includes('1')));
await page.evaluate(() => document.querySelector('.elements').scrollIntoView({ block: 'center' }));
await shot('15-weakness');
const before5 = posts.length;
await page.click('.send-bar .btn.primary');
await wait(1200);
const wf = posts[before5]?.payload?.embeds?.[0]?.fields?.find((f) => f.name.includes('Weakness'));
check('weakness sent with element emojis (your rb_fire, default ice)', !!wf && wf.value === '❄️ Ice  <:rb_fire:300000000000000005> Fire', JSON.stringify(wf));

// Server tab against a fake Worker
const G = '900000000000000001';
const srv = { calls: [], roles: [
  { id: G, name: '@everyone', color: 0, hoist: false, position: 0, managed: false, mentionable: false },
  { id: '910', name: 'Hunters', color: 0x3b82f6, hoist: true, position: 1, managed: false, mentionable: true },
  { id: '911', name: 'Beta Tester', color: 0x10b981, hoist: false, position: 2, managed: false, mentionable: false },
  { id: '912', name: 'Riftborn Bot', color: 0, hoist: false, position: 3, managed: true, mentionable: false },
  { id: '913', name: 'Admin', color: 0xef4444, hoist: true, position: 4, managed: false, mentionable: false },
] };
await ctx.route('https://rb.test.workers.dev/**', async (route) => {
  const r = route.request();
  const u = new URL(r.url());
  const path = u.pathname.replace(/^\/api/, '');
  const body = r.postData() ? JSON.parse(r.postData()) : undefined;
  srv.calls.push({ method: r.method(), path, search: u.search, body, key: r.headers()['x-app-key'] });
  const ok = (b, st = 200) => route.fulfill({ status: st, headers: { 'access-control-allow-origin': '*', 'content-type': 'application/json' }, body: b === undefined ? '' : JSON.stringify(b) });
  if (path === '/users/@me') return ok({ id: '999', username: 'riftbornbot', global_name: 'Riftborn Bot' });
  if (path === '/users/@me/guilds') return ok([{ id: G, name: 'Riftborn Hunters' }]);
  if (path === `/guilds/${G}/members/999`) return ok({ user: { id: '999', username: 'riftbornbot' }, roles: ['912'] });
  if (path === `/guilds/${G}/roles` && r.method() === 'GET') return ok(srv.roles);
  if (path === `/guilds/${G}/roles` && r.method() === 'POST') { const nr = { id: '920', position: 1, managed: false, ...body }; srv.roles.push(nr); return ok(nr); }
  if (path.startsWith(`/guilds/${G}/roles/`) && r.method() === 'PATCH') { const x = srv.roles.find((q) => path.endsWith(q.id)); Object.assign(x, body); return ok(x); }
  if (path === `/guilds/${G}/members/search`) return ok([{ user: { id: '501', username: 'mia', global_name: 'Mia' }, nick: null, roles: ['910'] }]);
  if (path.startsWith(`/guilds/${G}/members/501/roles/`)) return ok(undefined, 204);
  if (path === `/guilds/${G}/channels`) return ok([{ id: '700', name: 'roles', type: 0, position: 2 }, { id: '701', name: 'voice', type: 2, position: 3 }, { id: '702', name: 'updates', type: 0, position: 1 }]);
  if (path === '/channels/700/messages' || path === '/channels/702/messages') return ok({ id: '800', channel_id: '702' });
  if (path === `/guilds/${G}/scheduled-events` && r.method() === 'GET') return ok([]);
  if (path === `/guilds/${G}/scheduled-events` && r.method() === 'POST') return ok({ id: '600', ...body });
  return ok({ message: 'unexpected ' + path }, 404);
});
await click('Server', '.tabs button');
await wait(300);
check('server tab asks to connect', await page.evaluate(() => document.body.textContent.includes('Make the Worker')));
await click('Make my app key');
await wait(200);
const appKey = await page.evaluate(() => document.querySelector('.keybox code')?.textContent ?? '');
check('app key made', appKey.length === 32, appKey);
await page.fill('input[placeholder="https://riftborn.yourname.workers.dev"]', 'https://rb.test.workers.dev');
await shot('16-server-connect');
await click('Connect');
await page.waitForFunction(() => document.querySelector('.server-head'), null, { timeout: 10000 });
await wait(600);
check('connected to the only server', await page.evaluate(() => document.querySelector('.server-head').textContent.includes('Riftborn Hunters')) && srv.calls.every((x) => x.key === appKey));
check('roles listed, locked above the bot', await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.role-row')];
  const locked = rows.filter((r) => r.classList.contains('locked')).map((r) => r.querySelector('.role-name').textContent);
  return rows.length === 4 && locked.includes('Admin') && locked.includes('Riftborn Bot') && !locked.includes('Hunters');
}));
await shot('17-server-roles');
await page.evaluate(() => [...document.querySelectorAll('.role-row')].find((r) => r.textContent.includes('Beta Tester')).click());
await wait(300);
await page.evaluate(() => document.querySelector('.modal .swatch[title="Ember"]').click());
await page.evaluate(() => [...document.querySelectorAll('.modal-foot .btn')].find((b) => b.textContent === 'Save').click());
await wait(600);
const patch = srv.calls.find((x) => x.method === 'PATCH');
check('role edited', !!patch && patch.path === `/guilds/${G}/roles/911` && patch.body.color === 0xf97316 && patch.body.name === 'Beta Tester', JSON.stringify(patch));
await click('New role');
await wait(300);
await page.locator('.modal input[type=text]').first().fill('Hunter Rank 5');
await page.evaluate(() => [...document.querySelectorAll('.modal-foot .btn')].find((b) => b.textContent === 'Create role').click());
await wait(600);
const post = srv.calls.find((x) => x.method === 'POST' && x.path.endsWith('/roles'));
check('role created', !!post && post.body.name === 'Hunter Rank 5', JSON.stringify(post?.body));
// Members
await click('Members', '.seg button');
await wait(400);
await page.fill('input[placeholder="Name or username"]', 'mia');
await click('Search');
await wait(500);
await page.click('.member-row');
await wait(400);
check('member roles shown (Hunters on)', await page.evaluate(() => [...document.querySelectorAll('.modal .role-chip.on')].map((b) => b.textContent).join() === 'Hunters'));
await page.evaluate(() => [...document.querySelectorAll('.modal .role-chip')].find((b) => b.textContent.includes('Beta Tester')).click());
await wait(500);
const put = srv.calls.find((x) => x.method === 'PUT');
check('gave a role', !!put && put.path === `/guilds/${G}/members/501/roles/911`, JSON.stringify(put));
await shot('18-server-member');
await page.evaluate(() => document.querySelector('.modal .x').click());
// Role buttons
await click('Role buttons', '.seg button');
await wait(500);
check('only text channels, in order', await page.evaluate(() => [...document.querySelectorAll('.card select option')].map((o) => o.textContent).join() === '#updates,#roles'));
await page.evaluate(() => ['Hunters', 'Beta Tester'].forEach((n) => [...document.querySelectorAll('.role-chip')].find((b) => b.textContent.includes(n)).click()));
await wait(200);
await page.locator('input[placeholder="🔥 or <:name:id>"]').first().fill('🏹');
await click('Post role buttons');
await wait(600);
const rb = srv.calls.find((x) => x.method === 'POST' && x.path.startsWith('/channels/'));
check('role buttons posted', !!rb && rb.path === '/channels/702/messages' && rb.body.components[0].components.length === 2 && rb.body.components[0].components[0].custom_id === 'rb_role:910' && rb.body.components[0].components[0].emoji.name === '🏹', JSON.stringify(rb?.body?.components));
await shot('19-server-buttons');
// Events
await click('Events', '.seg button');
await wait(400);
await page.locator('.card input[type=text]').first().fill('Double XP weekend');
const future = new Date(Date.now() + 3 * 86400000);
const local = new Date(future.getTime() - future.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
await page.locator('input[type=datetime-local]').first().fill(local);
await click('Create event');
await wait(600);
const ev = srv.calls.find((x) => x.method === 'POST' && x.path.endsWith('/scheduled-events'));
check('event created', !!ev && ev.body.name === 'Double XP weekend' && ev.body.entity_type === 3 && !!ev.body.scheduled_end_time, JSON.stringify(ev?.body));
await shot('20-server-events');
check('no sideways scroll on server tab', await page.evaluate(() => document.querySelector('.content').scrollWidth <= document.querySelector('.content').clientWidth));

check('no console errors', errors.length === 0, errors.join(' | '));
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
await browser.close();
process.exit(fails ? 1 : 0);
