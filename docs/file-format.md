# The .pstn format, version 2

A `.pstn` file is JSON in UTF-8. Lengths are millimetres, `x` goes right and `y` goes down from the top left corner of the sheet.

| Field | Meaning |
| --- | --- |
| `format` | always `"pistonpad"` |
| `version` | `2` |
| `name` | name of the circuit |
| `domain` | `"pneumatic"`, `"hydraulic"` or `"electric"` |
| `sheet` | `format` (`A4`…`A0`, `Letter`, `custom`), `widthMm`, `heightMm` |
| `sheetName` | name of the first sheet, when it has one |
| `moreSheets` | other sheets: `id`, `name`, the size, and `x`, the left edge. The sheets lie side by side 6000 mm apart, so a part on the second one has an `x` above 6000 |
| `settings` | `pressureBar`, `voltageV` |
| `grafcet` | steps of the machine, when there is a GRAFCET, see below |
| `parts` | placed parts |
| `nodes` | points where three or more lines meet |
| `lines` | tubes and wires |
| `figures` | texts, shapes and pictures |
| `stamp` | the title block; `lang` keeps the standard labels in one language |

## Part

```json
{"id":"p1","type":"air.double-acting-cylinder","x":70,"y":35,"rotation":0,"mirrored":false,"name":"1A1","fields":{"strokeMm":100,"pistonMm":20}}
```

- `type` is the id of the part in the catalog.
- `x`, `y` is the centre. The part is mirrored first and then turned clockwise by `rotation`: 0, 90, 180 or 270.
- `fields` are the settings; the unit is in the name.
- `valve` appears when a directional valve was changed by hand. `cells` has one text per position, two to four: `1>2` is an arrow from port 1 to port 2, `1<>2` points both ways, `3x` is a closed port, `1=3` and `1~2~3` are ports joined inside.
- `coils` are the names of the solenoids of a valve: `{"left":"1M1"}`. The coil in the electrical circuit has the same `name`.
- `labels` are port numbers the user has written instead of the automatic ones, by the id of the port: `{"3":"23","4":"24"}`.
- `group` is the same text in all parts that are moved together.
- `fields.startPct` of a cylinder is where its rod stands when the simulation starts, percent of the stroke.
- `fields.lampColour` of a lamp: 0 white, 1 yellow, 2 red, 3 green, 4 blue, 5 orange.
- `comment` is what the user has written about the part: `{"text":"Clamps the part","at":{"x":12,"y":-4}}`. With `at` it is written on the sheet, so far from the centre of the part; without it there is a small sign. A block of a program can have the same `comment`, there `at` is counted from its upper left corner.
- `textPct` is the size of the name and the numbers of this part, percent of the usual one, 50 to 500. The same value beside `settings` is for the whole circuit.
- `target` is the `id` of the cylinder whose rod a limit switch, a sensor or a roller valve watches. Without it the first cylinder is taken. `fields.positionPct` is the place on the stroke.

## Line

```json
{"id":"l1","medium":"air","a":{"part":"p2","port":"4"},"b":{"node":"n1"},"points":[{"x":70,"y":60}],"auto":true,"pilot":false}
```

- `medium` is `air`, `oil` or `electric`. Both ends must have the same medium.
- An end is a port of a part or a node.
- `points` are the bends between the ends.
- `auto` is `false` when the user shaped the line. `pilot` lines are drawn dashed.
- A wire can have a `colour` such as `"#123A8C"`, `areaMm2` and `lengthM`. Without `areaMm2` it has no resistance.
- Lines also go on without being drawn: two parts `air.line-continuation`, `oil.line-continuation` or `el.line-continuation` with the same `name` are one point.

## Figure

- `kind` is `rect`, `ellipse`, `text` or `image`; `stroke` and `lineMm` are the colour and the thickness of the outline.
- `dash` of an outline is `dashed`, `dash-dot` or `dotted`. Without it the outline is solid.
- A picture has an outline only with `"framed": true`.

## GRAFCET

```json
{"back":"g1","steps":[
  {"id":"g1","actions":[],"when":{"join":"and","terms":[{"kind":"input","name":"S1"}]}},
  {"id":"g2","actions":[{"coil":"1M1","mode":"while"}],"when":{"join":"and","terms":[{"kind":"rod","cylinder":"p1","out":true}]}}
]}
```

- The first step works at the start. When the condition `when` of a step is true, the next one takes over; after the last one comes the step with the id `back`.
- `actions`: `coil` is the name of a solenoid of a valve. `mode` is `while` (only while the step works), `set` (on and stays on) or `reset` (off).
- `when.join` is `and` or `or`. A step without `terms` stays for ever.
- `terms`: `input` is a button, limit switch or sensor by its name; a name that is not drawn becomes a button in the row under the sheet. `rod` is the end of a stroke: `cylinder` is the `id` of the part, `out` says which end. `time` has `seconds` since the step has begun. `"not": true` turns an `input` or a `rod` round.
- Versions before 1.0 leave the GRAFCET out when they open the file.

## Program of a logic module

A part `el.logic-module` can have a `program`. `fields.inputs` and `fields.outputs` are the numbers of its terminals, 1 to 32, `fields.analogInputs` and `fields.analogOutputs`, 0 to 8, those of 0–10 V. The ports are called `+`, `-`, `I1`…, `Q1`…, `AI1`…, `AQ1`….

```json
{"sheet":{"format":"A4","widthMm":297,"heightMm":210},
 "blocks":[{"id":"b1","type":"I","x":40,"y":40,"n":1},{"id":"b2","type":"TON","x":80,"y":35,"n":1,"params":{"T":90},"units":{"T":"min"}}],
 "wires":[{"id":"w1","from":"b1","to":"b2","pin":"Trg"}]}
```

- `x`, `y` is the upper left corner of a block, a multiple of 5 mm.
- `n` is the number of the terminal, flag or button: `I3`, `Q1`, `M2`, `C4`. For the other blocks it is the number in `B7`.
- `params` holds only what differs from the usual settings. Times are always in seconds, `units` says whether they are written in seconds, minutes (`min`) or hours (`h`).
- `refs` are settings that take their value from another block: `{"SP":"b3"}`. The number in `params` waits until the block is gone.
- `not` is a list of inputs that are turned round, `note` is written beside the block. `text` is what a block `TEXT` shows, with `\n` between its lines.
- A line goes from the output of the block `from` to the input `pin` of the block `to`. An input has one line at most. A line joins a signal with a signal, or a number with a number (`AI`, `AQ`, `AM`, `NAI`, `NAQ`, `STOPW` and the analog blocks give numbers). `x` is there when the user has moved the upright piece of the line.
- Types: `I Q M LO HI C F S X AND AND_EDGE NAND NAND_EDGE OR NOR XOR NOT TON TOF TONOF TONR WIPE TP CLK RANDOM STAIR MULTI STOPW CTUD HOURS FREQ RS TOGGLE SHIFT SOFTKEY TEXT OTHER WEEK YEAR ASTRO NI NQ NAI NAQ AI AQ AM TRIG DIFF CMP WATCH AMP MATH MUX RAMP PI PWM FILTER MAXMIN AVG ERROR I_TO_F F_TO_I`.
- `OTHER` stands for a block from another program that PistonPad does not count, `note` says which one. Its output is switched by hand.
- `days1` of `WEEK` has a bit for every day, 1 is Monday and 64 is Sunday. `from1` and `to1` are minutes after midnight, −1 is none. `from` and `to` of `YEAR` are the month times 100 and the day: 501 is the 1st of May. `lat` and `lon` of `ASTRO` are degrees, north and east are positive.
- `ladder` is there when the program came as a ladder diagram. `elements` are its symbols, each with the `block` it reads or switches, `wires` its lines, an empty `from` is the rail on the left. `of` is a number made of the blocks and lines: when it does not fit any more, the diagram is not shown.
- `origin` is the file of LOGO!Soft Comfort the program came from, packed with “deflate” and written as base64. Changed settings are written into it.
- The sheet of a program can be up to 20 000 mm high since version 1.5, older versions cannot open such a file.
- Versions before 1.4 cannot open a file with `WEEK`, `YEAR`, `ASTRO`, `NI`, `NQ`, `NAI` or `NAQ`.
- Versions before 1.3 cannot open a file with `TEXT` or `OTHER`, and leave out lines that begin at `Q` or `AQ`.
- Versions before 1.1 do not know the module and leave it out when they open the file.

## Several circuits in one file

```json
{"format":"pistonpad-collection","version":2,"schemes":[ … ]}
```

## Inside a PDF

A PDF made by PistonPad holds the same text as an attachment named `circuit.pstn`.

## Reading old and new files

- Version 1 drew the positions of valves with five and more ports wider than high. When such a file is opened, the valves get square positions, move a little so that the ports above stay in line, and the lines follow their ports.
- A file with a larger `version` is not opened: the program says that it is newer.
- Parts that the program does not know are left out, and the user sees which ones.
