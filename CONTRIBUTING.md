# Contributing

Start with [docs/architecture.md](docs/architecture.md): it says what is in every folder and file.

## Add or correct a symbol

Symbols are in `src/catalog/air.ts`, `oil.ts` and `electric.ts`. One entry is one part:

```ts
fixed({
  id: 'air.pressure-gauge',          // never change it: files refer to it
  group: 'air.measurement',
  code: '0Z#',                       // automatic name: 0Z1, 0Z2…
  names: { en: '…', ru: '…', et: '…' },
  short: '…',                        // Russian name for the narrow library
  d: 'M…',                           // lines, as an SVG path
  ports: [['1', '', 0, 18, 'd', 'air']], // id, printed label, x, y, direction, medium
  box: [-11.2, -16.8, 11.2, 18],     // left, top, right, bottom
}),
```

- 6 units are one grid step (2.5 mm). The point 0, 0 is the centre the part turns around.
- Every port lies on the grid, so its `x` and `y` are multiples of 6.
- Directional valves are described by words, see `valve({ … })` and `src/catalog/valve.ts`.

`npm test` checks the grid, the ports and the names. The page “All parts” in the Help menu shows every symbol.

## Make it work in the simulation

A pneumatic part gets a row in `MAKERS` in `src/simulation/air.ts`, an electrical part in `src/simulation/electric.ts`, a part for the mains in `src/simulation/power.ts`. The row says which ports are joined and how much air or current goes through. If something in the symbol moves, describe it in `src/catalog/moves.ts`. Add a small circuit to `tests/unit/simulation.test.ts` that shows what the part must do.

## Add a block for the programs of logic modules

```sh
npm run new:block FREQ2 counters
```

The groups are `logic`, `timers`, `counters`, `analog` and `other`. The command writes the file of the block in `src/blocks/`, its test in `tests/unit/blocks/` and its place in the library. The block works at once as a simple delay. Fill in what is marked with `TODO`: names, inputs, settings, picture and what it does in one cycle. `src/blocks/counters/freq.ts` is a good example.

## What is still missing?

```sh
npm run check:short complete
```

names every part and block that lacks a name, a hint, a picture or its calculation, and the file where it belongs.

## Add or correct a translation

Texts are in `src/i18n/en.ts`, `ru.ts` and `et.ts`. English is the main list: a text that is missing in another language does not compile.

## Before a pull request

While you work, `npm run check:short` gives a short answer: code style, types, and the tests of what you have changed. At the end:

```sh
npm run check
```

Please describe what changes for the person who draws a circuit.
