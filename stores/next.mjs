// Reads the data a Next.js page ships inside its own HTML (React "flight" rows).
export function flightRows(body) {
  const txt = [...body.matchAll(/self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g)].map((m) => JSON.parse('"' + m[1] + '"')).join('');
  const rows = new Map();
  for (const line of txt.split('\n')) {
    const m = line.match(/^([0-9a-f]+):([\[{"].*)$/);
    if (m) { try { rows.set(m[1], JSON.parse(m[2])); } catch { /* not a data row */ } }
  }
  return rows;
}

export function resolve(rows, v, depth = 0) {
  if (depth > 10) return v;
  if (typeof v === 'string') {
    const m = v.match(/^\$([0-9a-f]+)$/);
    return m && rows.has(m[1]) ? resolve(rows, rows.get(m[1]), depth + 1) : v;
  }
  if (Array.isArray(v)) return v.map((x) => resolve(rows, x, depth + 1));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, resolve(rows, x, depth + 1)]));
  return v;
}

export function findObject(rows, test, maxDepth = 14) {
  const walk = (o, d) => {
    if (!o || typeof o !== 'object' || d > maxDepth) return null;
    if (!Array.isArray(o) && test(o)) return o;
    for (const x of Object.values(o)) { const hit = walk(x, d + 1); if (hit) return hit; }
    return null;
  };
  for (const r of rows.values()) { const hit = walk(r, 0); if (hit) return hit; }
  return null;
}

export const jsonLd = (body) =>
  [...body.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)].flatMap((m) => { try { const j = JSON.parse(m[1]); return Array.isArray(j) ? j : [j]; } catch { return []; } });

export const sitemapLocs = (xml) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim().replace(/&amp;/g, '&'));
