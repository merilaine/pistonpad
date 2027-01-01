/* The page inside a window of its own. In the Windows application such a window cannot load anything from the address of
   the program, so the styles and the fonts go inside as text */

/** An empty page would have the old rules for sizes, and Firefox would throw its content away */
const PAGE = '<!doctype html><html><head><meta charset="utf-8"><title>PistonPad</title></head><body></body></html>';

const asText = (file: Blob): Promise<string> =>
  new Promise((done, fail) => {
    const reader = new FileReader();
    reader.onload = () => done(String(reader.result));
    reader.onerror = () => fail(reader.error);
    reader.readAsDataURL(file);
  });

/** Every file is read once. One that cannot be read keeps its address */
const files = new Map<string, Promise<string>>();
const inside = (address: string): Promise<string> => {
  const known = files.get(address);
  if (known) return known;
  const read = fetch(address)
    .then(async (r) => (r.ok ? asText(await r.blob()) : address))
    .catch(() => address);
  files.set(address, read);
  return read;
};

const ADDRESS = /url\((["']?)(.+?)\1\)/g;

const withFiles = async (rule: string, base: string): Promise<string> => {
  const places = [...rule.matchAll(ADDRESS)].filter((m) => !/^(data:|#)/.test(m[2] ?? ''));
  const texts = await Promise.all(places.map((m) => inside(new URL(m[2] ?? '', base).href)));
  return places.reduce((text, m, i) => text.replace(m[0], `url("${texts[i]}")`), rule);
};

/** All styles of the program as they are now */
const stylesText = async (): Promise<string> => {
  const rules = [...document.styleSheets].flatMap((sheet) =>
    [...sheet.cssRules].map((rule) => withFiles(rule.cssText, sheet.href ?? document.baseURI)),
  );
  return (await Promise.all(rules)).join('\n');
};

/** Writes the page and gives the place for a part of the program, already dressed */
export const writePage = async (win: Window): Promise<HTMLElement> => {
  const page = win.document;
  page.open();
  page.write(PAGE);
  page.close();
  page.documentElement.lang = document.documentElement.lang;
  const [style, body] = [page.createElement('style'), page.createElement('div')];
  const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  style.textContent = await stylesText();
  page.head.append(style);
  if (icon) {
    const copy = page.importNode(icon, true);
    copy.href = icon.href;
    page.head.append(copy);
  }
  page.body.append(body);
  return body;
};
