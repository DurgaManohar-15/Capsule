/**
 * End-to-end check of the built extension and dashboard in a real browser:
 * capture -> save -> dashboard -> edit -> transfer -> delete.
 * The AI sites are replaced by local fixtures, so nothing is sent anywhere.
 *
 *   npm run build:extension && npx playwright install chromium && npm run test:e2e
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const extension = path.join(root, 'apps/extension/dist');
const fixture = (name) => readFileSync(path.join(root, 'e2e/fixtures', name), 'utf8');
const step = (text) => console.log(`ok - ${text}`);
/** Set this and build with the same VITE_DASHBOARD_URL to test the production build. */
const DASHBOARD = process.env.E2E_DASHBOARD_URL || 'http://localhost:5173';
const EMAIL = 'tester@gmail.com';

const dashboard = spawn(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js'), ...(process.env.E2E_DASHBOARD_URL ? ['preview'] : []), '--port', new URL(DASHBOARD).port, '--strictPort'], {
  cwd: path.join(root, 'apps/dashboard'),
  env: { ...process.env, VITE_SUPABASE_URL: 'https://e2e.supabase.co', VITE_SUPABASE_ANON_KEY: 'e2e' },
  stdio: 'ignore',
});

const profile = mkdtempSync(path.join(tmpdir(), 'cb-'));
const launch = () => chromium.launchPersistentContext(profile, {
  executablePath: process.env.CHROMIUM_PATH || undefined,
  channel: process.env.CHROMIUM_PATH ? undefined : 'chromium',
  args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
});
let context = await launch();

const until = async (check, message, timeout = 10_000) => {
  const end = Date.now() + timeout;
  for (;;) {
    const value = await check().catch(() => undefined);
    if (value) return value;
    if (Date.now() > end) throw new Error(`Timed out: ${message}`);
    await new Promise((r) => setTimeout(r, 100));
  }
};

try {
  let worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  const stored = () =>
    worker.evaluate(async () =>
      Object.entries(await chrome.storage.local.get(null))
        .filter(([key]) => key.startsWith('contextbridge_capsule:'))
        .map(([, value]) => value),
    );
  const html = (body) => (route) => route.fulfill({ contentType: 'text/html', body });
  await context.route('https://chatgpt.com/**', html(fixture('chatgpt.html')));
  await context.route('https://claude.ai/**', html(fixture('claude.html')));

  // --- Capture ---
  const chat = await context.newPage();
  await chat.goto('https://chatgpt.com/c/1');
  await chat.locator('#contextbridge-inline-root button').click();
  const fromEnd = () =>
    chat.evaluate(() => {
      const el = document.getElementById('scroller');
      return el.scrollHeight - el.scrollTop - el.clientHeight;
    });
  const before = await fromEnd();
  await chat.getByRole('button', { name: 'Save Current Conversation' }).click();
  await chat.locator('#contextbridge-scan-root .cb-count', { hasText: 'messages' }).waitFor();
  if (process.env.E2E_SHOTS) await chat.screenshot({ path: `${process.env.E2E_SHOTS}/scan.png` });
  step('lightning border is shown while the chat is read');
  await chat.locator('.cb-status').waitFor({ timeout: 90_000 });
  await chat.locator('#contextbridge-scan-root').waitFor({ state: 'detached' });
  step('and disappears when the capsule is saved');
  const [capsule] = await until(async () => ((await stored()).length ? stored() : null), 'capsule saved');
  const expected = await chat.evaluate(() => window.expected.map(([role]) => role));
  assert.deepEqual(capsule.messages.map((m) => m.role), expected);
  step(`captured all ${expected.length} messages in order, including repeated ones`);
  assert.equal(capsule.capture.status, 'complete', JSON.stringify(capsule.capture));
  assert.ok(!JSON.stringify(capsule.messages).includes('HIDDEN COPY'));
  const rich = capsule.messages[1].content;
  assert.match(rich, /```java\nclass F0 \{\n    int id;\n\n\n\}\n```/);
  assert.match(rich, /1\. One\n\n? *- Nested\n2\. Two/);
  assert.match(rich, /\| Name \| Type \|\n\| --- \| --- \|\n\| id \| Long \|/);
  assert.doesNotMatch(rich, /Copy|said/);
  assert.equal(capsule.messages[6].content, 'Add feature 3\n  with an indented line');
  step('kept code, blank lines, nested lists, tables and indentation');
  assert.ok(Math.abs((await fromEnd()) - before) < 5);
  step('returned to the original scroll position');
  assert.equal(
    await chat.evaluate(async () => (await indexedDB.databases()).length), 0,
    'the website must not receive a copy of the transcript',
  );
  step('left no copy of the transcript in the website\'s own storage');

  // --- Dashboard ---
  await context.route('https://e2e.supabase.co/**', (route) => route.fulfill({ status: 200, json: {} }));
  const openDashboard = async (query = '') => {
    const tab = await context.newPage();
    await tab.goto(`${DASHBOARD}/${query}`);
    return tab;
  };
  const googleButton = (tab) => tab.getByRole('button', { name: 'Sign in with Google' });
  /** Puts a login in place as Google sign-in would. */
  const signIn = async (tab) => {
    await googleButton(tab).waitFor();
    await tab.evaluate((email) => {
      const expires = Math.floor(Date.now() / 1000) + 36_000;
      const part = (o) => btoa(JSON.stringify(o)).replace(/=+$/, '');
      localStorage.setItem('contextbridge_auth', JSON.stringify({
        access_token: `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: 'u1', exp: expires, email })}.x`,
        refresh_token: 'r', token_type: 'bearer', expires_in: 36_000, expires_at: expires,
        user: { id: 'u1', email, aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01' },
      }));
    }, EMAIL);
    await tab.reload();
  };
  /** Records whether the sign-in screen appears at any moment, even briefly. */
  const watchForLogin = () => context.addInitScript(() => {
    new MutationObserver(() => {
      if (document.body?.innerText.includes('Sign in with Google')) window.sawLogin = true;
    }).observe(document, { childList: true, subtree: true });
  });
  await until(async () => (await fetch(DASHBOARD)).ok, 'dashboard server', 30_000);
  await watchForLogin();
  const page = await openDashboard();
  await signIn(page);
  await page.getByText('Shop backend').first().waitFor();
  if (process.env.E2E_SHOTS) {
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${process.env.E2E_SHOTS}/dashboard.png` });
  }
  await page.getByText('Shop backend').first().click();
  step('capsule appeared in the dashboard');

  const requirements = page.getByLabel('3. Important Requirements (one per line)');
  await requirements.press('Control+End');
  await requirements.pressSequentially('\nuse my own words', { delay: 5 });
  assert.match(await requirements.inputValue(), /\nuse my own words$/);
  step('spaces and new lines can be typed in list fields');
  await page.getByRole('button', { name: 'Regenerate' }).click();
  if (process.env.E2E_SHOTS) {
    await page.screenshot({ path: `${process.env.E2E_SHOTS}/editor.png` });
    await page.getByRole('button', { name: /Quality/ }).click();
    await page.screenshot({ path: `${process.env.E2E_SHOTS}/quality.png` });
    await chat.screenshot({ path: `${process.env.E2E_SHOTS}/widget.png` });
  }
  await page.getByRole('button', { name: 'Save Changes' }).click();
  await until(async () => (await stored())[0].continuationPrompt.includes('use my own words'), 'edit reached the extension');
  step('dashboard edit reached the extension');

  await page.reload();
  await page.getByText('Shop backend').first().click();
  await page.waitForTimeout(500);
  assert.match(await requirements.inputValue(), /use my own words/);
  step('edit survived a reload');

  // --- Transfer ---
  const claude = await context.newPage();
  await claude.goto('https://claude.ai/new');
  await claude.locator('.ProseMirror').fill('My own draft');
  await claude.locator('#contextbridge-inline-root button').click();
  await claude.locator('.cb-item', { hasText: 'Shop backend' }).click();
  await until(async () => (await claude.locator('.ProseMirror').innerText()).includes('use my own words'), 'prompt inserted');
  const text = await claude.locator('.ProseMirror').innerText();
  assert.match(text, /^My own draft/);
  assert.match(text, /I am continuing a conversation I started on ChatGPT/);
  assert.match(text, /The \/admin route returns 403\. Why\?/);
  assert.equal(await claude.evaluate(() => window.submitted), 0);
  assert.equal(await chat.evaluate(() => window.submitted), 0);
  step('edited prompt was inserted into Claude below the existing draft and not sent');

  // --- Delete ---
  await page.getByRole('button', { name: 'Back' }).click();
  await page.getByPlaceholder(/Search everything/).fill('403 admin');
  await page.getByText('1 capsule', { exact: true }).waitFor();
  step('search finds words inside the transcript');
  await page.getByRole('button', { name: 'More options' }).click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
  await until(async () => (await stored()).length === 0, 'delete reached the extension');
  await page.reload();
  await page.getByText('Nothing saved yet').waitFor();
  await page.waitForTimeout(700);
  await page.getByText('Nothing saved yet').waitFor();
  step('deleted capsule stays deleted');
  // --- Clear All in the widget ---
  await chat.bringToFront();
  await chat.getByRole('button', { name: 'Save Current Conversation' }).click();
  await until(async () => (await stored()).length === 1, 'saved again', 90_000);
  await page.getByText('Shop backend').first().waitFor();
  await chat.locator('#contextbridge-scan-root').waitFor({ state: 'detached' });
  await chat.getByRole('button', { name: 'Clear All' }).click();
  if (process.env.E2E_SHOTS) await chat.screenshot({ path: `${process.env.E2E_SHOTS}/clear.png` });
  await chat.getByRole('button', { name: 'Delete all' }).click();
  await until(async () => (await stored()).length === 0, 'clear all');
  await page.getByText('Nothing saved yet').waitFor();
  await page.reload();
  await page.waitForTimeout(900);
  await page.getByText('Nothing saved yet').waitFor();
  step('Clear All empties the extension and the open dashboard, and nothing comes back');

  // --- Staying signed in ---
  const second = await openDashboard();
  await second.getByText('Nothing saved yet').waitFor();
  await second.waitForTimeout(900);
  assert.equal(await second.evaluate(() => window.sawLogin), undefined);
  step('a new dashboard tab is already signed in, without a flash of the sign-in screen');
  await second.getByRole('button', { name: 'Sign out' }).click();
  await googleButton(second).waitFor();
  await googleButton(page).waitFor();
  await second.reload();
  await googleButton(second).waitFor();
  await second.reload();
  await second.close();
  step('signing out shows the sign-in screen in every tab');

  // --- Without an account ---
  await worker.evaluate((email) => chrome.storage.local.set({ contextbridge_profile: email }), EMAIL);
  await chat.bringToFront();
  await chat.getByRole('button', { name: 'Save Current Conversation' }).click();
  await until(async () => (await stored()).length === 1, 'saved for local mode', 90_000);
  const viaProfile = await openDashboard();
  await viaProfile.getByText('Shop backend').first().waitFor();
  assert.equal(await viaProfile.evaluate(() => window.sawLogin), undefined);
  if (process.env.E2E_SHOTS) await viaProfile.screenshot({ path: `${process.env.E2E_SHOTS}/profile.png` });
  for (let i = 0; i < 3; i++) {
    await viaProfile.reload();
    await viaProfile.getByText('Shop backend').first().waitFor();
    assert.equal(await viaProfile.evaluate(() => window.sawLogin), undefined);
  }
  await viaProfile.getByRole('button', { name: 'Connect Google' }).click();
  await googleButton(viaProfile).waitFor();
  await viaProfile.getByRole('button', { name: `Continue as ${EMAIL}` }).click();
  await viaProfile.getByText('Shop backend').first().waitFor();
  await viaProfile.close();
  step('with a profile in the extension the dashboard opens directly');
  const local = await openDashboard('?error_description=Unable+to+exchange+external+code:+4/0A');
  await local.getByText('not set up correctly in Supabase').waitFor();
  if (process.env.E2E_SHOTS) await local.screenshot({ path: `${process.env.E2E_SHOTS}/login.png` });
  await local.getByRole('button', { name: `Continue as ${EMAIL}` }).click();
  await local.getByText('Shop backend').first().waitFor();
  await local.reload();
  await local.getByText('Shop backend').first().click();
  await local.getByLabel('1. Original Objective').fill('Edited without an account');
  await local.getByRole('button', { name: 'Save Changes' }).click();
  await until(
    async () => (await stored())[0].summary.originalObjective === 'Edited without an account',
    'local edit reached the extension',
  );
  assert.equal((await stored())[0].ownerEmail, EMAIL);
  await local.getByRole('button', { name: 'Back' }).click();
  await local.getByRole('button', { name: 'Clear All' }).click();
  await local.getByRole('button', { name: 'Delete it everywhere' }).click();
  await until(async () => (await stored()).length === 0, 'local clear reached the extension');
  await local.close();
  step('the dashboard works without Google: view, edit, reload and clear');

  // --- Closing the browser ---
  await page.bringToFront();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await signIn(page);
  await page.getByText('Nothing saved yet').waitFor();
  await chat.bringToFront();
  await chat.getByRole('button', { name: 'Save Current Conversation' }).click();
  await until(async () => (await stored()).length === 1, 'saved before closing', 90_000);
  await page.getByText('Shop backend').first().waitFor();
  const restart = async () => {
    await context.close();
    context = await launch();
    worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
    // Chrome does not send this event to extensions loaded from the command line.
    await worker.evaluate(() => chrome.runtime.onStartup.dispatch());
    await new Promise((r) => setTimeout(r, 500));
    await context.route('https://e2e.supabase.co/**', (route) => route.fulfill({ status: 200, json: {} }));
    await context.route('https://chatgpt.com/**', html(fixture('chatgpt.html')));
    await watchForLogin();
  };
  const openWidget = async () => {
    const tab = await context.newPage();
    await tab.goto('https://chatgpt.com/c/1');
    await tab.locator('#contextbridge-inline-root button').click();
    await tab.locator('.cb-bar').waitFor();
    return tab;
  };
  await restart();
  const again = await openDashboard();
  await again.getByText('Shop backend').first().waitFor();
  assert.equal(await again.evaluate(() => window.sawLogin), undefined);
  assert.equal((await stored())[0].ownerEmail, EMAIL);
  step('after closing the browser the user is still signed in and the capsules are there');

  // --- Previous sessions in the widget ---
  const later = await openWidget();
  await later.getByRole('button', { name: 'Show 1 previous' }).waitFor();
  assert.equal(await later.locator('.cb-item').count(), 0);
  await later.getByRole('button', { name: 'Save Current Conversation' }).click();
  await until(async () => (await stored()).length === 2, 'saved in the new session', 90_000);
  await later.locator('.cb-status').waitFor();
  assert.equal(await later.locator('.cb-item').count(), 1);
  if (process.env.E2E_SHOTS) await later.screenshot({ path: `${process.env.E2E_SHOTS}/previous.png` });
  await later.getByRole('button', { name: 'Show 1 previous' }).click();
  await until(async () => (await later.locator('.cb-item').count()) === 2, 'previous shown');
  if (process.env.E2E_SHOTS) await later.screenshot({ path: `${process.env.E2E_SHOTS}/previous-open.png` });
  step('the widget shows this session and hides earlier capsules until asked');

  // --- Extension reloaded while the dashboard is open ---
  await again.bringToFront();
  const warnings = [];
  again.on('console', (m) => m.text().includes('sync failed') && warnings.push(m.text()));
  await worker.evaluate(() => chrome.runtime.reload()).catch(() => {});
  await again.waitForTimeout(1500);
  await again.getByRole('button', { name: 'Add favorite' }).first().click();
  await again.getByText('extension was updated. Refresh this page').waitFor();
  assert.deepEqual(warnings, []);
  step('reloading the extension asks for a refresh instead of logging an error');

  // --- Without a profile ---
  await restart();
  const guest = await openDashboard();
  await guest.getByRole('button', { name: 'Sign out' }).click();
  await googleButton(guest).waitFor();
  const anonymous = await openWidget();
  await anonymous.getByRole('button', { name: 'Save Current Conversation' }).click();
  await until(async () => (await stored()).some((c) => !c.ownerEmail), 'saved without a profile', 90_000);
  await guest.getByRole('button', { name: 'Continue without signing in' }).click();
  await guest.getByText('Shop backend').first().waitFor();
  await guest.getByText('1 capsule', { exact: true }).waitFor();
  await restart();
  await until(async () => (await stored()).every((c) => c.ownerEmail === EMAIL), 'unowned erased');
  assert.equal((await stored()).length, 2);
  const closed = await openDashboard();
  await googleButton(closed).waitFor();
  await closed.getByRole('button', { name: 'Continue without signing in' }).click();
  await closed.getByText('Nothing saved yet').waitFor();
  step('without a profile capsules last one session, and an account keeps its own');
  console.log('\nAll end-to-end checks passed.');
} finally {
  await context.close();
  dashboard.kill();
}
