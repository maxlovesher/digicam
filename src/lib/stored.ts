/** The app was called "fiilter" before it was DiGICam, and visitors' saved work is still filed under that name. */
const OLD = 'fiilter.';
const NEW = 'digicam.';

/** Reads `digicam.<name>`. The first time, moves what was saved under the old name there. */
export function readStored(storage: Storage, key: string): string | null {
  const value = storage.getItem(key);
  if (value !== null) return value;
  const oldKey = key.replace(NEW, OLD);
  const old = storage.getItem(oldKey);
  if (old === null) return null;
  // Remove before writing: LUTs can take over half of the space allowed, so two copies might not fit.
  storage.removeItem(oldKey);
  try {
    storage.setItem(key, old);
  } catch {
    storage.setItem(oldKey, old);
  }
  return old;
}
