/** Something that is broken inside a circuit although the drawing is right: for training */
export type Fault =
  /** A wire is broken, a tube is blocked */
  | { readonly kind: 'line'; readonly id: string }
  /** No contact at one terminal of an electrical part: a burnt coil, a dirty contact */
  | { readonly kind: 'terminal'; readonly id: string; readonly port: string }
  /** The body of a valve does not move */
  | { readonly kind: 'stuck'; readonly id: string };
