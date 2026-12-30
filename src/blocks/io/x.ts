import { block, IN, ONE_PIN, tr } from '../kit.ts';

export const X = block({
  type: 'X',
  code: 'X',
  group: 'io',
  names: tr('Open output', 'Пустой выход', 'Vaba väljund'),
  hint: tr(
    'Closes an output that is not needed. It does nothing.',
    'Закрывает выход, который не нужен. Ничего не делает.',
    'Sulgeb väljundi, mida ei vajata. Ei tee midagi.',
  ),
  pins: ONE_PIN,
  out: 'none',
  mark: 'X',
  picture: { d: IN, mark: 'X' },
  isNameless: true,
  logo: { name: 'VirtualOutputBlock' },
});
