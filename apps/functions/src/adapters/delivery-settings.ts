/** Secrets may be disabled with the non-empty placeholder `off`. */
export function isOff(setting: string): boolean {
  return setting === '' || setting.toLowerCase() === 'off';
}

/** A message's links must start at the configured secure app origin.
 * Reject embedded credentials, paths, query strings and fragments. */
export function messageOrigin(setting: string): string | null {
  const raw = setting.trim().replace(/\/+$/, '');
  if (!/^https:\/\/[a-z\d.-]+(?::\d+)?$/i.test(raw)) return null;
  try {
    return new URL(raw).origin;
  } catch {
    return null;
  }
}
