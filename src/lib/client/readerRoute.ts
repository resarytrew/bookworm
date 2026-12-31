export function readerRoute(isStatic: boolean, id: string, page?: number) {
  if (!id || id === "." || id === "..") throw new Error("Invalid book ID");
  const path = (isStatic ? "/read/?id=" : "/read/") + encodeURIComponent(id);
  if (page === undefined) return path;
  if (!Number.isSafeInteger(page) || page < 1) throw new Error("Invalid page");
  return path + "#page=" + encodeURIComponent(page);
}
