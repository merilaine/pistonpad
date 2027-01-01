import { type Browser, expect, type Page, test } from '@playwright/test';
import { FakeSupabase } from './supabase.ts';

let server: FakeSupabase;
test.beforeEach(async () => {
  server = new FakeSupabase();
  await server.start();
  await server.addUser('author', 'author-password');
  await server.addUser('toomas', 'toomas-password');
});

/** Another computer: nothing is shared with the first one but the server */
const computer = async (browser: Browser): Promise<Page> => {
  const context = await browser.newContext({ locale: 'en-GB', viewport: { width: 1440, height: 900 } });
  await server.serve(context);
  const page = await context.newPage();
  page.on('pageerror', (e) => {
    throw e;
  });
  await page.goto('/');
  return page;
};

const signIn = async (page: Page, login: string, password: string): Promise<void> => {
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByLabel('Login').fill(login);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
};
const corner = (page: Page) => page.getByRole('button', { name: /^Account: / });
const card = (page: Page, name: string) =>
  page.locator('.saved li').filter({ has: page.getByRole('button', { name, exact: true }) });

/** A new circuit with one text, saved where new circuits are saved */
const draw = async (page: Page, name: string): Promise<void> => {
  await page.getByRole('button', { name: 'Pneumatics' }).first().click();
  await page.getByLabel('Circuit', { exact: true }).fill(name);
};
const rename = async (page: Page, name: string): Promise<void> => {
  await page.getByLabel('Circuit', { exact: true }).fill(name);
};
const home = (page: Page) => page.getByRole('button', { name: 'PistonPad' }).click();
const newInAccount = async (page: Page): Promise<void> => {
  await corner(page).click();
  await page.getByRole('group', { name: 'Keep new circuits' }).getByRole('button', { name: 'In the account' }).click();
  await corner(page).click();
};
const row = async (sql: string): Promise<Record<string, unknown> | undefined> =>
  (await server.db.query<Record<string, unknown>>(sql)).rows[0];

test('works without an account, nothing asks the server', async ({ browser }) => {
  const page = await computer(browser);
  const asked: string[] = [];
  page.on('request', (r) => asked.push(r.url()));
  await draw(page, 'Alone');
  await home(page);
  await expect(card(page, 'Alone')).toBeVisible();
  await expect(page.locator('.place')).toHaveCount(0);
  expect(asked.filter((u) => u.includes('supabase'))).toEqual([]);
});

test('a circuit moves to the account and is there on another computer', async ({ browser }) => {
  const first = await computer(browser);
  await draw(first, 'Clamp');
  await home(first);
  await signIn(first, 'toomas', 'wrong-password');
  await expect(first.getByRole('alert')).toHaveText('Wrong login or password');
  await first.getByLabel('Password', { exact: true }).fill('toomas-password');
  await first.getByRole('button', { name: 'Sign in' }).click();
  await expect(corner(first)).toHaveAccessibleName('Account: toomas');
  await expect(card(first, 'Clamp')).toContainText('On the computer');
  await card(first, 'Clamp').getByRole('button', { name: 'Move to the account' }).click();
  await first.getByLabel('Leave a copy on this computer').uncheck();
  await first.getByRole('button', { name: 'Move', exact: true }).click();
  await expect(card(first, 'Clamp')).toContainText('In the account');
  await expect.poll(async () => (await row('select name from public.circuits'))?.name).toBe('Clamp');

  const second = await computer(browser);
  await signIn(second, 'toomas', 'toomas-password');
  await card(second, 'Clamp').getByRole('button', { name: 'Clamp', exact: true }).click();
  await rename(second, 'Clamp 2');
  await expect(second.locator('.sync')).toHaveText('Saved');
  await expect.poll(async () => (await row('select name, revision from public.circuits'))?.name).toBe('Clamp 2');

  await first.reload();
  await expect(card(first, 'Clamp 2')).toBeVisible();
  await expect(first.locator('.saved li')).toHaveCount(1);

  // another account sees nothing of it
  const stranger = await computer(browser);
  await signIn(stranger, 'author', 'author-password');
  await expect(corner(stranger)).toBeVisible();
  await expect(stranger.locator('.saved li')).toHaveCount(0);
});

test('without the network the work goes on and is sent later', async ({ browser }) => {
  const page = await computer(browser);
  await signIn(page, 'toomas', 'toomas-password');
  await newInAccount(page);
  server.down = true;
  await draw(page, 'On the way');
  await expect(page.locator('.sync')).toHaveText('No connection', { timeout: 15_000 });
  await page.reload();
  await expect(corner(page)).toBeVisible();
  await expect(card(page, 'On the way')).toContainText('In the account');
  expect(await row('select 1 as n from public.circuits')).toBeUndefined();
  server.down = false;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect.poll(async () => (await row('select name from public.circuits'))?.name).toBe('On the way');
});

test('two computers change one circuit: both versions wait for an answer', async ({ browser }) => {
  const a = await computer(browser);
  await signIn(a, 'toomas', 'toomas-password');
  await newInAccount(a);
  await draw(a, 'Press');
  await expect.poll(async () => (await row('select name from public.circuits'))?.name).toBe('Press');
  const b = await computer(browser);
  await signIn(b, 'toomas', 'toomas-password');
  await card(b, 'Press').getByRole('button', { name: 'Press', exact: true }).click();
  await rename(b, 'Press B');
  await expect.poll(async () => (await row('select name from public.circuits'))?.name).toBe('Press B');
  await rename(a, 'Press A');
  await a.getByRole('button', { name: 'Two versions' }).click();
  await a.getByRole('button', { name: 'Keep both' }).click();
  await home(a);
  await expect(card(a, 'Press B')).toBeVisible();
  await expect(card(a, 'Press A (from this computer)')).toBeVisible();
  await expect.poll(async () => Number((await row('select count(*) as n from public.circuits'))?.n)).toBe(2);
});

test('signing out cleans the computer, or leaves copies', async ({ browser }) => {
  const page = await computer(browser);
  await signIn(page, 'toomas', 'toomas-password');
  await newInAccount(page);
  await draw(page, 'Secret');
  await home(page);
  await corner(page).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
  await expect(page.locator('.saved li')).toHaveCount(0);
  await signIn(page, 'toomas', 'toomas-password');
  await expect(card(page, 'Secret')).toBeVisible();
  await corner(page).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.getByLabel(/Take the circuits/).uncheck();
  await page.getByRole('dialog').getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
  await expect(card(page, 'Secret')).toBeVisible();
});

test('a picture and a new password', async ({ browser }) => {
  const page = await computer(browser);
  await signIn(page, 'toomas', 'toomas-password');
  await corner(page).click();
  await page.getByRole('button', { name: 'Picture and password' }).click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Choose a picture' }).click();
  await (await chooser).setFiles('docs/images/windows.png');
  // the picture is moved and made larger before it is saved
  const field = page.locator('.picture-cut canvas');
  const look = () => field.evaluate((c) => (c as HTMLCanvasElement).toDataURL());
  const before = await look();
  await page.getByLabel('Size of the picture').fill('60');
  const larger = await look();
  expect(larger).not.toBe(before);
  const box = await field.boundingBox();
  if (!box) throw new Error('no field');
  await page.mouse.move(box.x + 280, box.y + 120);
  await page.mouse.down();
  await page.mouse.move(box.x + 180, box.y + 90, { steps: 4 });
  await page.mouse.up();
  expect(await look()).not.toBe(larger);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/cut.png` });
  await page.getByLabel('New password', { exact: true }).fill('something-else');
  await page.getByLabel('New password again').fill('something-elsE');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('The passwords are different');
  await page.getByLabel('New password again').fill('something-else');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('header img.face')).toBeVisible();
  const other = await computer(browser);
  await signIn(other, 'toomas', 'something-else');
  await expect(other.locator('header img.face')).toBeVisible();
});

test('the author makes, closes and deletes accounts, nobody else can', async ({ browser }) => {
  const page = await computer(browser);
  await signIn(page, 'author', 'author-password');
  await corner(page).click();
  await page.getByRole('button', { name: 'Accounts', exact: true }).click();
  await expect(page.getByRole('row')).toHaveCount(3);
  await page.getByRole('button', { name: 'Create an account' }).click();
  await page.getByRole('dialog').getByLabel('Login').fill('Mari');
  await page.getByLabel('Password', { exact: true }).fill('password-of-mari');
  // a function with another name does not answer at all, and that is not the network
  await page.route('**/functions/**', (route) => route.abort());
  await page.getByRole('button', { name: 'Create and copy' }).click();
  await expect(page.getByRole('alert')).toContainText('The function “accounts” in Supabase does not answer');
  await page.unroute('**/functions/**');
  await page.getByRole('button', { name: 'Create and copy' }).click();
  await expect(page.getByRole('row')).toHaveCount(4);
  const mari = await computer(browser);
  await signIn(mari, 'mari', 'password-of-mari');
  await corner(mari).click();
  await expect(mari.getByRole('button', { name: 'Accounts', exact: true })).toHaveCount(0);

  await page.getByRole('button', { name: 'Actions: mari' }).click();
  await page.getByRole('button', { name: 'Close the account' }).click();
  await expect(page.getByRole('row', { name: /mari/ })).toContainText('Closed');
  await mari.reload();
  await expect(mari.getByRole('button', { name: 'Sign in' })).toBeVisible();
  await signIn(mari, 'mari', 'password-of-mari');
  await expect(mari.getByRole('alert')).toHaveText('Wrong login or password');

  await page.getByRole('button', { name: 'Actions: mari' }).click();
  await page.getByRole('button', { name: 'Delete the account…' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByRole('row')).toHaveCount(3);
});
