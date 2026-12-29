/* Makes a file small and turns it into letters, so that it can lie inside a circuit */

const through = async (bytes: Uint8Array, how: GenericTransformStream): Promise<Uint8Array> => {
  const stream = new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(how);
  return new Uint8Array(await new Response(stream).arrayBuffer());
};

export const pack = async (bytes: Uint8Array): Promise<string> => {
  const small = await through(bytes, new CompressionStream('deflate-raw'));
  let letters = '';
  for (let i = 0; i < small.length; i += 8192) letters += String.fromCharCode(...small.subarray(i, i + 8192));
  return btoa(letters);
};

export const unpack = async (data: string): Promise<Uint8Array> =>
  through(
    Uint8Array.from(atob(data), (c) => c.charCodeAt(0)),
    new DecompressionStream('deflate-raw'),
  );
