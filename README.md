<div align="center">

<img src="public/icon.svg" width="96" height="96" alt="">

# PistonPad

**Draw pneumatic, hydraulic and electrical circuits. Press “Simulation”. Watch them work.**

Free, open source, runs in the browser. Nothing to install, no account.

### [Open PistonPad](https://merilaine.github.io/pistonpad/)

![Licence MIT](https://img.shields.io/badge/licence-MIT-0F6E4F)
![TypeScript](https://img.shields.io/badge/100%25-TypeScript-1259C3)
![285 symbols](https://img.shields.io/badge/symbols-285-17242B)
![Program in English, Russian and Estonian](https://img.shields.io/badge/program%20in-EN%20%7C%20RU%20%7C%20ET-17242B)

![Start is pressed: the relay holds itself, its contact switches the valve and the cylinder moves out. Stop brings it back](docs/images/running.gif)

</div>

## Try it in a minute

1. Open the site and open an example under **Study**, or start with an empty sheet.
2. Press the green **Simulation** button.
3. Press the buttons on the sheet, or keys `1`–`9`, and watch the rods move.

The guide under **Help → How to use** shows every step with pictures.

## Why

At school and at work a circuit is first drawn, then built, and only then does it turn out that a wire is missing. PistonPad shows it right on the drawing: the air, the oil and the current are calculated, and every button on the sheet can be pressed.

## What it can do

### Draw

![The editor: sheet, tools on top, library on the right](docs/images/editor.png)

- **285 symbols:** 111 pneumatic, 91 hydraulic, 83 electrical, from 24 V control to 230/400 V mains
- Lines find their way around the parts and follow them when they are moved
- Any directional valve: 2 to 8 ports, 2 to 4 positions, your own flows and arrows, up to four controls on each side
- A cylinder with its limit switches on a scale of the stroke: drag a switch to where it has to work
- **Favourites:** parts with a star stand right above the sheet
- **Your own parts:** save a piece of a circuit and use it in the next one
- Groups, lining up, equal gaps, search by name, several sheets. A relay and its contacts on different sheets work together, and the link “→ Sheet 2” brings you there
- Size of names and numbers in pixels, for one part or for the whole circuit
- Sheets from A4 to A0, frame and a title block of your own

### Run

![A motor starter at work: coloured wires, the contactor is on, the motor turns](docs/images/motor.png)

- **Physics, not only pictures:** pressure, flow, load, friction, voltage, current, heat
- Three phases, breakers with curves A, B, C, D and K, residual current devices, fuses, overload relays, motors with their starting current
- Wires with a **colour and a cross-section**: a thin one gets warm, loses voltage and burns. A mark on the wire shows both, for example `DBU 0.75`, and is put there with one click
- The program says what is forgotten or chosen wrongly: an open port, a solenoid without a coil, a wire too thin for its breaker, breakers that are not selective
- All buttons of the circuit stand in a row under the sheet: hold them or press them in, also with the keys 1–9
- Lamps shine in the colour you choose
- Speed from 0.1× to 5×, pause, and “Step”, which runs to the next change

![Displacement-step diagram of the sequence A+ B+ B− A−](docs/images/diagram.png)

- **Displacement-step diagram** that draws itself, by steps or by time, also in the PDF

### Learn

![The study page with examples and tasks](docs/images/study.png)

- **Examples** that open with one click
- **11 tasks that are checked by themselves:** the program presses your buttons and looks what the rods do
- **Fault finding:** a wire, a contact, a coil or a valve is broken although the drawing is right. Measure and find it
- A short explanation of every part

### Keep and share

- PDF in real size with a list of parts. The circuit is stored inside, so **the PDF can be opened and changed again**
- PNG, SVG and the open text format [`.pstn`](docs/file-format.md)
- Circuits stay in your browser. Nothing is sent anywhere
- The program speaks English, Russian and Estonian

## Run it on your computer

You need [Node.js](https://nodejs.org) 22 or newer.

```sh
npm install
npm run dev
```

Then open the address it prints, usually `http://localhost:5173`.

| Command | What it does |
| --- | --- |
| `npm run dev` | starts the site for development |
| `npm run build` | makes the finished site in `dist/`: plain files for any web server |
| `npm run check` | code style, types, tests and build, the same as on GitHub |
| `npm run e2e` | tests with a real browser; run `npx playwright install chromium` once before |

## Your own copy on GitHub Pages

1. Put the project into a repository of your own, branch `main`.
2. Open **Settings → Pages** and choose **GitHub Actions** as the source.
3. Every push to `main` is checked, and when everything passes the site is updated.

## Where things are

```
src/catalog/      the symbols
src/circuit/      a circuit on a sheet: data, commands, drawing
src/simulation/   a circuit at work: air, oil, current
src/study/        examples, tasks, faults, hints
src/files/        .pstn, PDF, SVG, storage in the browser
src/i18n/         texts in three languages
src/ui/           the screen (React)
tests/            tests without and with a browser
examples/         ready circuits
public/           the icon of the site
```

Every folder and file is described in [docs/architecture.md](docs/architecture.md).

## How exact is it

Good for learning and for finding mistakes in a circuit, **not for choosing real parts or for proving that a machine is safe**. Breakers follow the bands of IEC 60898, wires the currents of IEC 60364-5-52, valves the flow equations of ISO 6358. What is simplified is written in [docs/architecture.md](docs/architecture.md#simulation).

> **Mains voltage kills.** Real 230/400 V work is done by a qualified electrician.

## Contributing

A wrong symbol, a wrong Estonian word or a circuit that behaves differently from the real one is a bug worth reporting. How to add a part or a translation is in [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

[MIT](LICENSE): use it, change it, share it. The fonts are Onest, Roboto Condensed, Noto Serif, JetBrains Mono and Caveat, SIL Open Font License, see [src/assets/fonts](src/assets/fonts).

The symbols are drawn for this project. PistonPad is not connected with Festo; FluidSIM is a trademark of its owner.
