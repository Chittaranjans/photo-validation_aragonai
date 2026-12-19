/**
 * Reduces a client-supplied filename to a safe display label.
 * Path components, control characters and reserved symbols are stripped;
 * the value is only ever used as metadata, never for storage paths.
 */
export function sanitizeFilename(input: string | undefined | null): string {
  const base = (input ?? '').split(/[\\/]/).pop() ?? '';
  const cleaned = base
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f<>:"|?*]/g, '')
    .replace(/^\.+/, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.slice(0, 120) || 'image';
}
