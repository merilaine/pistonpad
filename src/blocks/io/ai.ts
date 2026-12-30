import { block, OUT, tr } from '../kit.ts';

export const AI = block({
  type: 'AI',
  code: 'AI',
  group: 'io',
  names: tr('Analog input', 'Аналоговый вход', 'Analoogsisend'),
  hint: tr(
    'Voltage at the terminal as a number: 0 V is 0, 10 V is 1000. A sensor of 0–10 V comes here.',
    'Напряжение на клемме как число: 0 В это 0, 10 В это 1000. Сюда подключают датчик 0–10 В.',
    'Pinge klemmil arvuna: 0 V on 0, 10 V on 1000. Siia ühendatakse andur 0–10 V.',
  ),
  out: 'number',
  picture: { d: OUT, mark: 'AI' },
  logo: { name: 'AnalogInputBlock' },
});
