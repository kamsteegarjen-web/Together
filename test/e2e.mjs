// End-to-end UI test against the mock backend: two partners in two tabs.
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
import fs from 'fs';
const BASE = 'http://localhost:8765/';
const shots = new URL('./out/shots/', import.meta.url).pathname;
fs.mkdirSync(shots, { recursive: true });
const results = [];
const check = (ok, name) => { results.push([ok, name]); console.log(ok ? 'PASS' : 'FAIL', name); };

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } });
const errors = [];
async function open(label) {
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(`${label}: ${e.message}`));
  p.on('console', async (m) => { if (m.type() === 'error') { errors.push(`${label}: ${m.text()}`); try { const v = await Promise.all(m.args().map((x) => x.jsonValue())); console.log('STACK', JSON.stringify(v).slice(0, 900)); } catch {} } });
  p.on('dialog', (d) => d.accept());
  await p.goto(BASE);
  return p;
}
async function login(p, email) {
  await p.getByLabel(/Email|почта|E-mail/).fill(email);
  await p.locator('form button.primary').click();
  await p.getByLabel(/code|Код|code/i).fill('123456');
  await p.locator('form button.primary').click();
  await p.locator('.sidebar').waitFor();
}

const a = await open('A');
await a.evaluate(() => localStorage.clear());
await a.reload();
await a.screenshot({ path: shots + '01-login.png' });

// invite-only
await a.getByLabel(/Email/).fill('stranger@example.com');
await a.locator('form button.primary').click();
check(await a.getByText('not been invited').isVisible(), 'uninvited email shows friendly refusal');
await a.reload();

await login(a, 'arjen@example.com');
check(await a.getByRole('heading', { name: /Goede(morgen|middag|navond), Arjen/ }).isVisible(), 'Arjen sees Dutch (own language)');

const l = await open('L');
await login(l, 'lyudmila@example.com');
check(await l.getByRole('heading', { name: /(Доброе утро|Добрый день|Добрый вечер), Lyudmila/ }).isVisible(), 'Lyudmila sees Russian independently');
await a.screenshot({ path: shots + '02-today-nl.png', fullPage: true });

// shared roadmap sync
await a.goto(BASE + '#/roadmap');
await a.getByRole('button', { name: /Voorgestelde/ }).click();
await a.waitForTimeout(300);
await l.goto(BASE + '#/roadmap');
await l.waitForTimeout(300);
const lCount = await l.locator('ul.items > li').count();
check(lCount === 7, `partner receives seeded roadmap live (${lCount})`);
await l.locator('ul.items > li input[type=checkbox]').first().check();
await a.waitForTimeout(300);
check(await a.locator('ul.items > li.done').count() === 1, 'checkbox change syncs to Arjen in real time');
await a.screenshot({ path: shots + '03-roadmap-nl.png', fullPage: true });

// simultaneous edit -> conflict detection
await a.locator('ul.items > li').nth(1).getByRole('button', { name: 'Bewerken' }).click();
await l.locator('ul.items > li').nth(1).getByRole('button', { name: 'Изменить' }).click();
await l.locator('.sheet input').first().fill('Lyudmila version');
await l.locator('.sheet button.primary').click();
await a.waitForTimeout(200);
await a.locator('.sheet input').first().fill('Arjen version');
await a.locator('.sheet button.primary').click();
await a.waitForTimeout(400);
check(await a.locator('.toast').filter({ hasText: /zojuist/ }).isVisible(), 'stale simultaneous edit is detected, not silently overwritten');
check(await a.getByText('Lyudmila version').count() >= 1, 'latest version shown after conflict');
await a.keyboard.press('Escape');

// private journal
await l.goto(BASE + '#/journal');
await l.getByRole('button', { name: /Новая запись/ }).click();
await l.locator('.sheet textarea').fill('Secret thoughts');
await l.locator('.sheet button.primary').click();
await l.getByRole('button', { name: /Новая запись/ }).click();
await l.locator('.sheet textarea').fill('Shared reflection');
await l.locator('.sheet input[type=checkbox]').check();
await l.locator('.sheet button.primary').click();
await a.goto(BASE + '#/journal');
await a.waitForTimeout(300);
check(await a.getByText('Shared reflection').isVisible(), 'explicitly shared journal entry visible to partner');
check(await a.getByText('Secret thoughts').count() === 0, 'private journal entry NOT visible to partner');
await l.screenshot({ path: shots + '04-journal-ru.png', fullPage: true });

// decisions need both
await a.goto(BASE + '#/decisions');
await a.getByRole('button', { name: /Voorstellen/ }).click();
await a.locator('.sheet input').first().fill('Live in Utrecht for a trial year');
await a.locator('.sheet button.primary').click();
await a.getByRole('button', { name: 'Ik ga akkoord' }).click();
await a.waitForTimeout(200);
check(await a.locator('.dstatus-open').isVisible(), 'one approval keeps decision open');
await l.goto(BASE + '#/decisions');
await l.getByRole('button', { name: /согласен/ }).click();
await a.waitForTimeout(400);
check(await a.locator('.dstatus-approved').isVisible(), 'decision approved only after both agree (synced)');
await a.screenshot({ path: shots + '05-decisions-nl.png', fullPage: true });

// finances
await a.goto(BASE + '#/money');
const addLine = async (p, idx, label, amount) => {
  await p.locator('section.card').filter({ has: p.locator('h2') }).nth(idx + 1).getByRole('button', { name: /Budgetregel/ }).click();
  await p.locator('.sheet input').nth(0).fill(label);
  await p.locator('.sheet input').nth(1).fill(String(amount));
  await p.locator('.sheet button.primary').click();
};
await addLine(a, 0, 'Salary Arjen', 4000);
await addLine(a, 1, 'Rent', 1500);
await addLine(a, 2, 'Savings', 500);
await a.waitForTimeout(200);
const overview = await a.locator('.overview').innerText();
check(/2\.000/.test(overview.replace(/\s/g, '')), 'budget overview computes unallocated (4000-1500-500=2000)');
await a.screenshot({ path: shots + '06-money-nl.png', fullPage: true });

// language switch per user persists, does not affect partner
await l.goto(BASE + '#/settings');
await l.locator('#content select').first().selectOption('en');
await l.waitForTimeout(300);
check(await l.getByRole('heading', { name: 'Settings' }).isVisible(), 'Lyudmila switches to English');
await a.goto(BASE + '#/today'); await a.waitForTimeout(200);
check(await a.getByRole('heading', { name: /Arjen/ }).innerText().then((t) => t.startsWith('Goede')), 'Arjen stays in Dutch');

// Us page & health in English, then export
await l.goto(BASE + '#/together');
await l.screenshot({ path: shots + '07-us-en.png', fullPage: true });
await l.goto(BASE + '#/health');
await l.screenshot({ path: shots + '08-health-en.png', fullPage: true });

// mobile layout
const m = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const mp = await m.newPage();
mp.on('pageerror', (e) => errors.push('M: ' + e.message));
await mp.goto(BASE);
await login(mp, 'lyudmila@example.com').catch(() => {});
await mp.locator('.bottom-nav').waitFor();
await mp.screenshot({ path: shots + '09-mobile-today.png' });
await mp.locator('.bottom-nav button').click();
await mp.screenshot({ path: shots + '10-mobile-more.png' });
await mp.locator('.more-grid button').filter({ hasText: /Decisions|Решения/ }).click();
await mp.screenshot({ path: shots + '11-mobile-decisions.png', fullPage: true });
const overflow = await mp.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
check(!overflow, 'no horizontal overflow on phone width');

check(errors.length === 0, 'no runtime errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
await browser.close();
const failed = results.filter(([ok]) => !ok).length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
