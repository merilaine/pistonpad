/* Starts the built application on Windows and looks whether its windows for a second monitor work.
   GitHub does it after every build of the branch "app": node tests/app/windows.ts pistonpad.exe circuit.pstn pictures */
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { chromium, type Locator, type Page } from '@playwright/test';

const PORT = 9333;
const [program = '', circuit = '', pictures = ''] = process.argv.slice(2).map((a) => resolve(a));
mkdirSync(pictures, { recursive: true });

const wait = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
const until = async <T>(what: string, look: () => Promise<T | undefined | false>, seconds = 30): Promise<T> => {
  for (let i = 0; i < seconds * 2; i++) {
    const found = await look().catch(() => undefined);
    if (found) return found;
    await wait(500);
  }
  throw new Error(`waited in vain: ${what}`);
};

const isWindows = process.platform === 'win32';
const windowsSays = (command: string): string => {
  try {
    return execFileSync('powershell', ['-NoProfile', '-Command', command], { encoding: 'utf8' });
  } catch (error) {
    return String(error);
  }
};

/** WebView2 takes the port from either place */
const DEBUG = `--remote-debugging-port=${PORT}`;
if (isWindows)
  execFileSync('reg', [
    'add',
    'HKCU\\Software\\Policies\\Microsoft\\Edge\\WebView2\\AdditionalBrowserArguments',
    ...['/v', basename(program), '/t', 'REG_SZ', '/d', DEBUG, '/f'],
  ]);
const app = spawn(program, [circuit], {
  env: {
    ...process.env,
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: DEBUG,
    WEBVIEW2_USER_DATA_FOLDER: mkdtempSync(join(tmpdir(), 'pistonpad-')),
  },
});
app.stderr.on('data', (text) => console.log(`application: ${text}`));
app.on('error', (error) => console.log(`application: ${error}`));
app.on('exit', (code) => console.log(`application ended with ${code}`));

/** What was there when it went wrong: the processes and a picture of the whole screen */
const report = (): void => {
  console.log(`application is running: ${app.exitCode === null}`);
  if (!isWindows) return;
  console.log(
    windowsSays(
      "Get-CimInstance Win32_Process | Where-Object { $_.Name -match 'pistonpad|msedgewebview2' } | ForEach-Object { $_.CommandLine }",
    ),
  );
  windowsSays(
    `Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $b=[Windows.Forms.SystemInformation]::VirtualScreen; $p=New-Object Drawing.Bitmap $b.Width,$b.Height; [Drawing.Graphics]::FromImage($p).CopyFromScreen($b.Location,[Drawing.Point]::Empty,$b.Size); $p.Save('${join(pictures, 'screen.png')}')`,
  );
};

const check = async (): Promise<void> => {
  const browser = await until('the application', () => chromium.connectOverCDP(`http://127.0.0.1:${PORT}`), 90);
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
  report();
}
app.kill();
process.exit();
