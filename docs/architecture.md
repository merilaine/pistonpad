# Where things are

```
src/
  geometry.ts       points, boxes, turning and mirroring
  catalog/          the symbols: how a part looks, what ports and values it has
  blocks/           the blocks of programs: one file for every block
  circuit/          a circuit on a sheet: data, commands, drawing
  simulation/       a circuit at work: air, oil, current, valves, cylinders
  study/            examples, tasks that are checked, hints about parts
  files/            .pstn, PDF, SVG, programs from LOGO!, storage in the browser
  account/          circuits in an account, for those who have one
  i18n/             texts in English, Russian and Estonian
  ui/               the screen
  styles/           CSS, one file for each area of the screen
src-tauri/          the Windows application: a window around the same pages
supabase/           the database of the accounts and one function on its side
tests/unit/         tests without a browser
tests/browser/      tests with a real browser
examples/           ready circuits, open them with "Open from computer"
```

Folders look only down this list of layers. The examples in `study` are opened with `files`. The linter checks the most important rule: nothing but `ui` knows about the screen.

```
ui  →  study  →  simulation  →  circuit  →  catalog, blocks  →  geometry, i18n
 ├──→  files  ────────↗
 └──→  account  →  files
```

## catalog

| File | What is in it |
| --- | --- |
| `air.ts`, `oil.ts`, `electric.ts` | one entry for every part |
| `power.ts` | parts for 230/400 V: mains, breakers, residual current devices, contactors, motors |
| `links.ts` | the arrow where a line goes on elsewhere, and the mark of a wire |
| `choices.ts` | values that are chosen from a list: curves of breakers, rated currents |
| `module.ts` | the logic module, drawn for any number of terminals |
| `groups.ts` | groups of the library |
| `make.ts` | turns an entry into a part; draws cylinders |
| `valve.ts` | draws a directional valve from its description |
| `moves.ts` | which strokes of a symbol move in the simulation |
| `types.ts` | types |

## blocks

Everything about a block of a program stands in one file: names in three languages, inputs, settings, picture, what it does in one cycle, the words under it, and where its settings are in a file of LOGO!Soft Comfort. `timers/ton.ts` is the on-delay, `analog/pi.ts` the PI controller.

| File | What is in it |
| --- | --- |
| `io/`, `logic/`, `timers/`, `counters/`, `analog/`, `other/` | the blocks, one file for each |
| `index.ts` | the way in for the other folders: `BLOCKS`, `blockDef()`, the search |
| `list.ts` | every block in the order of the library, `npm run new:block` adds to it |
| `kit.ts` | what a block is described with: `block()`, `gate()`, common inputs, settings and pictures |
| `settings.ts` | names of all settings, types of inputs and settings |
| `work.ts` | what a block gets and gives in a cycle, and common pieces of calculations |
| `numbers.ts` | inputs and settings of the blocks that work with numbers |
| `clock.ts` | what the blocks that look at the clock have in common |
| `words.ts` | what the words under a block are made with: days, times of day, dates |

## circuit

| File | What is in it |
| --- | --- |
| `types.ts` | what is saved in a `.pstn` file |
| `edit.ts` | commands: add, connect, move, turn, delete, copy, paste |
| `route.ts` | finds the way of a line around the parts |
| `parts.ts` | ports and size of a placed part |
| `nets.ts` | which ports are joined by lines, also through marks with the same name |
| `arrange.ts` | lining up, equal gaps, groups, a free place for a piece that is put in |
| `wires.ts` | colour, cross-section and allowed current of a wire, and the text of its mark |
| `marks.ts` | marks on wires: puts them in a row and keeps them on a wire that moves |
| `protection.ts` | which breaker stands before which: selectivity |
| `diagram.ts` | the displacement-step diagram as shapes |
| `units.ts` | bar, MPa and psi |
| `links.ts` | links without lines: coil and valve, limit switch and cylinder |
| `linked.ts` | the other places of a device, on every sheet: contacts of a relay, switches of a cylinder |
| `continue.ts` | takes a line to another sheet: an arrow on both, one name for them |
| `grafcet.ts` | the GRAFCET: commands for its steps, its words and its drawing |
| `logic.ts` | the program of a logic module: places, numbers and commands |
| `logicRoute.ts` | straight lines between its blocks |
| `ladder.ts` | the ladder diagram a program came from, and where the current flows in it |
| `ladderColumns.ts` | a long ladder diagram in columns side by side: only another way to look at it |
| `programPage.ts` | the page of a program on paper, a long one is cut into several |
| `logicPlace.ts` | finds room for a program that was drawn somewhere else |
| `stand.ts` | a test stand around a program: switches at the inputs, lamps at the outputs |
| `logicText.ts` | what is written under the blocks: settings, and the times and numbers while the program runs |
| `logicDraw.ts` | its drawing for the screen and for paper, and what is wired to the terminals |
| `drive.ts` | draws the coil and the contact a solenoid needs |
| `colours.ts` | colours that are offered by name |
| `names.ts` | automatic names: 1A1, 1V1, K1 |
| `comments.ts` | what the user writes about parts and blocks: its rows, its place on the sheet |
| `labels.ts` | names, port numbers, values, marks of limit switches |
| `paths.ts` | current path numbers and tables of contacts |
| `sheet.ts` | sizes of paper, several sheets, title block |
| `defaults.ts` | texts that follow the language |
| `textFigure.ts` | texts on the sheet: fonts, rows, turning |
| `shapes.ts`, `draw.ts` | the circuit as a list of simple shapes: screen, PDF, SVG and PNG use the same list |

Several sheets lie side by side on one large table, 6000 mm apart. So a circuit is always one list of parts, and names, links and the simulation do not have to know about sheets. `onSheet()` gives what lies on one of them.

## simulation

| File | What is in it |
| --- | --- |
| `simulation.ts` | joins everything: `advance()`, `press()`, `frame()` |
| `fluidSystem.ts` | all the air or all the oil of a circuit: parts, tubes, open ports |
| `fluidNetwork.ts` | what the networks of air and oil have in common |
| `airNetwork.ts` | pressures of air, ISO 6358 |
| `oilNetwork.ts` | pressures of oil: almost stiff, so all of them are found together |
| `fluidParts.ts` | parts that work the same way with air and oil: valves, cylinders, gauges |
| `air.ts` | what every pneumatic part does |
| `oil.ts` | what every hydraulic part does: pumps, relief valves, check valves, accumulators |
| `fluidMore.ts` | less common parts of air and oil: semi-rotary actuator, compensators, analog sensors |
| `airLogic.ts` | step modules, sequencer, vacuum valve, ring sensor |
| `valve.ts` | which position a directional valve takes, how far a proportional one opens |
| `cylinder.ts` | piston, load, friction, spring, cushioning |
| `electricNetwork.ts` | voltages and currents |
| `electric.ts` | what every electrical part of the control circuit does |
| `power.ts` | mains, breakers, residual current devices, contactors |
| `motor.ts` | three-phase and single-phase motors |
| `analog.ts` | signals of 0…10 V: sensors, generator, setpoint card, amplifier |
| `electricPart.ts` | what electrical parts have in common |
| `wire.ts` | a wire with a cross-section: resistance and heat |
| `record.ts` | what the parts did, for the diagram and for "Step" |
| `lineFlows.ts` | which way air and current go in every line |
| `watched.ts` | the cylinder a sensor watches, found once for every list of parts |
| `grafcet.ts` | which step of a GRAFCET works, and what it switches |
| `logic.ts` | the logic module: reads its inputs, runs the program, switches its outputs |
| `clock.ts` | the clock of the modules, and when a block with a clock switches next |
| `press.ts` | what a click does to a part |
| `problems.ts` | what is forgotten in the circuit |
| `types.ts` | what the screen gets |

One step is one millisecond: contacts and coils, the GRAFCET, valves and pumps, pressures, pistons. The screen asks for a `frame()` 60 times a second and draws it, it calculates nothing itself.

Simplifications: air keeps its temperature, all valves of one size let the same amount of air through, a tube has a volume but no resistance, oil has one thickness at any temperature. A cylinder that is drawn upright carries its load, one that lies only drags it. A tank holds 5 litres of oil, the work of the pump warms it. Direct and alternating current are calculated apart; alternating current as effective values with a phase, 50 Hz. The numbers are good for learning and not for choosing real parts.

A GRAFCET is a list of steps, so its drawing follows from the list and nothing has to be placed by hand. It switches solenoids by name after the electrical circuit has been calculated: a solenoid that the chart uses obeys only the chart, and the program says so when a coil is drawn for it too. Its conditions ask whether a button or a sensor is operated, no current is needed for that.

The program of a logic module is worked through every 10 milliseconds, from the inputs to the outputs. The blocks follow the rules of the LOGO! System Manual, chapter “LOGO! functions”: an open input of AND counts as 1 and of a timer as 0, a flag gives the signal of the cycle before, M8 is 1 in the first cycle. When blocks stand in a ring, the first one takes the signal of the cycle before. Numbers in a program are whole: 0…10 V at an analog terminal is 0…1000. The PI controller counts every half a second, the ramp every 0.1 s. All modules have one clock. It begins with the time of the computer, runs with the speed of the simulation and can be set. `NQ` and `NAQ` put their signals into a network for all modules, `NI` and `NAI` read them one cycle later at most. A changed setting goes into the running program without starting it anew. The module needs its 24 V: without them the outputs are off and the program begins anew.

## study

| File | What is in it |
| --- | --- |
| `bench.ts` | a circuit on the test bench: presses buttons, watches the rods |
| `tasks.ts` | the topics of the tasks |
| `plcTasks.ts`, `pneumaticTasks.ts`, `hydraulicTasks.ts`, `electricTasks.ts` | what must be built and how it is tried out |
| `checks.ts` | what the checks have in common: press a button, wait for a rod or a lamp |
| `hints.ts` | what every part is for |
| `examples.ts` | the circuits of `examples/` inside the program |

## Programs from LOGO!Soft Comfort

An `.lsc` or `.lld` file is a stream of Java objects. `files/javaStream.ts` turns it into plain data: nothing in it is run, every length is checked, and the steps of reading wait in a list, because objects lie thousands of levels deep in each other. Which class is which block here and where its settings are stands under `logo` in the file of every block; `files/logoBlocks.ts` makes a table of it. `files/logoNet.ts` finds what is joined with what: it opens own blocks of the user (UDF) and turns a ladder diagram into AND and OR. `files/logoSettings.ts` reads times, clocks, numbers and texts. `files/logo.ts` puts the program together, `circuit/logicPlace.ts` finds room for it, `circuit/stand.ts` builds the test stand.

The format is not described by Siemens. A setting that is not known for sure stays as usual, and the block is named in the window that opens. Classes that are not in the table become the block `OTHER`. `files/logoLadder.ts` reads where the symbols and lines of a ladder diagram stand. It is only looked at: what works are the blocks.

The way back: `files/javaWriter.ts` writes the objects again, and an unchanged file comes out byte for byte the same. `files/logoSave.ts` compares the program with the file it came from, changes the settings that are different, together with the words under the blocks, and reads the result once more: only what comes back the same counts as written. `files/logoWrite.ts` puts one setting into the file, `files/logoMessage.ts` the rows of a message. New blocks, lines, names and places are the work of `files/logoDraw.ts`: `files/logoFit.ts` first makes the program fit LOGO! 8.2, `files/logoDrawing.ts` changes the file itself, `files/logoFigure.ts` knows its pictures and `files/logoNames.ts` its numbers and names. A line stands in the file three times: at the input, at the output and as a picture, and the numbers in use have a table of their own. `files/logoWay.ts` finds a way for each line that LOGO!Soft Comfort does not change by itself: one upright piece to the right, two on the way back. Where there is no room, or the way is long, the line is separated and gets an arrow at each end. A new block is a copy of an example from `files/logoParts.json`, made by `scripts/logoParts.ts`; `files/javaEdit.ts` copies objects from one stream into another. A program without a file, a ladder diagram with other blocks, and a change inside an own block (UDF) are drawn anew as a block diagram; settings that are not known here still come from the file. Encrypted files, those for LOGO! 8.3 and newer, are only recognised by the length of their head.

## account

Nobody needs an account: without one everything works and nothing goes to the network. The author gives accounts out, and their circuits can lie in a database at [Supabase](https://supabase.com).

| File | What is in it |
| --- | --- |
| `server.ts` | the address of the database, the client that is loaded only when it is needed, what can go wrong |
| `session.ts` | signing in and out, password, picture |
| `cache.ts` | the circuits of the account on this computer |
| `circuits.ts` | what the program does with them: keep, remove, choose between two versions |
| `sync.ts` | takes them to the account and back |
| `admin.ts` | the page of the author: accounts, passwords, a copy of the database |

A circuit of the account is saved on this computer first and sent a moment later, so a missing network stops nobody. Every circuit has a number, `revision`, that grows in the database with each change. A change is taken only when it began with the last number. If another computer was faster, both versions stay and the user is asked.

The address and the key in `server.ts` are public. What somebody may read is decided by the database itself, in `supabase/database.sql`: every row belongs to an account and is shown to nobody else. `tests/unit/database.test.ts` tries to break this in a real Postgres. `supabase/functions/accounts/` makes accounts, because the key for that must not leave the server. `tests/browser/supabase.ts` stands in for Supabase in the browser tests.

For a copy of your own: make a project at Supabase, switch off “Allow new users to sign up”, run `database.sql` in its SQL Editor, deploy the function, put your address and key into `server.ts`. The first account becomes the author's. With an empty address there are no accounts and no button to sign in.

## The Windows application

`src-tauri/` is a window around the finished site, made with [Tauri](https://tauri.app). It adds three things: a `.pstn` file opens with a double click, links open in the usual browser, and a second start hands its file over to the window that is open. The windows for a second monitor can load nothing there, so `outsidePage.ts` puts the styles and the fonts inside as text, and the frame around them is made and closed in `main.rs`. `src/ui/state/desktop.ts` is the other end of it and looks whether a later version is out. The installer is built by `.github/workflows/app.yml`, nobody needs Rust for it. After every build on the branch `app` it starts the application and tries these windows and saving: `tests/app/windows.ts`.

## ui

| Folder | What is in it |
| --- | --- |
| `account/` | the corner with the account, the pages to sign in, what is stored and for the author, the windows of the account |
| `state/` | `keep.ts` where a circuit is saved: on the computer or in the account; `account.ts` what the buttons of the account do and when circuits travel; `accountStore.ts` who is signed in; `desktop.ts` the Windows application; `editor.ts` the open circuit, selection, undo; `run.ts` the simulation; `outside.ts` parts in windows of their own and the clock they share; `grafcet.ts` the chosen step; `logic.ts` the chosen blocks of a program; `prefs.ts` settings; `ownParts.ts` my parts and inserting a file; `project.ts` what a new circuit begins with; `study.ts` the open task; `files.ts` open and save; `hotkeys.ts` what the keys do; `keys.ts` shortcuts the user has changed; `clipboard.ts`; `texts.ts` look of texts; `logo.ts` what came over from the last LOGO! file |
| `common/` | small pieces used in many places: lists, windows, icons |
| `start/` | start screen |
| `editor/` | header, tools, the row of favourites, library, panel of the selected part, bottom bar |
| `sheet/` | the sheet while drawing: mouse, menus, handles, links to other sheets |
| `grafcet/` | the page of the GRAFCET, the panel of a step, the chart beside the running sheet |
| `logic/` | the page of a program, its blocks and their settings, the settings of the module, the ladder diagram, the program beside the running sheet |
| `comments/` | the field, the small sign and its text for comments of parts and blocks |
| `simulation/` | the sheet while the circuit works: animation, readings, side panel, row of buttons |
| `outside/` | parts of the running screen in windows of their own, for a second monitor. They are drawn by the same React tree with `createPortal`, so there is one simulation. Code that can run there takes `window` and `document` from the element: `common/windowOf.ts` |
| `windows/` | valve, cylinder, part, title block, PDF, settings of the circuit and of the program, what came over from a LOGO! file |
| `study/` | page with examples and tasks, the bar above the sheet |
| `help/` | guide and list of all parts |

## How to add…

- **a block of a program:** `npm run new:block NAME group`, then fill in what is marked with TODO
- **a task:** an entry in the file of its topic in `study/` and a right answer in `tests/unit/study.test.ts`
- **an example:** a `.pstn` file in `examples/` and its name in `study/examples.ts`
- **a symbol:** [CONTRIBUTING.md](../CONTRIBUTING.md)
- **its work in the simulation:** a row in `MAKERS` of `simulation/air.ts`, `oil.ts` or `electric.ts`. Every part of the catalog must have one: `tests/unit/complete.test.ts` names what is missing
- **a text:** `i18n/en.ts`, then `ru.ts` and `et.ts`. The build stops when one is missing
