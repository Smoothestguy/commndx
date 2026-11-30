const VALID = new Set(["me.com", "mac.com", "mail.com", "ymail.com", "gmx.com", "att.net", "live.net", "aim.com", "msn.net", "email.com"]);
const COMMON = ["gmail.com", "yahoo.com", "hotmail.com", "outlook.com", "icloud.com", "aol.com", "live.com", "msn.com"];

function lev(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

/** Suggests a corrected address when the domain is within 2 edits of a common provider; null otherwise. */
export function suggestEmailFix(email: string): string | null {
  const v = email.trim().toLowerCase();
  const at = v.lastIndexOf("@");
  if (at < 1) return null;
  const domain = v.slice(at + 1);
  if (domain.length < 3 || COMMON.includes(domain) || VALID.has(domain)) return null;
  let best: string | null = null;
  let bestD = 3;
  for (const c of COMMON) {
    const dist = lev(domain, c);
    if (dist < bestD && (c.length > 7 || dist <= 1)) { bestD = dist; best = c; }
  }
  return best && bestD <= 2 ? `${v.slice(0, at)}@${best}` : null;
}
