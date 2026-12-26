/** Gives a file to the user. The browser asks where to put it, or puts it into Downloads */
export const download = (data: BlobPart, name: string, type: string): void => {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
};
