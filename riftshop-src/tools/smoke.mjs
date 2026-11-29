// Browser walk-through on an iPhone: first run, opening packs, the marketplace website (cart, checkout,
// delivery), listing and selling, trading, a trade night, grading, a vault, and an old shop save.
// Usage: PLAYWRIGHT_PATH=$(npm root -g)/playwright node tools/smoke.mjs [baseUrl] [outDir]
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium, devices } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const base = process.argv[2] || 'http://localhost:4174/';
const out = process.argv[3] || 'tests/output';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['iPhone 13'] });
const page = await ctx.newPage();
const errors = [];
const results = [];
const check = (name, ok, detail = '') => results.push(`${ok ? 'PASS' : 'FAIL'} ${name} ${detail}`);
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('Failed to load resource')) errors.push(m.text()); });
const click = (text, sel = 'button') => page.evaluate(([t, s]) => {
  const el = [...document.querySelectorAll(s)].find((x) => x.textContent.trim().includes(t) && !x.disabled);
  if (!el) return false; el.click(); return true;
}, [text, sel]);
const tab = (t) => click(t, 'nav button');
const g = (fn) => page.evaluate(fn);
const closeModals = () => page.evaluate(() => document.querySelectorAll('.modal .x').forEach((x) => x.click()));
const shot = (n) => page.screenshot({ path: `${out}/${n}.png` });
const wait = (ms = 300) => page.waitForTimeout(ms);

await page.goto(base + '?debug');
await page.waitForSelector('.top', { timeout: 30000 });
await wait(800);
await shot('01-first-run');
check('first run', await click('Open my packs'));
await wait();
await shot('02-stash');
check('open pack', await click('Open', '.sealed-row button'));
await wait(400);
await page.click('.tear-pack', { force: true });
await wait(300);
await click('Show all');
await wait(300);
await click('Done');
check('pulled cards', await g(() => Object.keys(window.__store.getState().g.cards).length > 5));

// Marketplace: buy a box from the cheapest store/reseller, and a single
await tab('Shop');
await wait(400);
await shot('03-shop');
await page.click('.web-item >> nth=1'); // booster box
await wait(300);
await shot('04-offers');
const added = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.offer')].filter((r) => !r.classList.contains('locked'));
  const b = rows[0]?.querySelector('.btn.primary');
  if (!b) return false; b.click(); return true;
});
check('add to cart', added);
await closeModals();
await wait();
await click('Singles & slabs', '.web-tabs button');
await wait(300);
await page.fill('input.search', 'jinx');
await wait(300);
await page.click('.web-list .web-item >> nth=0');
await wait(300);
await page.evaluate(() => { const b = document.querySelector('.offer .btn.primary'); b?.click(); });
await closeModals();
await wait();
await click('Cart', '.cart-btn');
await wait(300);
await shot('05-cart');
check('checkout', await click('Pay'));
await wait(300);
check('order placed', await g(() => window.__store.getState().g.orders.length >= 1));
await page.evaluate(() => { window.__store.getState().g.orders.forEach((o) => { o.lost = false; }); });
await click('Orders', '.web-tabs button');
await wait(300);
await shot('06-orders');
await page.evaluate(() => window.__advance(12 * 6));
await wait(500);
await page.evaluate(() => { const s = window.__store; s.setState({ g: { ...s.getState().g, notices: [] } }); });
await page.evaluate(() => { const s = window.__store; s.getState().g.notices = []; s.setState({ rev: s.getState().rev + 1 }); });
check('package delivered', await g(() => window.__store.getState().g.orders.some((o) => o.status === 'delivered')));

// Sell: list the box online at market
await tab('Sell');
await wait(300);
await click('＋ List');
await wait(300);
await page.click('.modal .pick-cards .pick >> nth=0');
await wait(300);
await shot('07-list');
check('listed', await page.evaluate(() => { const b = document.querySelector('.modal-foot .btn.primary'); if (!b || b.disabled) return false; b.click(); return true; }));
await wait(300);
await page.evaluate(() => window.__advance(12 * 4));
await wait(400);
await page.evaluate(() => { const s = window.__store; s.getState().g.notices = []; s.setState({ rev: s.getState().rev + 1 }); });
await shot('08-sell');
check('sold or got an offer', await g(() => { const st = window.__store.getState().g; return st.stats.sold > 0 || st.offers.length > 0; }));

// Trade board
await tab('Trade');
await wait(300);
await shot('09-trade');
await page.click('.trader >> nth=0');
await wait(300);
await page.evaluate(() => { const picks = document.querySelectorAll('.trade-pick'); picks[0]?.querySelector('.pick')?.click(); picks[1]?.querySelector('.pick')?.click(); });
await wait(200);
await shot('10-trade-builder');
check('send trade', await click('Send offer'));
await wait(300);
check('trade answer', await g(() => !!document.querySelector('.trade-foot .chat')));
await closeModals();

// Trade night (Thursday)
await page.evaluate(() => { const s = window.__store; const st = s.getState().g; while (((st.day - 1) % 7) !== 3) st.day++; st.attended = []; s.setState({ rev: s.getState().rev + 1 }); });
await tab('Sell');
await wait(300);
check('go to meetup', await click('Go'));
await wait(300);
await shot('11-meetup');
let deals = 0;
for (let i = 0; i < 12; i++) {
  const done = await g(() => !document.querySelector('.visitor'));
  if (done) break;
  await page.evaluate(() => { const b = document.querySelector('.visitor .btn.primary'); if (b && !b.disabled) b.click(); else [...document.querySelectorAll('.visitor .btn')].find((x) => x.textContent.includes('No thanks'))?.click(); });
  await wait(150);
}
deals = await g(() => window.__store.getState().g.meetup?.deals ?? 0);
await shot('12-meetup-end');
check('meetup deals', deals > 0, String(deals));
await click('Head home');
await wait(200);

// Grading from the binder
await tab('Binder');
await wait(300);
await page.evaluate(() => { const s = window.__store; s.getState().g.cash += 500; s.setState({ rev: s.getState().rev + 1 }); });
await click('owned', '.seg button');
await wait(200);
await page.click('.grid3 .slot >> nth=0');
await wait(300);
check('grade it', await click('Grade it'));
await click('Express');
check('send to grader', await click('Send to PSA'));
await closeModals();
await page.evaluate(() => window.__advance(13));
await wait(500);
check('grade reveal', await g(() => !!document.querySelector('.grade-pop')));
await page.evaluate(() => { const s = window.__store; s.getState().g.reveals = []; s.getState().g.notices = []; s.setState({ rev: s.getState().rev + 1 }); });

// Vault + home
await tab('Shop');
await click('Vaults', '.web-tabs button');
await wait(300);
await page.evaluate(() => document.querySelector('.vault.v-starter .btn.gold')?.click());
await wait(300);
await page.click('.vault-box', { force: true });
await wait(400);
await shot('13-vault');
check('vault opened', await g(() => !!document.querySelector('.vault-value')));
await closeModals();
await tab('Home');
await wait(400);
await page.evaluate(() => document.querySelector('.content').scrollTo(0, 0));
await shot('14-home');
check('no sideways scroll', await g(() => document.querySelector('.content').scrollWidth <= document.querySelector('.content').clientWidth));

// Singles: filter by value
await tab('Shop');
await click('Singles & slabs', '.web-tabs button');
await click('All games', '.game-tabs button');
check('value filter', await click('$100–500', '.value-filter button'));
await wait(400);
await shot('15a-singles-value');
check('values in range', await g(() => {
  const vals = [...document.querySelectorAll('.web-list .web-item .small:last-child')].map((e) => parseFloat(e.textContent.replace(/[^0-9.]/g, '')));
  return vals.length > 0 && vals.every((v) => v >= 100 && v < 500) && vals.every((v, i) => i === 0 || v <= vals[i - 1]);
}));
await click('Any value', '.value-filter button');

// One Piece and Magic: shop by game, open a Magic Collector pack, browse the One Piece binder
await tab('Shop');
await click('Sealed', '.web-tabs button');
check('magic tab', await click('Magic', '.game-tabs button'));
await wait(300);
await page.selectOption('.set-select', 'FDN-C');
await wait(300);
await shot('15-shop-magic');
check('collector box listed', await g(() => document.querySelector('.web-list')?.textContent.includes('Collector Booster Box (12 packs)')));
await page.evaluate(() => { const s = window.__store; s.getState().g.sealed['FDN-C:pack'] = 1; s.getState().g.sealed['OP13:box'] = 1; s.setState({ rev: s.getState().rev + 1 }); });
await tab('Stash');
await wait(300);
await shot('16-stash-multi');
check('open magic pack', await page.evaluate(() => {
  const set = [...document.querySelectorAll('.sealed-set')].find((x) => x.textContent.includes('Foundations Collector'));
  const b = set && [...set.querySelectorAll('button')].find((x) => x.textContent.trim() === 'Open');
  if (!b) return false; b.click(); return true;
}));
await wait(500);
await page.click('.tear-pack', { force: true });
await wait(400);
await click('Show all');
await wait(400);
await shot('17-magic-pulls');
check('15 magic cards', await g(() => document.querySelector('.summary')?.textContent.includes('15 cards') || document.querySelectorAll('.summary-grid .slot').length >= 15));
await click('Done');
await wait(300);
await tab('Binder');
await wait(300);
check('one piece binder', await click('One Piece', '.game-tabs button'));
await wait(400);
await shot('18-binder-op');
check('binder capped', await g(() => document.querySelectorAll('.grid3 .slot').length > 0 && document.querySelectorAll('.grid3 .slot').length <= 150));

// An old card-shop save starts fresh and is kept in backups
const ctx2 = await browser.newContext({ ...devices['iPhone 13'] });
await ctx2.addInitScript(() => { if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('riftshop-save-v1', JSON.stringify({ version: 6, cash: 7000, level: 8, day: 19, cards: {}, slabs: [], shelf: [], display: [], savedAt: Date.now() })); } });
const p2 = await ctx2.newPage();
p2.on('pageerror', (e) => errors.push('old save: ' + e.message));
await p2.goto(base + '?debug');
await p2.waitForTimeout(1200);
const old = await p2.evaluate(() => ({ cash: window.__store.getState().g.cash, version: window.__store.getState().g.version, backup: JSON.parse(localStorage.getItem('riftshop-backups') || '[]').map((b) => b.label), notice: window.__store.getState().g.notices.map((n) => n.title) }));
check('old shop save → fresh trader + backup', old.cash === 800 && old.version === 10 && old.backup.some((l) => l.includes('Card shop')), JSON.stringify(old));
await ctx2.close();

await browser.close();
console.log(results.join('\n'));
console.log(errors.length ? 'ERRORS\n' + errors.join('\n') : 'No console errors');
