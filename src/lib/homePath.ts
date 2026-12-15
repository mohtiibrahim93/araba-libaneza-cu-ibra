/** The homepage for the reader's language: "/en" in English, "/" otherwise. */
export function homePathFor(lang: string): string {
  return lang === "en" ? "/en" : "/";
}

/** Both homepages render the same sections, so either counts as "home". */
export function isHomePath(pathname: string): boolean {
  const clean = pathname.replace(/\/+$/, "") || "/";
  return clean === "/" || clean === "/en";
}
