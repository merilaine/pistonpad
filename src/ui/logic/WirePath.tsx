import { NUMBER_LINE_MM } from '../../circuit/logicDraw.ts';

/** A line of a program: one stroke for a signal, two for a number */
export const WirePath = ({
  d,
  isNumber,
  ink,
  width,
}: {
  readonly d: string;
  readonly isNumber: boolean;
  readonly ink: string;
  readonly width: number;
}) => (
  <>
    <path d={d} fill="none" stroke={ink} strokeWidth={isNumber ? NUMBER_LINE_MM : width} />
    {isNumber && <path d={d} fill="none" stroke="#ffffff" strokeWidth={NUMBER_LINE_MM / 3} />}
  </>
);
