import { createHash } from 'node:crypto';

const TRACKING_PARAM_PREFIXES = ['utm_'];
const TRACKING_PARAM_EXACT = new Set([
  'trk',
  'trkinfo',
  'refid',
  'gh_src',
  'fbclid',
  'gclid',
  'mc_cid',
  'mc_eid',
  'si',
  'source',
  'ref',
  'currentjobid',
]);

/**
 * Normalizes a clipped job URL by stripping tracking query parameters,
 * hash fragments, and trailing slashes.
 */
export function canonicalizeJdUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl || !rawUrl.trim()) return null;
  try {
    const parsed = new URL(rawUrl.trim());
    parsed.hash = '';
    const kept = new URLSearchParams();
    const entries = Array.from(parsed.searchParams.entries()).sort(([a], [b]) =>
      a.localeCompare(b),
    );
    for (const [k, v] of entries) {
      const lower = k.toLowerCase();
      if (
        TRACKING_PARAM_EXACT.has(lower) ||
        TRACKING_PARAM_PREFIXES.some((prefix) => lower.startsWith(prefix))
      ) {
        continue;
      }
      kept.append(k, v);
    }
    parsed.search = kept.toString();
    const pathname = parsed.pathname.replace(/\/+$/, '') || '/';
    parsed.pathname = pathname;
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Strips whitespace/punctuation variance and produces a deterministic SHA-256
 * hash for canonical JD deduplication across users.
 */
export function computeJdContentHash(jdText: string): string {
  const normalized = jdText
    .toLowerCase()
    .replace(/\r\n/g, '\n')
    .replace(/[^a-z0-9+#.\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return createHash('sha256').update(normalized).digest('hex');
}

export function normalizeCompanyName(company: string): string {
  return company
    .trim()
    .toLowerCase()
    .replace(/\b(inc|llc|ltd|corp|corporation|technologies|pvt)\b\.?/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeRoleTitle(role: string): string {
  return role.trim().toLowerCase().replace(/\s+/g, ' ');
}
