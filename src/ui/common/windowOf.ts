/** The window an element stands in: parts of the program can be in windows of their own */
export const windowOf = (element: Element): Window & typeof globalThis => element.ownerDocument.defaultView ?? window;
