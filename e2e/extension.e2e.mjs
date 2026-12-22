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
const EMAIL = 'tester@gmail.com';

const dashboard = spawn(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js'), '--port', '5173', '--strictPort'], {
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
      Object.entries(await chrome.storage.session.get(null))
        .filter(([key]) => key.startsWith('contextbridge_capsule:'))
        .map(([, value]) => value),
    );
  const html = (body) => (route) => route.fulfill({ contentType: 'text/html', body });
  await context.route('https://chatgpt.com/**', html(fixture('chatgpt.html')));
  await context.route('https://claude.ai/**', html(fixture('claude.html')));

  // --- Capture ---
  const chat = await context.newPage();
  await chat.goto('https://chatgpt.com/c/1');
  await chat.locator('#contextbridge-top-root button').click();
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
  const openDashboard = async () => {
    await context.route('https://e2e.supabase.co/**', (route) => route.fulfill({ status: 200, json: {} }));
    const page = await context.newPage();
    await page.addInitScript((email) => {
      const expires = Math.floor(Date.now() / 1000) + 36_000;
      const part = (o) => btoa(JSON.stringify(o)).replace(/=+$/, '');
      sessionStorage.setItem('sb-e2e-auth-token', JSON.stringify({
        access_token: `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: 'u1', exp: expires, email })}.x`,
        refresh_token: 'r', token_type: 'bearer', expires_in: 36_000, expires_at: expires,
        user: { id: 'u1', email, aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01' },
      }));
    }, EMAIL);
    await page.goto('http://localhost:5173');
    return page;
  };
  await until(async () => (await fetch('http://localhost:5173')).ok, 'dashboard server', 30_000);
  const page = await openDashboard();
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
  await claude.locator('#contextbridge-top-root button').click();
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
  await page.getByText('Nothing saved in this session').waitFor();
  await page.waitForTimeout(700);
  await page.getByText('Nothing saved in this session').waitFor();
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
  await page.getByText('Nothing saved in this session').waitFor();
  await page.reload();
  await page.waitForTimeout(900);
  await page.getByText('Nothing saved in this session').waitFor();
  step('Clear All empties the extension and the open dashboard, and nothing comes back');

  // --- Closing the browser ---
  await chat.getByRole('button', { name: 'Save Current Conversation' }).click();
  await until(async () => (await stored()).length === 1, 'saved before closing', 90_000);
  await page.getByText('Shop backend').first().waitFor();
  assert.ok(!JSON.stringify(await worker.evaluate(() => chrome.storage.local.get(null))).includes('Shop'));
  await context.close();
  context = await launch();
  worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  assert.equal((await stored()).length, 0);
  const again = await openDashboard();
  await again.getByText('Nothing saved in this session').waitFor();
  await again.waitForTimeout(900);
  await again.getByText('Nothing saved in this session').waitFor();
  const left = await again.evaluate(
    () =>
      new Promise((resolve) => {
        const open = indexedDB.open('contextbridge_db');
        open.onsuccess = () => {
          const all = open.result.transaction('capsules').objectStore('capsules').getAll();
          all.onsuccess = () => resolve(all.result.length);
        };
      }),
  );
  assert.equal(left, 0);
  step('closing the browser erases every capsule from the extension and the dashboard');
  console.log('\nAll end-to-end checks passed.');
} finally {
  await context.close();
  dashboard.kill();
}
