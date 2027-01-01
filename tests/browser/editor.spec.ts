import { readFile } from 'node:fs/promises';
import { PDFDocument } from '@cantoo/pdf-lib';
import { expect, type Locator, type Page, test } from '@playwright/test';
import { javaFile } from '../unit/javaFile.ts';
import { holding, ladder, signals } from '../unit/logoFile.ts';

type XY = readonly [number, number];

/** Turns millimetres of the sheet into pixels of the window */
const toScreen = async (page: Page, [x, y]: XY): Promise<XY> =>
  page.evaluate(
    ([mx, my]) => {
      const g = document.querySelector<SVGGElement>('.sheet > g');
      const m = g?.transform.baseVal.consolidate()?.matrix;
      const r = document.querySelector('.sheet')?.getBoundingClientRect();
      if (!m || !r) throw new Error('no sheet');
      return [r.x + m.e + mx * m.a, r.y + m.f + my * m.a] as const;
    },
    [x, y] as const,
  );

const drag = async (page: Page, from: XY, to: XY): Promise<void> => {
  await page.mouse.move(...(await toScreen(page, from)));
  await page.mouse.down();
  await page.mouse.move(...(await toScreen(page, to)), { steps: 8 });
  await page.mouse.up();
};

const place = async (page: Page, part: string, at: XY): Promise<void> => {
  const cell = page.locator(`[data-part="${part}"]`);
  await cell.scrollIntoViewIfNeeded();
  const box = await cell.boundingBox();
  if (!box) throw new Error(part);
  await page.mouse.move(box.x + box.width / 2, box.y + 20);
  await page.mouse.down();
  await page.mouse.move(...(await toScreen(page, at)), { steps: 6 });
  await page.mouse.up();
};

const saved = async (page: Page, act: () => Promise<void>): Promise<{ name: string; path: string }> => {
  const [file] = await Promise.all([page.waitForEvent('download'), act()]);
  return { name: file.suggestedFilename(), path: await file.path() };
};

const saveCircuit = async (page: Page) => {
  const { path } = await saved(page, () => page.keyboard.press('Control+s'));
  return JSON.parse(await readFile(path, 'utf8'));
};

const start = async (page: Page): Promise<void> => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Pneumatics' }).click();
  await expect(page.locator('.sheet')).toBeVisible();
};

const smallCircuit = async (page: Page): Promise<void> => {
  await start(page);
  await place(page, 'air.double-acting-cylinder', [70, 40]);
  await place(page, 'air.5-2-way-solenoid-valve-spring-return', [65, 85]);
  await drag(page, [67.5, 77.5], [62.5, 45]);
  await drag(page, [72.5, 77.5], [80, 45]);
};

// a browser that is told to listen for the file window only at the moment of the key press can be late
test.beforeEach(({ page }) => {
  page.on('filechooser', () => {});
});

test('draws a circuit with the mouse, undoes and redoes it', async ({ page }) => {
  await smallCircuit(page);
  const before = await saveCircuit(page);
  expect(before.parts.map((p: { name: string }) => p.name)).toEqual(['1A1', '1V1']);
  expect(before.lines).toHaveLength(2);
  for (let i = 0; i < 4; i++) await page.keyboard.press('Control+z');
  expect((await saveCircuit(page)).parts).toHaveLength(0);
  for (let i = 0; i < 4; i++) await page.keyboard.press('Control+y');
  expect(await saveCircuit(page)).toEqual(before);
});

test('refuses to join air with a wire', async ({ page }) => {
  await smallCircuit(page);
  await page.getByRole('button', { name: 'Electrics' }).click();
  await place(page, 'el.pushbutton-make', [150, 50]);
  await drag(page, [70, 92.5], [150, 42.5]);
  await expect(page.getByRole('status')).toContainText('cannot be joined');
  expect((await saveCircuit(page)).lines).toHaveLength(2);
});

test('adds a control to a valve with the "+" on its edge', async ({ page }) => {
  await start(page);
  await place(page, 'air.3-n-way-valve-configurable', [100, 100]);
  await page.mouse.move(...(await toScreen(page, [90.5, 100.5])));
  await page.getByRole('button', { name: 'Add control' }).dispatchEvent('pointerdown');
  await page.getByRole('menuitem', { name: 'Push button', exact: true }).click();
  expect((await saveCircuit(page)).parts[0].valve.left).toEqual(['push']);
});

test('opens its own PDF again without any difference', async ({ page }) => {
  await smallCircuit(page);
  const before = await saveCircuit(page);
  await page.keyboard.press('Control+p');
  const pdf = await saved(page, () => page.getByRole('dialog').getByRole('button', { name: 'Save as PDF' }).click());
  expect(pdf.name).toBe('New circuit.pdf');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.keyboard.press('Control+o')]);
  await chooser.setFiles({ name: 'again.pdf', mimeType: 'application/pdf', buffer: await readFile(pdf.path) });
  await expect(page.locator('.port')).not.toHaveCount(0);
  expect(await saveCircuit(page)).toEqual(before);
});

test('keeps the circuit in the browser', async ({ page }) => {
  await smallCircuit(page);
  await page.getByRole('button', { name: 'PistonPad' }).click();
  await expect(page.locator('.saved li')).toHaveCount(1);
  await page.reload();
  await page.locator('.saved .picture').click();
  await page.getByRole('button', { name: /^Selected/ }).click();
  await expect(page.getByRole('option')).toHaveText([/^1A1/, /^1V1/]);
});

test('speaks three languages', async ({ page }) => {
  await page.goto('/');
  for (const [name, text] of [
    ['Русский', 'Новая схема'],
    ['Eesti', 'Uus skeem'],
    ['English', 'New circuit'],
  ] as const) {
    await page.locator('.lang button').first().click();
    await page.getByRole('option', { name }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(text);
  }
});

test('opens an empty sheet at once, its settings can be changed later and are remembered', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: 'Circuit settings' }).click();
  await page.getByLabel('Name of the circuit').fill('Clamp');
  await page.getByLabel('Designed by').fill('Student');
  await page.getByLabel('Air pressure, bar').fill('5');
  await page.getByRole('button', { name: 'Portrait' }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  await place(page, 'air.compressed-air-supply', [100, 100]);
  const circuit = await saveCircuit(page);
  expect([circuit.name, circuit.sheet.widthMm, circuit.settings.pressureBar]).toEqual(['Clamp', 210, 5]);
  expect(circuit.parts[0].fields.pressureBar).toBe(5);
  expect(circuit.stamp.rows[1].cells[0].value).toBe('Student');
  await page.keyboard.press('Alt+n');
  await page.getByRole('button', { name: 'Hydraulics' }).click();
  await page.getByRole('button', { name: 'Circuit settings' }).click();
  await expect(page.getByLabel('Designed by')).toHaveValue('Student');
});

test('every setting of a valve with six ports can be changed', async ({ page }) => {
  await start(page);
  await place(page, 'air.6-n-way-valve-configurable', [100, 100]);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.waitForTimeout(800);
  await page.mouse.dblclick(...(await toScreen(page, [95, 100])));
  await page.getByRole('group', { name: 'Positions' }).getByRole('button', { name: '4' }).click();
  await page.getByRole('group', { name: 'Ports' }).getByRole('button', { name: '3' }).click();
  await page.getByRole('group', { name: 'Position 2' }).getByRole('button', { name: '2x 1=3' }).click();
  await page.getByRole('group', { name: 'Position 3' }).getByRole('button', { name: 'Remove this position' }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  const { valve } = (await saveCircuit(page)).parts[0];
  expect([valve.ports, valve.cells]).toEqual(['3', ['1>2 3x', '2x 1=3', '2>3 1x']]);
});

test('the library is made wider with the mouse, but not over the whole window', async ({ page }) => {
  await start(page);
  const width = async (): Promise<number> => (await page.locator('.library').boundingBox())?.width ?? 0;
  const pull = async (to: number): Promise<void> => {
    const edge = await page.locator('.edge.x').boundingBox();
    if (!edge) throw new Error('no edge');
    await page.mouse.move(edge.x + 6, 500);
    await page.mouse.down();
    await page.mouse.move(to, 500, { steps: 4 });
    await page.mouse.up();
  };
  const before = await width();
  const window = page.viewportSize()?.width ?? 0;
  await pull(window - before - 150);
  expect(Math.round(await width())).toBe(Math.round(before + 150));
  await pull(10);
  expect(await width()).toBeLessThanOrEqual(window / 2);
  await page.reload();
  await page.getByRole('button', { name: 'Pneumatics' }).click();
  expect(await width()).toBeGreaterThan(before + 150);
  await page.locator('.edge.x').dblclick();
  expect(await width()).toBe(before);
});

test('a part with a star stands above the sheet and is put down from there', async ({ page }) => {
  await start(page);
  const cell = page.locator('.part-cell', { has: page.locator('[data-part="air.double-acting-cylinder"]') });
  await cell.hover();
  await cell.locator('.star').click();
  await expect(page.locator('.groups section').first()).toContainText('Favourites');
  await page.locator('.favourites button').first().click();
  await page.mouse.click(...(await toScreen(page, [100, 80])));
  expect((await saveCircuit(page)).parts[0].type).toBe('air.double-acting-cylinder');
});

test('limit switches are set in the window of the cylinder', async ({ page }) => {
  await start(page);
  await place(page, 'air.double-acting-cylinder', [100, 60]);
  await page.waitForTimeout(800);
  await page.mouse.dblclick(...(await toScreen(page, [100, 60])));
  await page.getByRole('button', { name: '+ Limit switch' }).click();
  await page.getByRole('dialog').getByLabel('1B1 works at').fill('40');
  await page
    .getByRole('dialog')
    .getByRole('button', { name: /^Contact/ })
    .click();
  await page.getByRole('option', { name: 'Break' }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  const [, sensor] = (await saveCircuit(page)).parts;
  expect([sensor.type, sensor.name, sensor.fields.positionPct]).toEqual([
    'el.limit-switch-with-roller-break',
    '1B1',
    40,
  ]);
  await expect(page.locator('.mark-handle')).toContainText('40 %');
});

test('changes a part from the menu of the right button', async ({ page }) => {
  await smallCircuit(page);
  const at = await toScreen(page, [75, 40]);
  await page.mouse.click(...at, { button: 'right' });
  await page.getByRole('menuitem', { name: 'Rename' }).click();
  await page.keyboard.type('Clamp');
  await page.keyboard.press('Enter');
  expect((await saveCircuit(page)).parts[0].name).toBe('Clamp');
  await page.keyboard.press('Control+a');
  await page.mouse.click(...at, { button: 'right' });
  await page.getByRole('menuitem', { name: 'Copy' }).click();
  await page.mouse.click(...(await toScreen(page, [180, 70])), { button: 'right' });
  await page.getByRole('menuitem', { name: 'Paste' }).click();
  await page.mouse.click(...(await toScreen(page, [180, 70])));
  const circuit = await saveCircuit(page);
  expect(circuit.parts).toHaveLength(4);
  expect(circuit.lines).toHaveLength(4);
});

test('the name of a part cannot be dragged away', async ({ page }) => {
  await smallCircuit(page);
  const before = await saveCircuit(page);
  await drag(page, [62, 35], [100, 20]);
  expect(await saveCircuit(page)).toEqual(before);
});

test('runs a circuit: the button moves the cylinder', async ({ page }) => {
  await page.goto('/');
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'Open from computer' }).click(),
  ]);
  await chooser.setFiles('examples/self-holding-relay.pstn');
  await page.getByRole('button', { name: 'Simulation' }).click();
  await expect(page.locator('.problems')).toHaveCount(0);
  await page.locator('[data-press="S2"]').press('Enter', { delay: 150 });
  // the relay holds itself, the rod reaches the limit switch and air stops flowing
  await expect(page.locator('.value')).toHaveText('6.0 bar');
  await page.getByRole('button', { name: 'Pause' }).click();
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.locator('.library-top')).toBeVisible();
});

test('pastes at the mouse, on another sheet too', async ({ page }) => {
  await smallCircuit(page);
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+c');
  await page.getByRole('button', { name: '+ Sheet' }).click();
  await expect(page.getByRole('tab', { name: 'Sheet 2' })).toHaveAttribute('aria-selected', 'true');
  await page.mouse.move(700, 450);
  await page.keyboard.press('Control+v');
  await expect(page.locator('.ghost')).toBeVisible();
  await page.mouse.click(700, 450);
  await expect(page.locator('.sheet text', { hasText: '2A1' })).toBeVisible();
  const circuit = await saveCircuit(page);
  expect(circuit.moreSheets).toHaveLength(1);
  expect(circuit.parts.filter((p: { x: number }) => p.x > 5000)).toHaveLength(2);
  expect(circuit.lines).toHaveLength(4);
  await page.getByRole('tab', { name: 'Sheet 1' }).click();
  await expect(page.locator('.sheet text', { hasText: '1A1' })).toBeVisible();
  await expect(page.locator('.sheet text', { hasText: '2A1' })).toHaveCount(0);
});

test('a hydraulic lift goes up with its load and stays there', async ({ page }) => {
  await page.goto('/');
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('button', { name: 'Open from computer' }).first().click(),
  ]);
  await chooser.setFiles('examples/hydraulic-lift.pstn');
  await page.getByRole('button', { name: 'Simulation' }).click();
  await expect(page.locator('.problems')).toHaveCount(0);
  const valve = page.locator('[data-press="1V2"]');
  const box = await valve.boundingBox();
  if (!box) throw new Error('no valve');
  await page.mouse.move(box.x + 12, box.y + box.height / 2);
  await page.mouse.down();
  // 200 kg on a 40 mm piston are 15.6 bar
  await expect(page.locator('.value')).toHaveText(/^1[5-9]\.\d bar$/, { timeout: 4000 });
  await page.mouse.up();
});

const chooseFile = async (page: Page, open: () => Promise<void>, file: string): Promise<void> => {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), open()]);
  await chooser.setFiles(file);
};

test('puts a file into the open circuit, new names keep its parts together', async ({ page }) => {
  await smallCircuit(page);
  await page.getByRole('button', { name: 'File' }).click();
  await chooseFile(
    page,
    () => page.getByRole('menuitem', { name: 'Insert' }).click(),
    'examples/self-holding-relay.pstn',
  );
  await expect(page.getByRole('status')).toBeVisible();
  const { parts } = await saveCircuit(page);
  const names = parts.map((p: { name: string }) => p.name);
  expect(names).toContain('1A1');
  expect(names).toContain('2A1');
  expect(names).toContain('2B1');
});

test('groups parts, lines them up and keeps them as an own part', async ({ page }) => {
  await smallCircuit(page);
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+g');
  const { parts } = await saveCircuit(page);
  expect(parts[0].group).toBeTruthy();
  expect(parts[1].group).toBe(parts[0].group);
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByRole('menuitem', { name: 'my parts' }).click();
  await page.keyboard.type('Lifter');
  await page.keyboard.press('Enter');
  await page.locator('.own-cell button').first().click();
  await page.mouse.click(...(await toScreen(page, [180, 70])));
  expect((await saveCircuit(page)).parts).toHaveLength(4);
});

test('the mark of a wire takes the colour and the cross-section from the wire', async ({ page }) => {
  await page.goto('/');
  await chooseFile(
    page,
    () => page.getByRole('button', { name: 'Open from computer' }).click(),
    'examples/motor-starter.pstn',
  );
  await expect(page.locator('.sheet')).toContainText('DBU');
  await expect(page.locator('.sheet')).toContainText('0.75');
});

test('a task is checked: an empty sheet fails, the right circuit passes', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Study' }).click();
  await expect(page.locator('.topic h2')).toHaveText([/^PLC/, /^Pneumatics/, /^Hydraulics/, /^Electrics/]);
  await page.getByRole('button', { name: 'Button and cylinder' }).click();
  await page.getByRole('button', { name: 'Check', exact: true }).click();
  await expect(page.locator('.goals .no')).toHaveCount(3);
  await place(page, 'air.compressed-air-supply', [60, 120]);
  await place(page, 'air.3-2-way-valve-pushbutton-normally-closed', [60, 85]);
  await place(page, 'air.single-acting-cylinder-spring-return', [70, 40]);
  const { parts } = await saveCircuit(page);
  expect(parts).toHaveLength(3);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  // joins by the ports that are drawn on the sheet
  const port = (i: number, dx: number, dy: number): XY => [parts[i].x + dx, parts[i].y + dy];
  await drag(page, port(0, 0, -5), port(1, 2.5, 7.5));
  await drag(page, port(1, 2.5, -7.5), port(2, -7.5, 5));
  const { lines } = await saveCircuit(page);
  expect(lines).toHaveLength(2);
  await page.getByRole('button', { name: 'Check', exact: true }).click();
  await expect(page.locator('.goals .yes')).toHaveCount(3);
});

test('a saved circuit is downloaded from its card', async ({ page }) => {
  await start(page);
  await place(page, 'air.compressed-air-supply', [60, 120]);
  await page.getByRole('button', { name: 'PistonPad' }).click();
  const waiting = page.waitForEvent('download');
  await page.locator('.saved li').first().getByRole('button', { name: 'Download the .pstn file' }).click();
  const file = await waiting;
  expect(file.suggestedFilename()).toMatch(/\.pstn$/);
  expect(JSON.parse(await readFile(await file.path(), 'utf8')).parts).toHaveLength(1);
});

test('a relay on another sheet is one click away, the buttons stand under the running sheet', async ({ page }) => {
  await start(page);
  await place(page, 'air.double-acting-cylinder', [100, 60]);
  await page.getByRole('button', { name: '+ Sheet' }).click();
  await page.getByRole('button', { name: 'Electrics' }).click();
  await page.locator('.groups [data-part="el.limit-switch-with-roller-make"]').click();
  await page.mouse.click(700, 400);
  await page.locator('.groups [data-part="el.pushbutton-make"]').click();
  await page.mouse.click(500, 400);
  await page.locator('.jump').click();
  await expect(page.getByRole('tab', { name: 'Sheet 1' })).toHaveAttribute('aria-selected', 'true');
  await page.locator('.jump').click();
  await expect(page.getByRole('tab', { name: 'Sheet 2' })).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('button', { name: 'Simulation' }).click();
  const button = page.locator('.buttons-list button');
  // held: only while the mouse is down
  await button.hover();
  await page.mouse.down();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await page.mouse.up();
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  // pressed: until the next click
  await page.locator('.buttons').getByRole('button', { name: 'Press' }).click();
  await button.click();
  await page.mouse.move(400, 300);
  await expect(button).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('1');
  await expect(button).toHaveAttribute('aria-pressed', 'false');
  // what is not joined is marked on the sheet itself
  await expect(page.locator('.fault')).not.toHaveCount(0);
});

test('a PDF can be black and white', async ({ page }) => {
  await page.goto('/');
  await chooseFile(
    page,
    () => page.getByRole('button', { name: 'Open from computer' }).click(),
    'examples/motor-starter.pstn',
  );
  // the file is read first, only then the sheet takes keys
  await expect(page.locator('.sheet')).toBeVisible();
  await page.keyboard.press('Control+p');
  const paper = page.locator('.pdf-page svg');
  await expect(paper.locator('[stroke="#8A5A2B"], [stroke="#1F7AE0"]').first()).toBeVisible();
  await page.getByLabel('In colour').uncheck();
  const colours = await paper.evaluate((el) => [
    ...new Set([...el.querySelectorAll('[stroke]')].map((x) => x.getAttribute('stroke'))),
  ]);
  for (const c of colours.filter((x) => x?.startsWith('#'))) {
    const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => Number.parseInt((c ?? '').slice(i, i + 2), 16));
    expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThan(40);
  }
});

test('the panel of the selected part can be made higher', async ({ page }) => {
  await smallCircuit(page);
  const panel = page.locator('.panel');
  const height = async (): Promise<number> => (await panel.boundingBox())?.height ?? 0;
  const usual = await height();
  const edge = await page.locator('.library .edge.y').boundingBox();
  if (!edge) throw new Error('no edge');
  const [x, y] = [edge.x + edge.width / 2, edge.y + edge.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y - 120, { steps: 4 });
  await page.mouse.up();
  expect(await height()).toBeGreaterThan(usual + 100);
  await page.locator('.library .edge.y').dblclick();
  expect(await height()).toBeCloseTo(usual, 0);
});

test('names and numbers can be larger, in one part or in all', async ({ page }) => {
  await smallCircuit(page);
  await page.getByRole('button', { name: /^Selected/ }).click();
  await page.getByRole('option', { name: /^1A1/ }).click();
  await page.getByRole('combobox', { name: 'Font size, px' }).click();
  await page.getByRole('option', { name: '32', exact: true }).click();
  let saved = await saveCircuit(page);
  expect(saved.parts.map((p: { textPct?: number }) => p.textPct)).toEqual([249.03, undefined]);
  await page.getByRole('button', { name: 'The same for all parts' }).click();
  saved = await saveCircuit(page);
  expect(saved.textPct).toBe(249.03);
  expect(saved.parts.map((p: { textPct?: number }) => p.textPct)).toEqual([undefined, undefined]);
});

test('a copy hangs on the mouse until a click, Esc drops it', async ({ page }) => {
  await smallCircuit(page);
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+c');
  await page.mouse.move(...(await toScreen(page, [150, 90])));
  await page.keyboard.press('Control+v');
  const ghost = page.locator('.ghost');
  await expect(ghost).toBeVisible();
  const first = await ghost.boundingBox();
  await page.mouse.move(...(await toScreen(page, [180, 90])));
  await expect.poll(async () => (await ghost.boundingBox())?.x ?? 0).toBeGreaterThan((first?.x ?? 0) + 20);
  expect((await saveCircuit(page)).parts).toHaveLength(2);
  await page.keyboard.press('Escape');
  await expect(ghost).toHaveCount(0);
  expect((await saveCircuit(page)).parts).toHaveLength(2);
});

test('everything that is selected is dragged by a wire, by a port or by a name of it', async ({ page }) => {
  await smallCircuit(page);
  let [dx, dy] = [0, 0];
  const before = await saveCircuit(page);
  // the tube above port 4 of the valve, the port itself, the name of the cylinder
  for (const [x, y] of [
    [67.5, 70],
    [67.5, 77.5],
    [62, 35],
  ] as const) {
    await page.keyboard.press('Control+a');
    await drag(page, [x + dx, y + dy], [x + dx + 20, y + dy + 10]);
    [dx, dy] = [dx + 20, dy + 10];
    const after = await saveCircuit(page);
    expect(after.parts).toEqual(
      before.parts.map((p: { x: number; y: number }) => ({ ...p, x: p.x + dx, y: p.y + dy })),
    );
    expect(after.lines).toHaveLength(2);
  }
});

test('a line goes on at another sheet: the arrow has one name on both, its link leads there and back', async ({
  page,
}) => {
  await smallCircuit(page);
  await page.getByRole('button', { name: 'Continuation' }).click();
  // the tube above port 4 of the valve
  await page.mouse.click(...(await toScreen(page, [67.5, 70])));
  await page.getByRole('menuitem', { name: 'Continue on a new sheet' }).click();
  await page.keyboard.type('P1');
  await page.keyboard.press('Enter');
  const arrows = async (): Promise<string[]> =>
    (await saveCircuit(page)).parts
      .filter((p: { type: string }) => p.type === 'air.line-continuation')
      .map((p: { name: string }) => p.name);
  expect(await arrows()).toEqual(['P1', 'P1']);
  await page.locator('.jump', { hasText: 'Sheet 2' }).click();
  const back = page.locator('.jump', { hasText: 'Sheet 1' });
  await expect(back).toBeVisible();
  // a name written in the panel goes to both ends, but only when it is written to the end
  const name = page.getByRole('combobox', { name: 'Name' });
  await name.fill('P20');
  await name.press('Enter');
  expect(await arrows()).toEqual(['P20', 'P20']);
  await back.click();
  await expect(page.locator('.jump', { hasText: 'Sheet 2' })).toBeVisible();
});

test('favourites are put in order by dragging, the row is hidden in the menu View', async ({ page }) => {
  await smallCircuit(page);
  const row = page.locator('.favourites-row [data-part]');
  const names = (): Promise<string[]> =>
    row.evaluateAll((all) => all.map((b) => (b as HTMLElement).dataset.part ?? ''));
  for (const id of ['air.compressor', 'air.air-filter', 'air.air-reservoir'])
    await page.locator(`.part-cell:has([data-part="${id}"]) .star`).first().click();
  expect(await names()).toEqual(['air.compressor', 'air.air-filter', 'air.air-reservoir']);
  const [first, last] = [await row.first().boundingBox(), await row.last().boundingBox()];
  if (!first || !last) throw new Error('no favourites');
  await page.mouse.move(last.x + 30, last.y + 20);
  await page.mouse.down();
  await page.mouse.move(first.x + 30, first.y + 20, { steps: 10 });
  await page.mouse.up();
  expect(await names()).toEqual(['air.air-reservoir', 'air.compressor', 'air.air-filter']);
  // dragged out of the row a part goes to the sheet and the order stays
  await page.mouse.move(first.x + 30, first.y + 20);
  await page.mouse.down();
  await page.mouse.move(...(await toScreen(page, [150, 90])), { steps: 8 });
  await page.mouse.up();
  expect((await saveCircuit(page)).parts.at(-1).type).toBe('air.air-reservoir');
  expect((await names())[0]).toBe('air.air-reservoir');
  await page.getByRole('navigation').getByRole('button', { name: 'View' }).click();
  await page.getByRole('menuitem', { name: 'Favourites' }).click();
  await expect(page.locator('.favourites')).toHaveCount(0);
});

test('a GRAFCET is put together with the mouse and moves the cylinder', async ({ page }) => {
  await start(page);
  await place(page, 'air.double-acting-cylinder', [60, 40]);
  await place(page, 'air.5-2-way-solenoid-impulse-valve', [62.5, 85]);
  await page.getByRole('button', { name: '+ GRAFCET' }).click();
  // step 2 is chosen and switches the first solenoid already
  await expect(page.getByRole('heading', { name: 'Step 2' })).toBeVisible();
  await expect(page.locator('.chart-paper')).toContainText('1M1');
  await page.getByRole('button', { name: '+ Add a condition' }).click();
  await page.getByRole('button', { name: /^Condition:/ }).click();
  await page.getByRole('option', { name: /1A1\+/ }).click();
  await page.getByRole('button', { name: 'Insert a step after step 2' }).click();
  await expect(page.getByRole('heading', { name: 'Step 3' })).toBeVisible();
  await page.getByRole('button', { name: '+ Add an action' }).click();
  await page.getByRole('button', { name: /^Solenoid:/ }).click();
  await page.getByRole('option', { name: '1M2' }).click();
  // a deleted step comes back with undo, and nothing of the sheet is touched
  await page.keyboard.press('Delete');
  await expect(page.locator('.chart-step')).toHaveCount(2);
  await page.keyboard.press('Control+z');
  await expect(page.locator('.chart-step')).toHaveCount(3);
  const saved = await saveCircuit(page);
  expect(saved.parts).toHaveLength(2);
  expect(saved.grafcet.steps.map((s: { actions: { coil: string }[] }) => s.actions.map((a) => a.coil))).toEqual([
    [],
    ['1M1'],
    ['1M2'],
  ]);
  await page.getByRole('button', { name: 'Simulation' }).click();
  const chart = page.locator('.run-chart');
  await expect(chart).toContainText('Step 1');
  await page.keyboard.down('1');
  await expect(chart).toContainText('Step 2');
  await page.keyboard.up('1');
  await page.getByRole('button', { name: 'Stop' }).click();
  // back on the page of the chart, and the sheet is one click away
  await expect(page.locator('.chart-paper')).toBeVisible();
  await page.getByRole('tab', { name: 'Sheet 1' }).click();
  await expect(page.locator('svg.sheet')).toBeVisible();
});

test('the analog example runs, a number and a signal cannot be joined, a new AQ brings its terminal', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Study' }).click();
  await page.getByRole('button', { name: 'Pressure held by a PI controller' }).click();
  await page.locator('.run').click();
  await expect(page.locator('.run-program')).toContainText(/\d+ \(\d+(\.\d)? V\)/);
  await page.locator('.run').click();
  await page.locator('header').getByRole('button', { name: 'Editor' }).click();
  await page.getByRole('tab', { name: 'Program A1' }).click();
  // AI1 to the input A/M of the controller: refused, and the old line stays
  await drag(page, [40, 80], [120, 70]);
  await expect(page.getByText('A signal 0 or 1 is needed here')).toBeVisible();
  await page.locator('[data-block="AQ"] button').first().click();
  await page.mouse.click(...(await toScreen(page, [47.5, 145])));
  await expect(page.getByText('A1 has got a terminal AQ2')).toBeVisible();
  const module = (await saveCircuit(page)).parts.find((p: { type: string }) => p.type === 'el.logic-module');
  expect(module.fields.analogOutputs).toBe(2);
  expect(module.program.wires).toHaveLength(7);
});

test('a logic module gets its program with the mouse, and its buttons work on the blocks', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: 'Electrics' }).click();
  await place(page, 'el.electrical-connection-plus24-v', [100, 40]);
  await place(page, 'el.electrical-connection-0-v', [100, 110]);
  await place(page, 'el.logic-module', [150, 75]);
  await drag(page, [107.5, 40], [130, 60]);
  await drag(page, [107.5, 110], [130, 90]);
  // more terminals, and the wires stay where they are
  await page.mouse.click(...(await toScreen(page, [150, 72])));
  await page.getByRole('button', { name: '32 / 32' }).click();
  // a quick second click after putting a part down opens nothing
  await page.waitForTimeout(700);
  await page.mouse.dblclick(...(await toScreen(page, [150, 72])));
  await expect(page.getByRole('tab', { name: 'Program A1' })).toHaveAttribute('aria-selected', 'true');

  const put = async (block: string, at: XY): Promise<void> => {
    const cell = page.locator(`[data-block="${block}"]`);
    await cell.scrollIntoViewIfNeeded();
    const box = await cell.boundingBox();
    if (!box) throw new Error(block);
    await page.mouse.move(box.x + box.width / 2, box.y + 20);
    await page.mouse.down();
    await page.mouse.move(...(await toScreen(page, at)), { steps: 6 });
    await page.mouse.up();
  };
  await put('C', [47.5, 45]);
  await put('F', [47.5, 75]);
  await put('RS', [97.5, 50]);
  await put('Q', [147.5, 50]);
  await drag(page, [55, 45], [90, 45]);
  await drag(page, [55, 75], [90, 55]);
  // a line can be drawn from the input too, or with two clicks
  await page.mouse.click(...(await toScreen(page, [140, 50])));
  await page.mouse.click(...(await toScreen(page, [105, 50])));
  // blocks go by steps of the grid
  await drag(page, [47.5, 75], [49, 87]);
  const module = async () =>
    (await saveCircuit(page)).parts.find((p: { type: string }) => p.type === 'el.logic-module');
  const { program, fields } = await module();
  expect(fields).toEqual({ inputs: 32, outputs: 32 });
  expect(program.blocks.map((b: { type: string; x: number; y: number }) => [b.type, b.x, b.y])).toEqual([
    ['C', 40, 40],
    ['F', 40, 80],
    ['RS', 90, 40],
    ['Q', 140, 45],
  ]);
  expect(program.wires).toHaveLength(3);

  // the keys of the sheet work with blocks
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+d');
  await expect(page.locator('.program g[data-block]')).toHaveCount(8);
  await page.keyboard.press('Control+z');
  await expect(page.locator('.program g[data-block]')).toHaveCount(4);

  // its own size of the sheet
  await page.getByRole('button', { name: 'Landscape' }).click();
  const { program: turned } = await module();
  expect([turned.sheet.widthMm, turned.sheet.heightMm]).toEqual([210, 297]);

  // a block with a star stands above the sheet too, and is put down from there
  await page.locator('[data-block="TON"]').hover();
  await page.getByRole('button', { name: /^Add to favourites: TON,/ }).click();
  await page.locator('.favourites-row [data-part="block:TON"]').click();
  await page.mouse.click(...(await toScreen(page, [97.5, 120])));
  await expect(page.locator('.program g[data-block]')).toHaveCount(5);
  await page.keyboard.press('Delete');
  await expect(page.locator('.program g[data-block]')).toHaveCount(4);

  await page.getByRole('button', { name: 'Simulation' }).click();
  const running = page.locator('.run-program');
  const lit = running.locator('path[stroke="#0B8A4B"]');
  await expect(running).toContainText('Q1');
  await expect(lit).toHaveCount(0);
  await running.getByRole('button', { name: 'C1' }).click({ delay: 120 });
  await expect(lit).toHaveCount(1);
  // the same button in the row under the sheet
  await page.locator('.buttons-list button', { hasText: 'F1' }).click({ delay: 120 });
  await expect(lit).toHaveCount(0);
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.locator('svg.program')).toBeVisible();
});

test('the mark of a wire is a tool: it stays for several wires and needs a wire under it', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: 'Electrics' }).click();
  await place(page, 'el.electrical-connection-plus24-v', [60, 40]);
  await place(page, 'el.pushbutton-make', [100, 60]);
  await place(page, 'el.indicator-light', [100, 100]);
  await drag(page, [67.5, 40], [100, 52.5]);
  await drag(page, [100, 67.5], [100, 92.5]);
  await page.keyboard.press('m');
  await expect(page.getByRole('button', { name: 'Mark', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.mouse.click(...(await toScreen(page, [150, 150])));
  await expect(page.getByText('Click a wire')).toBeVisible();
  await page.mouse.click(...(await toScreen(page, [101.5, 80])));
  await page.mouse.click(...(await toScreen(page, [85, 41])));
  await page.keyboard.press('Escape');
  await page.mouse.click(...(await toScreen(page, [100, 85])));
  const { parts } = await saveCircuit(page);
  const marks = parts.filter((p: { type: string }) => p.type === 'el.wire-mark');
  expect(marks.map((p: { x: number; y: number }) => [p.x, p.y])).toEqual([
    [100, 80],
    [85, 40],
  ]);
});

test('the outline of a square can be dashed, it is saved with the circuit', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: 'Square', exact: true }).click();
  await drag(page, [40, 40], [90, 80]);
  await page.getByRole('button', { name: /^Outline: Solid/ }).click();
  await page.getByRole('option', { name: 'Dashed' }).click();
  await expect(page.locator('.sheet path[stroke-dasharray]')).toHaveCount(1);
  expect((await saveCircuit(page)).figures[0].dash).toBe('dashed');
  await page.getByRole('button', { name: /^Outline: Dashed/ }).click();
  await page.getByRole('option', { name: 'Solid' }).click();
  expect((await saveCircuit(page)).figures[0]).not.toHaveProperty('dash');
});

test('a part has a comment: a sign tells it, and it can be written on the sheet and dragged', async ({ page }) => {
  await start(page);
  await place(page, 'air.double-acting-cylinder', [100, 60]);
  await page.mouse.click(...(await toScreen(page, [100, 60])), { button: 'right' });
  await page.getByRole('menuitem', { name: 'Comment…' }).click();
  await page.getByRole('dialog').getByRole('textbox', { name: 'Comment' }).fill('Clamps the part');
  await page.getByRole('dialog').getByRole('button', { name: 'Done' }).click();
  const sign = page.getByRole('button', { name: 'Comment 1A1: Clamps the part' });
  await sign.hover();
  await expect(page.locator('.comment-tip')).toHaveText('Clamps the part');
  await sign.click();
  await page.getByRole('dialog').getByLabel('Write it on the sheet').check();
  await page.getByRole('dialog').getByRole('button', { name: 'Done' }).click();
  await expect(sign).toHaveCount(0);
  const written = page.locator('.sheet').getByText('Clamps the part');
  const before = await written.boundingBox();
  if (!before) throw new Error('no comment');
  await page.mouse.move(before.x + 10, before.y + 5);
  await page.mouse.down();
  await page.mouse.move(before.x + 40, before.y + 65, { steps: 4 });
  await page.mouse.up();
  const after = await written.boundingBox();
  expect([Math.round((after?.x ?? 0) - before.x), Math.round((after?.y ?? 0) - before.y)]).toEqual([30, 60]);
  const { parts } = await saveCircuit(page);
  expect([parts[0].x, parts[0].comment.text]).toEqual([100, 'Clamps the part']);
});

test('a double click on a block opens its settings, a comment is written there', async ({ page }) => {
  await page.goto('/');
  await chooseFile(
    page,
    () => page.getByRole('button', { name: 'Open from computer' }).click(),
    'examples/logic-module.pstn',
  );
  await page.getByRole('tab', { name: 'Program A1' }).click();
  const box = await page.locator('[data-block]').filter({ hasText: 'TON' }).locator('path').first().boundingBox();
  if (!box) throw new Error('no block');
  await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
  const window = page.getByRole('dialog');
  await expect(window.getByRole('heading')).toContainText('TON');
  await window.getByRole('textbox', { name: 'Comment' }).fill('Waits at the end');
  await window.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('button', { name: 'Comment B3: Waits at the end' })).toBeVisible();
  // and it is read while the program runs
  await page.getByRole('button', { name: 'Simulation' }).click();
  await page.getByRole('button', { name: 'Comment B3: Waits at the end' }).hover();
  await expect(page.locator('.comment-tip')).toHaveText('Waits at the end');
});

test('the start screen and the About window lead to the source code', async ({ page }) => {
  await page.goto('/');
  const address = 'https://github.com/merilaine/pistonpad';
  await expect(page.getByRole('link', { name: 'GitHub' })).toHaveAttribute('href', address);
  await page.getByRole('button', { name: 'Pneumatics' }).click();
  await page.getByRole('button', { name: 'Help' }).click();
  await page.getByRole('menuitem', { name: 'About' }).click();
  await expect(page.getByRole('link', { name: 'Source code on GitHub' })).toHaveAttribute('href', address);
  await expect(page.getByRole('link', { name: 'Report a problem' })).toHaveAttribute('href', `${address}/issues`);
});

test('a double click on the mark above a cylinder opens the settings of its limit switch', async ({ page }) => {
  await page.goto('/');
  await chooseFile(
    page,
    () => page.getByRole('button', { name: 'Open from computer' }).click(),
    'examples/two-cylinders.pstn',
  );
  const above = await page.locator('.sheet').getByText('2B2', { exact: true }).first().boundingBox();
  if (!above) throw new Error('no mark');
  await page.mouse.dblclick(above.x + above.width / 2, above.y + above.height / 2);
  await expect(page.getByRole('dialog').getByRole('heading')).toHaveText(/^2B2: Limit switch/);
});

test('the mark of a wire is taken by its text and by its stroke, and stays on the wire when it is dragged', async ({
  page,
}) => {
  await start(page);
  await page.getByRole('button', { name: 'Electrics' }).click();
  await place(page, 'el.pushbutton-make', [100, 60]);
  await place(page, 'el.indicator-light', [100, 100]);
  await drag(page, [100, 67.5], [100, 92.5]);
  await page.keyboard.press('m');
  await page.mouse.click(...(await toScreen(page, [100, 80])));
  await page.keyboard.press('Escape');
  const markAt = async () =>
    (await saveCircuit(page)).parts
      .filter((p: { type: string }) => p.type === 'el.wire-mark')
      .map((p: { x: number; y: number }) => [p.x, p.y]);
  const name = page.getByRole('button', { name: /^Selected: Mark of a wire/ });
  // the middle of the stroke lies right on the wire, the text stands beside it
  for (const at of [
    [100, 80],
    [103.5, 78.6],
  ] as const) {
    await page.mouse.click(...(await toScreen(page, [140, 130])));
    await expect(name).toHaveCount(0);
    await page.mouse.click(...(await toScreen(page, [...at])));
    await expect(name.first()).toBeVisible();
  }
  // a double click opens the colour and the cross-section of the wire itself
  await page.mouse.dblclick(...(await toScreen(page, [103.5, 78.6])));
  const window = page.getByRole('dialog');
  await window.getByRole('button', { name: /^Colour/ }).click();
  await page.getByRole('option', { name: /Brown/ }).click();
  await window.getByRole('button', { name: 'Done' }).click();
  await expect(page.locator('.sheet')).toContainText('BN');
  await drag(page, [103.5, 78.6], [106, 86.1]);
  expect(await markAt()).toEqual([[100, 87.5]]);
  await page.keyboard.press('Delete');
  expect(await markAt()).toEqual([]);
});

test('a continuation is put on an empty place too, and knows from its neighbours what goes through it', async ({
  page,
}) => {
  await smallCircuit(page);
  await page.getByRole('button', { name: 'Electrics' }).click();
  await place(page, 'el.pushbutton-make', [200, 60]);
  for (const at of [
    [100, 85],
    [220, 60],
    [220, 80],
  ] as const) {
    await page.keyboard.press('a');
    await page.mouse.click(...(await toScreen(page, at)));
  }
  const { parts } = await saveCircuit(page);
  const arrows = parts.filter((p: { type: string }) => p.type.endsWith('line-continuation'));
  expect(arrows.map((p: { type: string }) => p.type.split('.')[0])).toEqual(['air', 'el', 'el']);
  // the second one is the other end of the first
  expect(arrows[1].name).toBe(arrows[2].name);
});

test('a shortcut can be changed: the new key works, the menu shows it, it is kept in the browser', async ({
  page,
  context,
}) => {
  await start(page);
  await page.keyboard.press('F1');
  await page.getByRole('button', { name: 'Text: T' }).click();
  await page.keyboard.press('Escape');
  // the window is still there and nothing has changed
  await page.getByRole('button', { name: 'Text: T' }).click();
  await page.keyboard.press('Control+x');
  await expect(page.locator('.keys-note')).toContainText('Ctrl+X');
  await page.keyboard.press('k');
  await expect(page.getByRole('button', { name: 'Text: K' })).toBeVisible();
  await page.getByRole('button', { name: 'Undo: Ctrl+Z' }).click();
  await page.keyboard.press('Control+y');
  await expect(page.getByRole('button', { name: 'Redo: Ctrl+Z' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  const tool = page.getByRole('button', { name: 'Text', exact: true });
  await page.keyboard.press('t');
  await expect(tool).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('k');
  await expect(tool).toHaveAttribute('aria-pressed', 'true');
  await expect(tool).toHaveAttribute('title', 'Text (K)');
  await page.getByRole('navigation').getByRole('button', { name: 'Edit' }).click();
  await expect(page.getByRole('menuitem', { name: 'Undo' })).toContainText('Ctrl+Y');

  // the page is closed and opened again
  await page.close();
  const again = await context.newPage();
  await start(again);
  await again.keyboard.press('k');
  await expect(again.getByRole('button', { name: 'Text', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await again.keyboard.press('F1');
  await again.getByRole('button', { name: 'Bring all keys back' }).click();
  await expect(again.getByRole('button', { name: 'Text: T' })).toBeVisible();
});

test('the PDF shows its pages before it is saved: sheets, the program and the GRAFCET', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: 'Electrics' }).click();
  await place(page, 'el.logic-module', [150, 75]);
  await page.getByRole('button', { name: '+ GRAFCET' }).click();
  await page.getByRole('tab', { name: 'Program A1' }).click();
  await page.locator('[data-block="TON"]').click();
  await page.mouse.click(...(await toScreen(page, [60, 60])));
  await page.keyboard.press('Control+p');
  // it begins with the page that is on the screen
  const turn = page.locator('.pdf-turn');
  await expect(turn).toContainText('Program A1 Page 2 of 3');
  await expect(page.locator('.pdf-page > svg')).toContainText('TON');
  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(turn).toContainText('GRAFCET Page 3 of 3');
  const pagesOf = async (): Promise<number> => {
    const { path } = await saved(page, () => page.locator('.pdf .main').click());
    return (await PDFDocument.load(await readFile(path))).getPageCount();
  };
  await page.getByLabel(/^Settings of parts/).uncheck();
  expect(await pagesOf()).toBe(3);
  await page.keyboard.press('Control+p');
  await page.getByLabel(/^Program and GRAFCET/).uncheck();
  await expect(turn).toHaveCount(0);
  expect(await pagesOf()).toBe(1);
});

/** Opens a file through the menu */
const openLogo = async (page: Page, name: string, bytes: Uint8Array): Promise<void> => {
  await page.getByRole('button', { name: 'File', exact: true }).click();
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.getByRole('menuitem', { name: 'Open a LOGO! program…' }).click(),
  ]);
  await chooser.setFiles({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(bytes) });
};

test('times, the analog signal and the clock change while the program works', async ({ page }) => {
  await start(page);
  await openLogo(page, 'Steps.lld', ladder());
  await expect(page.getByRole('dialog')).toContainText('This is a ladder diagram');
  await page.getByRole('dialog').getByRole('button', { name: 'Simulation' }).click();
  const program = page.getByRole('region', { name: 'Program A1' });
  await expect(program.getByRole('button', { name: 'LAD' })).toHaveAttribute('aria-pressed', 'true');
  await program.getByRole('button', { name: 'Settings of B1' }).click();
  await page.getByLabel('Time T', { exact: true }).fill('40');
  await page.getByLabel('Time T', { exact: true }).press('Enter');
  await page.locator('.buttons').getByRole('button', { name: /^S1/ }).click();
  // with the old time it would have stopped at 2 s
  await expect(program.getByText(/^[34]\.\d s$/)).toBeVisible();
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  // the new time goes back into a file for LOGO!Soft Comfort
  await page.getByRole('button', { name: 'File', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Save as a LOGO! program…' }).click();
  await expect(page.getByRole('dialog')).toContainText('2 s → 40 s');
  const { path, name } = await saved(page, () => page.getByRole('button', { name: 'Save the file' }).click());
  expect(name).toBe('Steps PistonPad.lld');
  expect((await readFile(path)).length).toBe(ladder().length);

  await openLogo(page, 'Signals.lsc', signals().bytes());
  await page.getByRole('dialog').getByRole('button', { name: 'Simulation' }).click();
  await page.getByRole('slider', { name: /^U1/ }).fill('7.5');
  await expect(program.getByText('750 (7.5 V)')).toBeVisible();
  await page.getByLabel('Set the date and time').fill('2026-12-26T12:00');
  await expect(page.locator('.live-clock')).toContainText('Sat 12:00');
  await page.getByRole('button', { name: 'Go to the next switching' }).click();
  await expect(page.locator('.live-clock')).toContainText(/Mon 0?8:00:0/);
});

test('a program from LOGO!Soft Comfort opens with a stand and runs, an encrypted one tells what to do', async ({
  page,
}) => {
  await start(page);
  const locked = javaFile(
    Array.from({ length: 0x71 }, () => 9),
    [],
  );
  await openLogo(page, 'new.lsc', locked);
  await expect(page.getByRole('dialog')).toContainText('Choose the device type LOGO! 8.1 & 8.2');
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).last().click();

  await openLogo(page, 'Motor.lsc', holding().bytes());
  await expect(page.getByRole('dialog')).toContainText('Blocks: 6, lines: 7, inputs: 2, outputs: 1');
  await page.getByRole('dialog').getByRole('button', { name: 'Simulation' }).click();
  const program = page.getByRole('region', { name: 'Program A1' });
  await expect(program.getByText('Q1', { exact: true })).toBeVisible();
  const motor = page.getByRole('button', { name: /^S1 Start/ }).last();
  const box = await motor.boundingBox();
  if (!box) throw new Error('no button');
  await page.mouse.move(box.x + 10, box.y + 10);
  await page.mouse.down();
  // the on-delay counts: Q1 has started it
  await expect(program.getByText(/^[1-4]\.\d s$/)).toBeVisible();
  await page.mouse.up();
});

test('the next button on the sheet works at the first press', async ({ page }) => {
  await start(page);
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.keyboard.press('Control+o')]);
  await chooser.setFiles('examples/self-holding-relay.pstn');
  await page.locator('.run').click();
  const flowing = page.locator('.sheet [stroke="#0B8A4B"]');
  const press = async (name: string): Promise<void> => {
    const box = await page.locator(`[data-press="${name}"]`).first().boundingBox();
    if (!box) throw new Error(name);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(300);
    await page.mouse.up();
  };
  await press('S2');
  await expect(flowing).not.toHaveCount(0);
  await press('S1');
  await expect(flowing).toHaveCount(0);
});

test('parts of the running screen work in windows of their own', async ({ page, context }) => {
  await start(page);
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.keyboard.press('Control+o')]);
  await chooser.setFiles('examples/logic-module.pstn');
  await page.locator('.run').click();
  const take = async (button: Locator): Promise<Page> => {
    const [opened] = await Promise.all([context.waitForEvent('page'), button.click()]);
    return opened;
  };
  // in the Windows application such a window can load nothing: all it needs is given to it
  await context.route('**/*', (route) => route.abort());
  const program = await take(page.locator('.run-program .take-out'));
  await expect(program.locator('.own-window')).toHaveCSS('display', 'flex');
  await expect(program.locator('.run-program')).toBeVisible();
  await expect(page.locator('.run-program')).toHaveCount(0);

  // a key pressed there works for the whole circuit
  const lit = program.locator('.run-program [stroke="#0B8A4B"]');
  const before = await lit.count();
  await program.keyboard.down('1');
  await expect(async () => expect(await lit.count()).toBeGreaterThan(before)).toPass();
  await program.keyboard.up('1');

  // a sheet: the button in the drawing is pressed with the mouse
  const sheet = await take(page.locator('.take-out-sheet'));
  await sheet.getByRole('button', { name: 'Zoom in' }).click();
  await page.waitForTimeout(4000);
  const box = await sheet.locator('[data-press="S1"]').boundingBox();
  if (!box) throw new Error('S1');
  await sheet.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await sheet.mouse.down();
  await expect(async () => expect(await lit.count()).toBeGreaterThan(before)).toPass();
  await sheet.mouse.up();

  // values and the diagram
  const values = await take(page.locator('.run-panel .take-out'));
  await values.locator('.live input').fill('3');
  await page.keyboard.press('d');
  const diagram = await take(page.locator('.diagram .take-out'));
  await expect(diagram.locator('.diagram-lines svg')).toBeVisible();
  await expect(page.locator('.outside-chip')).toHaveCount(4);

  // closed or brought back, a part stands in the main window again
  await program.close();
  await expect(page.locator('.run-program')).toBeVisible();
  await values.locator('.bring-back').click();
  await expect(page.locator('.run-panel .live input')).toHaveValue('3');
  await page.locator('.run').click();
  await expect(sheet.locator('.outside-stopped')).toBeVisible();
  await sheet.locator('.run').click();
  await expect(page.locator('.run')).toHaveClass(/on/);
});
