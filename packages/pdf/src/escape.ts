/**
 * Escapes all Typst markup and scripting characters in untrusted user text
 * to strictly prevent template/code injection before compiling PDFs.
 */
export function escapeTypst(raw: string): string {
  return raw
    .replace(/\\/g, '\\\\')
    .replace(/#/g, '\\#')
    .replace(/\$/g, '\\$')
    .replace(/@/g, '\\@')
    .replace(/\*/g, '\\*')
    .replace(/_/g, '\\_')
    .replace(/`/g, '\\`')
    .replace(/</g, '\\<')
    .replace(/>/g, '\\>')
    .replace(/\[/g, '\\[')
    .replace(/\]/g, '\\]')
    .replace(/~/g, '\\~')
    .replace(/"/g, '\\"')
    .replace(/\r?\n/g, ' ');
}

export function sanitizeTypstUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (
      parsed.protocol !== 'http:' &&
      parsed.protocol !== 'https:' &&
      parsed.protocol !== 'mailto:'
    ) {
      return null;
    }
    return parsed.toString().replace(/"/g, '%22');
  } catch {
    return null;
  }
}
