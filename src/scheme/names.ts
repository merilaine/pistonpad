import { findPart } from '../catalog/index.ts';
import type { PlacedPart, Scheme } from './types.ts';

/** First free name for a part: 1A1, 2A1… for "#A1", 1V1, 1V2… for "1V#" */
export const nextName = (parts: readonly PlacedPart[], type: string): string => {
  const code = findPart(type)?.code ?? '';
  if (!code) return '';
  if (code.startsWith('=')) {
    // a contact belongs to a relay: take the newest relay name, or the first one
    const pattern = new RegExp(`^${code.slice(1).replace('#', '\\d+')}$`);
    const relay = parts.filter((p) => findPart(p.type)?.code === code.slice(1) && pattern.test(p.name)).at(-1);
    return relay?.name ?? code.slice(1).replace('#', '1');
  }
  // contacts carry the name of their relay, so they do not take it away from the relay itself
  const used = new Set(parts.filter((p) => !findPart(p.type)?.code.startsWith('=')).map((p) => p.name));
  for (let i = 1; ; i++) {
    const name = code.replace('#', String(i));
    if (!used.has(name)) return name;
  }
};

const CONTACT = /^[1-8]$/;

/**
 * Contacts of one relay are numbered 13-14, 23-24, 31-32: the first digit counts the contacts,
 * the second one shows what the contact does.
 */
export const contactPrefix = (scheme: Scheme, part: PlacedPart): string => {
  const def = findPart(part.type);
  if (!def || !part.type.startsWith('el.') || !def.ports.every((p) => CONTACT.test(p.label))) return '';
  const same = scheme.parts
    .filter((p) => p.name === part.name && p.type.startsWith('el.'))
    .filter((p) => findPart(p.type)?.ports.every((q) => CONTACT.test(q.label)))
    .toSorted((p, q) => p.x - q.x || p.y - q.y || p.id.localeCompare(q.id));
  return String(same.findIndex((p) => p.id === part.id) + 1);
};
