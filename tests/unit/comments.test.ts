import { produce } from 'immer';
import { describe, expect, it } from 'vitest';
import {
  commentBox,
  commentItems,
  commentRows,
  placeAtBlock,
  placeAtPart,
  setComment,
} from '../../src/circuit/comments.ts';
import { drawCircuit } from '../../src/circuit/draw.ts';
import { linePoints, moveItems } from '../../src/circuit/edit.ts';
import { blockBox } from '../../src/circuit/logic.ts';
import { partBox } from '../../src/circuit/parts.ts';
import { segmentsOf } from '../../src/circuit/route.ts';
import type { Circuit } from '../../src/circuit/types.ts';
import { readText, writeCircuit } from '../../src/files/pstn.ts';
import { boxesTouch, boxOf } from '../../src/geometry.ts';
import { examples } from '../../src/study/examples.ts';

const example = (id: string): Circuit => {
  const found = examples().find((e) => e.id === id)?.circuit;
  if (!found) throw new Error(id);
  return found;
};
const WORDS = 'Clamps the part while the press is working';

describe('comments', () => {
  it('go on in the next row, and keep the rows of the user', () => {
    expect(commentRows(WORDS)).toEqual(['Clamps the part while the press', 'is working']);
    expect(commentRows('one\ntwo')).toEqual(['one', 'two']);
  });

  it('are written clear of parts and lines, and move with their part', () => {
    const circuit = example('self-holding-relay');
    for (const part of circuit.parts) {
      const at = placeAtPart(circuit, part, WORDS);
      const box = commentBox({ ...part, comment: { text: WORDS, at } });
      if (!box) throw new Error();
      expect(circuit.parts.filter((p) => boxesTouch(partBox(p), box)).map((p) => p.name)).toEqual([]);
      const lines = circuit.lines.flatMap((l) => segmentsOf(linePoints(circuit, l)).map(([a, b]) => boxOf([a, b])));
      expect(lines.filter((l) => boxesTouch(l, box))).toEqual([]);
    }
    const id = circuit.parts[0]?.id ?? '';
    const moved = produce(circuit, (s) => {
      const part = s.parts[0];
      if (part) part.comment = { text: 'x', at: { x: 5, y: 5 } };
      moveItems(s, new Set([id]), 10, 0);
    });
    const [was, now] = [circuit.parts[0], moved.parts[0]];
    expect(commentItems(now ?? { x: 0, y: 0 })[0]?.x).toBe((was?.x ?? 0) + 15);
  });

  it('of a block stand clear of the other blocks', () => {
    const program = example('logic-module').parts.find((p) => p.program)?.program;
    if (!program) throw new Error();
    for (const b of program.blocks) {
      const box = commentBox({ ...b, comment: { text: WORDS, at: placeAtBlock(program, b, WORDS) } });
      expect(program.blocks.filter((q) => box && boxesTouch(blockBox(q), box))).toEqual([]);
    }
  });

  it('are saved and drawn, an empty one is taken away', () => {
    const circuit = produce(example('logic-module'), (s) => {
      const [part] = s.parts;
      const block = s.parts.find((p) => p.program)?.program?.blocks[0];
      if (part) part.comment = { text: WORDS, at: { x: 0, y: 20 } };
      if (block) setComment(block, 'Start');
    });
    const back = readText(writeCircuit(circuit));
    expect(back.ok && back.circuits[0]?.parts.map((p) => [p.comment, p.program?.blocks[0]?.comment])).toEqual(
      circuit.parts.map((p) => [p.comment, p.program?.blocks[0]?.comment]),
    );
    const o = { lang: 'en', names: true, portLabels: true, paths: true, tables: true, frame: true } as const;
    const words = drawCircuit(circuit, { ...o, today: new Date() }).flatMap((i) => (i.kind === 'text' ? [i.text] : []));
    expect(words).toContain('Clamps the part while the press');
    const empty = produce(circuit, (s) => {
      if (s.parts[0]) setComment(s.parts[0], '  ');
    });
    expect(empty.parts[0]).not.toHaveProperty('comment');
  });
});
