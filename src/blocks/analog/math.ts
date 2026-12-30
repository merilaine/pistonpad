import { block, choice, EN, ONE, tr } from '../kit.ts';
import { operand, same } from '../numbers.ts';
import type { ParamDef, ParamId } from '../settings.ts';
import { type Words, wrapped } from '../words.ts';
import { type BlockWork, HIGHEST, LOWEST, whole } from '../work.ts';

const SIGN_CHOICES = ['+', '−', '×', '÷'].map((s) => tr(s, s, s));

const signOf = (id: ParamId, usual: number, n: number): ParamDef =>
  choice(id, usual, tr(`Sign ${n}`, `Знак ${n}`, `Märk ${n}`), SIGN_CHOICES);

const OPERATIONS: readonly ((a: number, b: number) => number)[] = [
  (a, b) => a + b,
  (a, b) => a - b,
  (a, b) => a * b,
  (a, b) => a / b,
];

type Op = (a: number, b: number) => number;

/** Where the brackets stand */
const ORDERS: readonly ((v: readonly [number, number, number, number], o: readonly [Op, Op, Op]) => number)[] = [
  ([a, b, c, d], [x, y, z]) => z(y(x(a, b), c), d),
  ([a, b, c, d], [x, y, z]) => y(x(a, b), z(c, d)),
  ([a, b, c, d], [x, y, z]) => z(x(a, y(b, c)), d),
  ([a, b, c, d], [x, y, z]) => x(a, z(y(b, c), d)),
  ([a, b, c, d], [x, y, z]) => x(a, y(b, z(c, d))),
];

const work = (): BlockWork => {
  let [out, byZero, tooGreat] = [0, false, false];
  return {
    step: ({ on, param }) => {
      if (!on('En')) {
        [byZero, tooGreat] = [false, false];
        if (param('hold') === 0) out = 0;
        return out;
      }
      byZero = false;
      const sign = (id: 'op1' | 'op2' | 'op3'): Op => {
        const work = OPERATIONS[param(id)] ?? ((a) => a);
        return (a, b) => {
          if (param(id) === 3 && b === 0) byZero = true;
          return work(a, b);
        };
      };
      const count = ORDERS[param('order')] ?? ORDERS[0];
      const result =
        count?.([param('V1'), param('V2'), param('V3'), param('V4')], [sign('op1'), sign('op2'), sign('op3')]) ?? 0;
      tooGreat = !byZero && (Math.round(result) > HIGHEST || Math.round(result) < LOWEST);
      out = byZero ? HIGHEST : whole(result);
      return out;
    },
    reading: () => out,
    fault: () => ({ byZero, tooGreat }),
  };
};

// ---- the formula under the block ----------------------------------------------------
interface Term {
  readonly text: string;
  /** Sign that joins the two halves, 0…3 for + − × ÷ */
  readonly sign?: number;
  readonly value?: number;
}
const SIGNS = ['+', '−', '×', '÷'];
/** Brackets only where the result would be another one without them */
const joined = (a: Term, sign: number, b: Term): Term => {
  if (b.value === (sign < 2 ? 0 : 1)) return a;
  if (a.value === 0 && sign === 0) return b;
  const isStrong = sign > 1;
  const left = isStrong && a.sign !== undefined && a.sign < 2 ? `(${a.text})` : a.text;
  const right = b.sign !== undefined && (b.sign < 2 ? sign > 0 : sign === 3) ? `(${b.text})` : b.text;
  return { text: `${left} ${SIGNS[sign] ?? ''} ${right}`, sign };
};
const formula = ({ own, value, isFrom }: Words): string => {
  const [v1, v2, v3, v4] = (['V1', 'V2', 'V3', 'V4'] as const).map((id): Term => {
    return isFrom(id) ? { text: own(id) } : { text: own(id), value: value(id) };
  });
  const [x, y, z] = [value('op1'), value('op2'), value('op3')];
  if (!v1 || !v2 || !v3 || !v4) return '';
  switch (value('order')) {
    case 1:
      return joined(joined(v1, x, v2), y, joined(v3, z, v4)).text;
    case 2:
      return joined(joined(v1, x, joined(v2, y, v3)), z, v4).text;
    case 3:
      return joined(v1, x, joined(joined(v2, y, v3), z, v4)).text;
    case 4:
      return joined(v1, x, joined(v2, y, joined(v3, z, v4))).text;
    default:
      return joined(joined(joined(v1, x, v2), y, v3), z, v4).text;
  }
};

export const MATH = block({
  type: 'MATH',
  code: 'MATH',
  group: 'analog',
  names: tr('Mathematic instruction', 'Арифме­тическая инструкция', 'Aritmeetika'),
  hint: tr(
    'Counts with four values while En is 1. A value is a number or comes from another block: choose it on the right. The result is rounded. Division by zero gives 32767.',
    'Считает с четырьмя значениями, пока на En 1. Значение это число или другой блок: выбери справа. Результат округляется. Деление на ноль даёт 32767.',
    'Arvutab nelja väärtusega, kuni En on 1. Väärtus on arv või tuleb teisest plokist: vali paremalt. Tulemus ümardatakse. Nulliga jagamine annab 32767.',
  ),
  pins: [EN],
  params: [
    operand('V1', 0),
    signOf('op1', 0, 1),
    operand('V2', 0),
    signOf('op2', 0, 2),
    operand('V3', 0),
    signOf('op3', 0, 3),
    operand('V4', 0),
    choice('order', 0, tr('What is counted first', 'Что считать сначала', 'Mida arvutada enne'), [
      same('[(V1 ∘ V2) ∘ V3] ∘ V4'),
      same('(V1 ∘ V2) ∘ (V3 ∘ V4)'),
      same('[V1 ∘ (V2 ∘ V3)] ∘ V4'),
      same('V1 ∘ [(V2 ∘ V3) ∘ V4]'),
      same('V1 ∘ [V2 ∘ (V3 ∘ V4)]'),
    ]),
    choice('hold', 0, tr('When En is 0', 'Когда на En 0', 'Kui En on 0'), [
      tr('Gives 0', 'Даёт 0', 'Annab 0'),
      tr('Holds the last value', 'Держит последнее значение', 'Hoiab viimast väärtust'),
    ]),
  ],
  out: 'number',
  mark: '+ −',
  markX: 34,
  picture: { d: ONE, mark: '+ =' },
  isSource: true,
  words: (w) => wrapped(formula(w)),
  work,
  logo: { name: 'AnalogMathsBlock', amounts: { fP1: 'V1', fP2: 'V2', fP3: 'V3', fP4: 'V4' } },
});
