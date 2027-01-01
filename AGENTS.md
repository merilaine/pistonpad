# Notes for coding agents

PistonPad draws and simulates pneumatic, hydraulic and electrical circuits and programs of logic modules in the browser. TypeScript, React. No server is needed: accounts are an extra for a few, see `src/account/` and `supabase/`. People should start with [README.md](README.md) and [CONTRIBUTING.md](CONTRIBUTING.md).

## Read as little as you need

[docs/architecture.md](docs/architecture.md) has one line for every file: search in it first, then open only the files of the task.

Do not open: `package-lock.json`, `dist/`, `src/files/logoParts.json`, `examples/*.pstn`, `src/assets/`. Search in these and read only the place: `src/catalog/air.ts`, `oil.ts`, `electric.ts`, `power.ts` (one entry for every part), `src/study/hints.ts`, `src/i18n/*.ts`, `src/ui/sheet/Sheet.tsx`.

## Commands

| Command | When |
| --- | --- |
| `npm run check:short complete logic` | while working: code style, types, and the tests whose files have these words in their names. A few seconds |
| `npm run check:short` | the same with the tests of everything that is not committed yet |
| `npm run check` | once at the end |
| `npx biome check --write .` | puts the code style right |
| `npm run build && npx playwright test -g "words"` | only when the screen changes: one browser test by its name |

Run the tests that belong to the change, not all of them each time.

## A new block for programs

```sh
npm run new:block FREQ2 counters
```

writes `src/blocks/counters/freq2.ts`, its test and its line in `src/blocks/list.ts`. Everything about the block is in its one file: names, inputs, settings, picture, calculation, the words under it, the fields in LOGO! files. The library, the search, the page of the program, PDF, `.pstn` and the settings panel find it by themselves. Fill in every `TODO`, then `npm run check:short complete blocks/` names what is missing.

- `src/blocks/kit.ts`: what can be described, with common inputs, settings and pictures. `work.ts`: common pieces of calculations. `words.ts`: what the function `words` can use
- A good example: `src/blocks/counters/freq.ts`. With numbers: `src/blocks/analog/trig.ts`. With a clock: `src/blocks/timers/week.ts`
- A setting with a new name goes to the end of `src/blocks/settings.ts`
- Settings with a form of their own in LOGO! files are read in `src/files/logoSettings.ts` (`special`) and written in `src/files/logoWrite.ts` (`write`)

## A new part for circuits

1. The symbol: an entry in `src/catalog/air.ts`, `oil.ts`, `electric.ts` or `power.ts`, see [CONTRIBUTING.md](CONTRIBUTING.md)
2. What it does: a row in `MAKERS` of `src/simulation/air.ts`, `oil.ts`, `electric.ts` or `power.ts`
3. What it is for: a row in `src/study/hints.ts`
4. The number of parts in `tests/unit/catalog.test.ts` and `README.md`
5. A small circuit in `tests/unit/simulation.test.ts`, `hydraulics.test.ts` or `mains.test.ts`

`npm run check:short complete catalog` names what is missing.

## Rules

- Folders look only down: `ui → study, account → files → simulation → circuit → catalog, blocks → geometry, i18n`. Nothing but `ui` knows about the screen
- Every text is in English, Russian and Estonian. A missing one does not compile
- Never rename ids of parts, ports, blocks and settings: saved files refer to them. A change of the saved format goes into `docs/file-format.md`
- Drawings are black and white. Colour means something: blue is pressure and selection, green is current, red is a lamp or a mistake
- Files stay below about 500 lines, comments say why and not what. No `any`, no new dependency without a reason
- A new file gets a line in `docs/architecture.md`
