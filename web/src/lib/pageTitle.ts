/** The page title shown in the top bar (the page's only h1) for a router path. */
export function pageTitle(pathname: string): string {
  if (pathname === "/" || pathname === "") {
    return "Patients";
  }
  const match = /^\/patients\/([^/]+)\/?$/.exec(pathname);
  if (match) {
    let id = match[1];
    try {
      id = decodeURIComponent(id);
    } catch {
      // Malformed escape sequence: show the raw text.
    }
    return `Patient ${id}`;
  }
  return "Page not found";
}
