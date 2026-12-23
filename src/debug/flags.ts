/** Read a URL flag placed before the hash (…/?debug=1#/) or inside it (…/#/?debug=1). */
export function readFlag(name: string, href: string = window.location.href): string | null {
  const [beforeHash = '', ...rest] = href.split('#');
  for (const part of [beforeHash, rest.join('#')]) {
    const q = part.indexOf('?');
    if (q < 0) continue;
    const v = new URLSearchParams(part.slice(q + 1)).get(name);
    if (v !== null) return v;
  }
  return null;
}
