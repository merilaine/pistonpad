import { readFileSync, writeFileSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';
import { allItems, Copier, editTable, elementsOf, fill, put } from '../src/files/javaEdit.ts';
import { arrayOf, type Item, JavaObject, readJavaStream, setNumbers } from '../src/files/javaStream.ts';
import { at, listOf, objectOf } from '../src/files/javaValues.ts';
import { writeJavaStream } from '../src/files/javaWriter.ts';
import { LOGO_CLASSES } from '../src/files/logoBlocks.ts';

/*
 * Makes src/files/logoParts.json: an empty program of LOGO!Soft Comfort and one block of every kind, without lines,
 * names and texts. New blocks are copied from it.
 *
 *   node scripts/logoParts.ts base.lsc more.lsc …
 *
 * All files have to be saved as V8.2. The first one gives the empty program. Used for the file in this project: the
 * folder "vorlagen" of github.com/ivan73/logo-lsc-toolkit (MIT licence), a test drawing with every block, and a ladder
 * diagram whose settings take values of other blocks.
 */

const files = process.argv.slice(2);
const streams = files.map((f) => readJavaStream(new Uint8Array(readFileSync(f))));
const [base] = streams;
if (!base) throw new Error('no file');
const head = base[0];
const drawing = objectOf(base.at(-1));
const diagram = objectOf(drawing?.get('fWiringDiagram'));
const hardware = objectOf(diagram?.get('fHardware'));
if (!drawing || !diagram || !hardware) throw new Error('the first file is not a block diagram');

const words = (o: JavaObject, text: string): void => {
  for (const f of ['fWholeText', 'fLineText']) o.set(f, text);
};

const emptied = (stream: readonly Item[]) => {
  const copier: Copier = new Copier(base, (_, field) =>
    ['fPreviousConnector', 'fReferenceItem', 'fSimulationParameter', 'fCommentFigure'].includes(field)
      ? null
      : undefined,
  );
  for (const o of stream) {
    const own = objectOf(objectOf(o as never)?.get('fWiringDiagram'));
    if (!own) continue;
    copier.known.set(own, diagram);
    const device = own.get('fHardware');
    if (device instanceof JavaObject) copier.known.set(device, hardware);
  }
  return copier;
};

const parts = new Map<string, JavaObject>();
let line: JavaObject | undefined;
let comment: JavaObject | undefined;
/** Both pieces of a line that is cut, with the arrows at their ends */
let pieces: JavaObject[] = [];
for (const stream of streams) {
  const copier = emptied(stream);
  for (const o of stream) {
    const figure = objectOf(o);
    if (!figure) continue;
    if (
      figure.name === 'FixedElbowConnection' &&
      !line &&
      !['fStart', 'fEnd'].some((e) => /Cut/.test(objectOf(at(figure, e, 'fOwner'))?.name ?? ''))
    ) {
      const own = emptied(stream);
      for (const end of ['fStart', 'fEnd']) own.known.set(objectOf(at(figure, end, 'fOwner')) as object, null);
      line = own.copy(figure);
    }
    if (figure.name === 'InputCutConnectFigure' && pieces.length === 0) {
      const partner = objectOf(figure.get('fPartnerFigure'));
      const all = stream.flatMap((l) => (l instanceof JavaObject && l.name === 'FixedElbowConnection' ? [l] : []));
      const first = all.find((l) => at(l, 'fEnd', 'fOwner') === figure);
      const second = all.find((l) => at(l, 'fStart', 'fOwner') === partner);
      if (first && second) {
        const own = emptied(stream);
        own.known.set(objectOf(at(first, 'fStart', 'fOwner')) as object, null);
        own.known.set(objectOf(at(second, 'fEnd', 'fOwner')) as object, null);
        pieces = [own.copy(first), own.copy(second)];
        for (const l of pieces)
          for (const end of ['fStart', 'fEnd']) {
            const text = objectOf(at(l, end, 'fOwner', 'fCCTextFigure'));
            if (text) words(text, '');
          }
      }
    }
    if (figure.name === 'CommentTextFigure' && !comment) {
      const own = emptied(stream);
      own.known.set(objectOf(figure.get('fObservedFigure')) as object, null);
      own.known.set(objectOf(figure.get('fCommentParameter')) as object, null);
      comment = own.copy(figure);
      words(comment, '');
    }
    const block = objectOf(figure.get('fBlock'));
    if (figure.name !== 'BlockFigure' || !block || !LOGO_CLASSES[block.name] || parts.has(block.name)) continue;
    const made = copier.copy(figure);
    const own = objectOf(made.get('fBlock'));
    own?.set('fUserDefinedName', '');
    put(objectOf(made.get('fCommentParameter')), 'fText', null);
    for (const c of listOf(own?.get('fOutConnectors'))) fill(objectOf(c.get('fNextConnectors')), []);
    const inputs = own?.get('fInConnectors');
    for (const c of listOf(inputs)) {
      if (c.fields.has('fNegated')) c.set('fNegated', false);
      // an hours counter always keeps its hours
      if (block.name !== 'HoursCounterBlock') objectOf(at(c, 'fParameter', 'fRemanence'))?.set('fRemanence', false);
      for (const text of listOf(at(c, 'fParameter', 'fMessageRTFs')))
        for (const row of listOf(text.get('fMessageLineRTF'))) {
          const codes = row.get('fContents');
          if (Array.isArray(codes))
            setNumbers(
              codes,
              codes.map((_, i) => (i < 32 ? 32 : 0)),
            );
          for (const table of ['fBarInfo', 'fIONameInfo']) {
            const map = objectOf(row.get(table));
            const [notes] = map?.parts.flatMap((p) => (p.notes ? [p.notes] : [])) ?? [];
            notes?.splice(0, notes.length, new Uint8Array([0, 0, 0, 16, 0, 0, 0, 0]));
            map?.set('threshold', 0);
          }
        }
    }
    for (const f of listOf(made.get('fFigures'))) {
      const text = f.get('fWholeText');
      if (f.name === 'ConnectorNameTextFigure') words(f, '');
      if (f.name === 'ParameterTextFigure' && typeof text === 'string') {
        const now = text.replace(/^Rem ?= ?on/m, 'Rem=off');
        f.set('fWholeText', now);
        f.set('fLineText', now.split('\n').at(-1) ?? '');
      }
    }
    parts.set(block.name, made);
  }
}
/** How a setting reaches the value of another block: one item for every kind of block that was seen */
const items = new Map<string, JavaObject>();
for (const stream of streams)
  for (const o of allItems(stream)) {
    const kind = o instanceof JavaObject && o.name === 'ParameterItem' ? objectOf(o.get('fParameterClass'))?.name : '';
    if (!kind || !(o instanceof JavaObject) || items.has(kind)) continue;
    const own = emptied(stream);
    own.known.set(o.get('fParameter') as object, null);
    items.set(kind, own.copy(o));
  }
// the count of a counter and the time that has passed: what differs from the item of a block MATH
const [example] = items.values();
for (const [name, more] of [
  ['CounterBlock', { fGetterSetterName: 'CurrentValue', fIdentifier: 'Cnt', fName: 'Counter', fLengthInVM: 4 }],
  ['OnDelayBlock', { fGetterSetterName: 'PassedTime', fIdentifier: 'Ta', fName: 'Current Time', fLengthInVM: 2 }],
] as const) {
  const parameter = listOf(objectOf(parts.get(name)?.get('fBlock'))?.get('fInConnectors'))
    .map((c) => objectOf(c.get('fParameter')))
    .find((p) => p);
  if (!example || !parameter || items.has(parameter.name)) continue;
  const item = example.copy();
  for (const [field, value] of Object.entries(more)) item.set(field, value);
  item.set('fMaxLength', 6);
  for (const f of ['fEditable', 'fEditableForVM']) item.set(f, name === 'CounterBlock');
  put(item, 'fParameterClass', new JavaObject(parameter.info, 'class'));
  items.set(parameter.name, item);
}

if (!line || !comment || pieces.length !== 2) throw new Error('no line or no comment to copy');

fill(objectOf(diagram.get('fBlockVector')), []);
for (const list of elementsOf(diagram.get('fBlockResource')))
  if (Array.isArray(list))
    setNumbers(
      list,
      (arrayOf(list)?.items ?? []).map(() => 0),
    );
fill(objectOf(drawing.get('fFigures')), []);
editTable(objectOf(at(drawing, 'fCommentManager', 'fHashtable')), (pairs) => pairs.clear());
editTable(objectOf(at(drawing, 'fInputNamesManager', 'fHashtable')), (pairs) => pairs.clear());
objectOf(drawing.get('fOptionProperties'))?.set('fLanguage', 'language.en_US');
diagram.get('fDrawingProperties') instanceof JavaObject &&
  (diagram.get('fDrawingProperties') as JavaObject).set('fCreator', '');

const bytes = writeJavaStream([head as Item, drawing, line, comment, ...pieces, ...parts.values(), ...items.values()]);
const small = deflateRawSync(bytes, { level: 9 });
writeFileSync(
  new URL('../src/files/logoParts.json', import.meta.url),
  `${JSON.stringify({ data: small.toString('base64') })}\n`,
);
console.log(
  `${parts.size} blocks, items ${[...items.keys()].join(' ')}, ${bytes.length} bytes, packed ${small.length}`,
);
console.log(
  'without an example:',
  Object.keys(LOGO_CLASSES)
    .filter((n) => !parts.has(n))
    .join(' '),
);
