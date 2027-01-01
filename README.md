<div align="center">

<img src="public/icon.svg" width="96" height="96" alt="">

# PistonPad

**Draw pneumatic, hydraulic and electrical circuits, or describe a machine step by step. Press “Simulation”. Watch it work.**

Free, open source. Runs in the browser with nothing to install, or as a Windows application. No account needed.

### [Open PistonPad](https://merilaine.github.io/pistonpad/) · [Download for Windows](https://github.com/merilaine/pistonpad/releases/latest)

![Licence MIT](https://img.shields.io/badge/licence-MIT-0F6E4F)
![TypeScript](https://img.shields.io/badge/100%25-TypeScript-1259C3)
![286 symbols](https://img.shields.io/badge/symbols-286-17242B)
![Program in English, Russian and Estonian](https://img.shields.io/badge/program%20in-EN%20%7C%20RU%20%7C%20ET-17242B)

![Start is pressed: the relay holds itself, its contact switches the valve and the cylinder moves out. Stop brings it back](docs/images/running.gif)

</div>

## Try it in a minute

1. Open the site and open an example under **Study**, or start with an empty sheet.
2. Press the green **Simulation** button.
3. Press the buttons on the sheet, or keys `1`–`9`, and watch the rods move.

The guide under **Help → How to use** shows every step with pictures, from the first line to a program for a logic module.

## Why

At school and at work a circuit is first drawn, then built, and only then does it turn out that a wire is missing. PistonPad shows it right on the drawing: the air, the oil and the current are calculated, and every button on the sheet can be pressed.

## What it can do

### Draw

![The editor: sheet, tools on top, library on the right](docs/images/editor.png)

- **286 symbols:** 111 pneumatic, 91 hydraulic, 84 electrical, from 24 V control to 230/400 V mains
- Lines find their way around the parts and follow them when they are moved
- Any directional valve: 2 to 8 ports, 2 to 4 positions, your own flows and arrows, up to four controls on each side
- A cylinder with its limit switches on a scale of the stroke: drag a switch to where it has to work
- **Favourites:** parts with a star stand in a row right above the sheet, in the order you drag them to
- **Your own parts:** save a piece of a circuit and use it in the next one
- **Your own shortcuts:** press `F1`, click the keys of a command and press other ones
- **Marks of wires:** the **Mark** tool puts a stroke on a wire, its colour and cross-section stand beside it
- **Several sheets:** a relay and its contacts on different sheets work together. The **Continuation** tool takes any wire or tube to another sheet, and the link “→ Sheet 2” brings you there
- **Numbers by themselves:** current paths, and under every relay a table of its contacts with the paths they stand in
- Groups, lining up, equal gaps, search by name
- **Comments:** write at any part or block of a program what it is there for. A small sign shows it when you point at it, or it is written under the name, on the sheet and in the PDF
- Squares, circles and pictures with an outline: solid, dashed, dash-dot or dotted
- Size of names and numbers in pixels, for one part or for the whole circuit
- Sheets from A4 to A0, frame and a title block of your own

### Run

![A motor starter at work: coloured wires, the contactor is on, the motor turns](docs/images/motor.png)

- **Physics, not only pictures:** pressure, flow, load, friction, voltage, current, heat
- Three phases, breakers with curves A, B, C, D and K, residual current devices with N on either side, fuses, overload relays, motors with their starting current
- Wires with a **colour and a cross-section**: a thin one gets warm, loses voltage and burns. A mark on the wire shows both, for example `DBU 0.75`, and is put there with one click
- The program says what is forgotten or chosen wrongly: an open port, a solenoid without a coil, a wire too thin for its breaker, breakers that are not selective
- All buttons of the circuit stand in a row under the sheet: hold them or press them in, also with the keys 1–9
- Lamps shine in the colour you choose
- Speed from 0.1× to 5×, pause, and “Step”, which runs to the next change
- **Two monitors:** the program, any sheet, the diagram, the GRAFCET and the values open in windows of their own. All of them show the same running circuit, and the keys 1–9 work in each

![Two monitors: the sheet with the cylinder on the left, the program, the electrical sheet, the diagram and the values in windows of their own on the right](docs/images/windows.png)

![Displacement-step diagram of the sequence A+ B+ B− A−](docs/images/diagram.png)

- **Displacement-step diagram** that draws itself, by steps or by time, also in the PDF

### GRAFCET

![A GRAFCET beside the running circuit: step 3 is green, the second cylinder moves out](docs/images/grafcet.png)

- **Say what the machine does step by step** (IEC 60848), no relays and no wires are needed: put cylinders and valves on the sheet and press **+ GRAFCET**
- A step switches solenoids: while it works, or on and off until another step says so. The chart says by itself what that does, “1A1 extends”
- A condition asks for buttons, limit switches, the ends of a stroke or a time: all of them, any of them, or “not”
- While it runs, the step that works is green and stands beside the circuit
- One chain of steps with a way back for now. Branches come later

### Logic module

![The program of a logic module beside the running circuit: signals that are 1 are green](docs/images/logic.png)

- **A small controller on the sheet** with up to 32 inputs, 32 outputs and 8 + 8 analog terminals. Buttons and sensors come to `I1`, `I2`…, coils to `Q1`, `Q2`…, sensors and valves of 0–10 V to `AI1` and `AQ1`
- **Its program is drawn from blocks** on a sheet of its own: AND, OR, XOR, on- and off-delays, pulses, counters, weekly and yearly timers, an astronomical clock, RS, shift register, message text and more, 62 kinds. The search knows the short code `TON` and the full name
- **Analog blocks** count with numbers: thresholds, comparator, arithmetic, ramp, PI controller, pulse width, filter, average. A setting can take its value from another block
- Lines are always straight: an output is joined with an input, the way is found by itself
- While it runs, the program stands beside the circuit: a signal 1 is green, times and counts are shown in the blocks. The buttons `C1`–`C4` and `F1`–`F4` are pressed right on the block. `Ctrl` and the wheel make it larger, a cross hides it when the sheet needs the room
- **Change it while it runs:** a click on a block opens its times and thresholds, the new value works at once. Analog inputs have sliders of 0–10 V, and the clock of the module can be set or jump to the next switching
- Several modules in one circuit, each with its own program. The network inputs `NI` and `NAI` take what `NQ` and `NAQ` of another module give

![A PI controller in the program holds the pressure in a tank: numbers go along double lines](docs/images/analog.png)

### Programs from LOGO!

![A ladder diagram at work: the contacts that conduct and the current through them are green](docs/images/ladder.png)

- **Open a program made in LOGO!Soft Comfort:** **File → Open a LOGO! program** reads an `.lsc` file for LOGO! 8.1 and 8.2: blocks, lines, times, thresholds, comments and message texts. Own blocks (UDF) are opened
- **Ladder diagrams (LAD)** from an `.lld` file look as in LOGO!Soft Comfort: contacts, coils and branches at the same places. While the program runs, the current is green where it flows. A switch shows the same program as blocks
- **Back to LOGO!:** **File → Save as a LOGO! program** puts your changes into the file: settings, new blocks and lines, names, comments and messages. What you did not touch stays as it was. A window lists what is new, and what has to be done by hand. Open the file in LOGO!Soft Comfort and simulate it there before it goes into a real device
- **Programs drawn here become LOGO! files too.** They are block diagrams (`.lsc`), and so is a ladder diagram whose blocks were changed. AND and OR with more than four inputs are split into two blocks, and long lines are separated into two arrows with names
- **Try it out at once:** the program comes with a module that has a switch at every input and a lamp at every output, named as in your program
- The program tells what it could not read. A block it does not count, a data log for example, is grey, and a click switches its output by hand
- Files for LOGO! 8.3 and newer are encrypted by LOGO!Soft Comfort. Choose the device type **LOGO! 8.1 & 8.2** there and save a copy, then it opens
- The file is read in your browser and is not sent anywhere

### Learn

![The study page with examples and tasks](docs/images/study.png)

- **Examples** that open with one click
- **28 tasks that are checked by themselves**, by topics: PLC, pneumatics with electropneumatics, hydraulics, electrics. The program presses your buttons and looks what the rods, lamps and motors do
- A short explanation of every part

### Keep and share

- PDF in real size with a list of parts, the comments, the programs of the modules and the GRAFCET. A window shows every page before it is saved, a long program is cut into pages between its rungs. The circuit is stored inside, so **the PDF can be opened and changed again**
- PNG, SVG and the open text format [`.pstn`](docs/file-format.md)
- Put a circuit from another file onto the open sheet: **File → Insert from a file**
- Circuits stay on your computer. Nothing is sent anywhere by itself. The start page saves all of them into one file
- **Windows application:** the same program without a browser and without the network, a `.pstn` file opens with a double click
- Those who have got an account from the author can keep chosen circuits in it and open them on another computer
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
| `npm run check:short` | the same with a short answer, only for what is changed |
| `npm run new:block NAME group` | begins a new block for programs |
| `npm run e2e` | tests with a real browser; run `npx playwright install chromium` once before |

## Your own copy on GitHub Pages

1. Put the project into a repository of your own, branch `main`.
2. Open **Settings → Pages** and choose **GitHub Actions** as the source.
3. Every push to `main` is checked, and when everything passes the site is updated.
4. The picture under a link needs the address of your site: change it in `index.html`. The link to GitHub is in `src/ui/common/site.ts`.
5. The accounts belong to this site. In a copy make the address in `src/account/server.ts` empty, or put your own Supabase project there: [how](docs/architecture.md#account).

## Where things are

```
src/catalog/      the symbols
src/blocks/       the blocks of programs, one file for each
src/circuit/      a circuit on a sheet: data, commands, drawing
src/simulation/   a circuit at work: air, oil, current, programs
src/study/        examples, tasks, hints
src/files/        .pstn, PDF, SVG, programs from LOGO!, storage in the browser
src/account/      circuits in an account, for those who have one
src/i18n/         texts in three languages
src/ui/           the screen (React)
src-tauri/        the Windows application
supabase/         the database of the accounts
tests/            tests without and with a browser
examples/         ready circuits
public/           the icon of the site and the picture shown under a link to it
```

Every folder and file is described in [docs/architecture.md](docs/architecture.md).

## How exact is it

Good for learning and for finding mistakes in a circuit, **not for choosing real parts or for proving that a machine is safe**. Breakers follow the bands of IEC 60898, wires the currents of IEC 60364-5-52, valves the flow equations of ISO 6358. What is simplified is written in [docs/architecture.md](docs/architecture.md#simulation).

> **Mains voltage kills.** Real 230/400 V work is done by a qualified electrician.

## Contributing

A wrong symbol, a wrong Estonian word or a circuit that behaves differently from the real one is a bug worth reporting. How to add a part or a translation is in [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

[MIT](LICENSE): use it, change it, share it. The fonts are Onest, Roboto Condensed, Noto Serif, JetBrains Mono and Caveat, SIL Open Font License, see [src/assets/fonts](src/assets/fonts).

The symbols are drawn for this project. PistonPad is not connected with Festo or Siemens; FluidSIM and LOGO! are trademarks of their owners.

The names of the blocks inside `.lsc` files were compared with two free projects, [logo-lsc-toolkit](https://github.com/ivan73/logo-lsc-toolkit) and [plc-programming](https://github.com/SmailG/plc-programming), both under the MIT licence. What the first one found out about lines, times, texts and the ladder diagram helped to write the files back, and most of the example blocks for new blocks come from it.
