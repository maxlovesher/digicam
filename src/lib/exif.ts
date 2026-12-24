/** EXIF keeps dates as "YYYY:MM:DD HH:MM:SS" with no time zone, so read them as local time. */
function parseExifDate(s: string): number | null {
  const m = /^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/.exec(s);
  if (!m || m[1] === '0000') return null;
  const [y, mo, d, h, mi, sec] = m.slice(1).map(Number);
  return new Date(y, mo - 1, d, h, mi, sec).getTime();
}

const EXIF_IFD = 0x8769;
const DATE_TIME_ORIGINAL = 0x9003;

function dateFromTiff(v: DataView, base: number): number | null {
  const little = v.getUint16(base) === 0x4949;
  const u16 = (o: number) => v.getUint16(base + o, little);
  const u32 = (o: number) => v.getUint32(base + o, little);
  /** Offset of a tag's 12-byte entry inside the directory at `ifd`, or -1. */
  const entry = (ifd: number, tag: number) => {
    const n = u16(ifd);
    for (let i = 0; i < n; i++) if (u16(ifd + 2 + i * 12) === tag) return ifd + 2 + i * 12;
    return -1;
  };
  const pointer = entry(u32(4), EXIF_IFD);
  if (pointer < 0) return null;
  const taken = entry(u32(pointer + 8), DATE_TIME_ORIGINAL);
  if (taken < 0) return null;
  const at = u32(taken + 8);
  let text = '';
  for (let i = 0; i < 19; i++) text += String.fromCharCode(v.getUint8(base + at + i));
  return parseExifDate(text);
}

/** Reads when a JPEG was taken, or null if it doesn't say. */
export function readJpegDate(buf: ArrayBuffer): number | null {
  const v = new DataView(buf);
  try {
    if (v.getUint16(0) !== 0xffd8) return null;
    let p = 2;
    for (;;) {
      const marker = v.getUint16(p);
      if (marker >> 8 !== 0xff || marker === 0xffda) return null; // not a segment, or the picture itself starts
      if (marker === 0xffe1 && v.getUint32(p + 4) === 0x45786966) return dateFromTiff(v, p + 10);
      p += 2 + v.getUint16(p + 2);
    }
  } catch {
    return null; // ran off the end: damaged or cut short
  }
}

/** The date for the stamp: when the photo was taken if the file says so, otherwise the file's own date. */
export async function takenDate(file: File): Promise<number> {
  // EXIF sits at the start of the file, in a segment of at most 64 KB.
  const head = await file.slice(0, 256 * 1024).arrayBuffer().catch(() => null);
  return (head && readJpegDate(head)) ?? file.lastModified;
}
