/* Starts the built application on Windows and looks whether its windows for a second monitor work.
   GitHub does it after every build of the branch "app": node tests/app/windows.ts pistonpad.exe circuit.pstn pictures */
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium, type Locator, type Page } from '@playwright/test';

const PORT = 9333;
const [program = '', circuit = '', pictures = ''] = process.argv.slice(2).map((a) => resolve(a));
mkdirSync(pictures, { recursive: true });

const wait = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
const until = async <T>(what: string, look: () => Promise<T | undefined | false>): Promise<T> => {
  for (let i = 0; i < 60; i++) {
    const found = await look().catch(() => undefined);
    if (found) return found;
    await wait(500);
  }
  throw new Error(`waited in vain: ${what}`);
};

const app = spawn(program, [circuit], {
  env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${PORT}` },
});

const check = async (): Promise<void> => {
  const browser = await until('the application', () => chromium.connectOverCDP(`http://127.0.0.1:${PORT}`));
  const pages = (): Page[] => browser.contexts().flatMap((c) => c.pages());
  const main = await until('the circuit', async () => {
    for (const p of pages()) if (await p.locator('.run').isVisible()) return p;
    return undefined;
  });
  await main.locator('.run').click();

  for (const [name, button, part] of [
    ['program', '.run-program .take-out', '.run-program svg'],
    ['sheet', '.take-out-sheet', '.stage svg'],
    ['values', '.run-panel .take-out', '.run-panel .live'],
  ] as const) {
    const before = new Set(pages());
    const take: Locator = main.locator(button);
    await take.click();
    const own = await until(`a window: ${name}`, async () => pages().find((p) => !before.has(p)));
    await until(`its content: ${name}`, () => own.locator(part).first().isVisible());
    const display = await own.locator('.own-window').evaluate((el) => getComputedStyle(el).display);
    await own.screenshot({ path: `${pictures}/${name}.png` });
    await main.screenshot({ path: `${pictures}/${name}-main.png` });
    if (display !== 'flex') throw new Error(`no styles: ${name}`);
    if (!(await main.locator('.run').isVisible())) throw new Error(`the main window is empty: ${name}`);
    await own.locator('.bring-back').click();
    await until(`closed: ${name}`, async () => own.isClosed());
    await until(`back in the main window: ${name}`, () => take.isVisible());
    console.log(`works: ${name}`);
  }

  // a saved file is announced, a browser would show it itself
  await main.keyboard.press('Control+s');
  await until('the message about a saved file', () => main.locator('.notice button').isVisible());
  await main.screenshot({ path: `${pictures}/saved.png` });
  console.log('works: saving');
};

try {
  await check();
} catch (error) {
  console.log(`::error title=Windows for a second monitor::${String(error).split('\n')[0]}`);
  process.exitCode = 1;
}
app.kill();
process.exit();
