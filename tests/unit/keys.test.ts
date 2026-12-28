import { describe, expect, it } from 'vitest';
import { COMMANDS, comboOf, isFreeForUser, keysOf, usualOf, withKeys } from '../../src/ui/state/keys.ts';

const press = (code: string, key: string, more: Partial<KeyboardEvent> = {}): string | undefined =>
  comboOf({ code, key, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...more });

describe('shortcuts of the user', () => {
  it('are known by the place of the key: a Russian layout works too', () => {
    expect(press('KeyG', 'п', { ctrlKey: true, shiftKey: true })).toBe('Ctrl+Shift+G');
    expect(press('F2', 'F2')).toBe('F2');
    expect(press('ShiftLeft', 'Shift', { shiftKey: true })).toBeUndefined();
  });

  it('the new keys do the work, the old ones nothing', () => {
    const { keys, moved } = withKeys({}, 'L', 'K');
    expect(moved).toBeUndefined();
    expect([usualOf(keys, 'K'), usualOf(keys, 'L'), usualOf(keys, 'Shift+L'), usualOf(keys, 'W')]).toEqual([
      'L',
      undefined,
      undefined,
      'W',
    ]);
  });

  it('two commands change places when the keys are taken, and come back', () => {
    const { keys, moved } = withKeys({}, 'L', 'W');
    expect(moved?.name).toBe('toolWire');
    expect([keysOf(keys, 'L'), keysOf(keys, 'W')]).toEqual(['W', 'L']);
    expect([usualOf(keys, 'W'), usualOf(keys, 'L')]).toEqual(['L', 'W']);
    expect(withKeys(keys, 'L', 'L').keys).toEqual({});
  });

  it('keeps what the browser and the buttons of a circuit need', () => {
    expect(['Ctrl+W', 'Ctrl+C', 'Ctrl+T', '1', 'F5'].filter(isFreeForUser)).toEqual([]);
    expect(['K', 'Ctrl+K', 'Alt+S', 'F2'].every(isFreeForUser)).toBe(true);
    const usual = COMMANDS.flatMap((g) => g.list.map((c) => c.usual));
    expect(usual.every(isFreeForUser)).toBe(true);
    expect(new Set(usual).size).toBe(usual.length);
  });
});
