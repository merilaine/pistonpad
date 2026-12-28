import { readFile } from 'node:fs/promises';
import { expect, type Page, test } from '@playwright/test';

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
  await page.getByLabel('Designed by').fill('Jaroslav');
  await page.getByLabel('Air pressure, bar').fill('5');
  await page.getByRole('button', { name: 'Portrait' }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  await place(page, 'air.compressed-air-supply', [100, 100]);
  const circuit = await saveCircuit(page);
  expect([circuit.name, circuit.sheet.widthMm, circuit.settings.pressureBar]).toEqual(['Clamp', 210, 5]);
  expect(circuit.parts[0].fields.pressureBar).toBe(5);
  expect(circuit.stamp.rows[1].cells[0].value).toBe('Jaroslav');
  await page.keyboard.press('Alt+n');
  await page.getByRole('button', { name: 'Hydraulics' }).click();
  await page.getByRole('button', { name: 'Circuit settings' }).click();
  await expect(page.getByLabel('Designed by')).toHaveValue('Jaroslav');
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
    page.getByRole('button', { name: 'Open file' }).click(),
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
    page.getByRole('button', { name: 'Open file' }).first().click(),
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
  await chooseFile(page, () => page.getByRole('button', { name: 'Open file' }).click(), 'examples/motor-starter.pstn');
  await expect(page.locator('.sheet')).toContainText('DBU');
  await expect(page.locator('.sheet')).toContainText('0.75');
});

test('a task is checked: an empty sheet fails, the right circuit passes', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Study' }).click();
  await page.locator('.tasks button').first().click();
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

test('a broken circuit opens and its fault can be shown', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Study' }).click();
  await page.locator('.broken button').first().click();
  await expect(page.getByText('Something is broken in this circuit')).toBeVisible();
  await page.getByRole('button', { name: 'Show the fault' }).click();
  await expect(page.getByText('It was here:')).toBeVisible();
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
  await chooseFile(page, () => page.getByRole('button', { name: 'Open file' }).click(), 'examples/motor-starter.pstn');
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
  await page.getByRole('button', { name: 'Arrow' }).click();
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
