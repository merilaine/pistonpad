/** The piece of Tauri the page uses */
interface Shell {
  readonly core: { readonly invoke: (command: string, given?: Readonly<Record<string, unknown>>) => Promise<unknown> };
  readonly event: { readonly listen: (name: string, heard: (e: { payload: unknown }) => void) => Promise<() => void> };
}

/** Only in the Windows application, see src-tauri/ */
export const shell = (globalThis as { __TAURI__?: Shell }).__TAURI__;
