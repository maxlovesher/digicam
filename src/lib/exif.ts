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

const OFFSET_TIME_ORIGINAL = 0x9011;

/** Adds the date taken to a JPEG that has no EXIF yet. Canvases don't write one, and gallery apps sort by it. */
export function withJpegDate(jpeg: Blob, ms: number): Blob {
  const d = new Date(ms);
  const two = (n: number) => String(n).padStart(2, '0');
  const date = `${d.getFullYear()}:${two(d.getMonth() + 1)}:${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}\0`;
  const east = -d.getTimezoneOffset();
  const zone = `${east < 0 ? '-' : '+'}${two(Math.floor(Math.abs(east) / 60))}:${two(Math.abs(east) % 60)}\0`;

  // Offsets below count from the TIFF header, which starts at byte 12 of what gets inserted.
  const v = new DataView(new ArrayBuffer(96));
  const base = 12;
  const text = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  const entry = (at: number, tag: number, type: number, count: number, value: number) => {
    v.setUint16(base + at, tag);
    v.setUint16(base + at + 2, type);
    v.setUint32(base + at + 4, count);
    v.setUint32(base + at + 8, value);
  };
  v.setUint16(0, 0xffd8);
  v.setUint16(2, 0xffe1);
  v.setUint16(4, 92); // everything after the marker
  text(6, 'Exif\0\0');
  text(base, 'MM\0*');
  v.setUint32(base + 4, 8);
  v.setUint16(base + 8, 1);
  entry(10, EXIF_IFD, 4, 1, 26);
  v.setUint16(base + 26, 2);
  entry(28, DATE_TIME_ORIGINAL, 2, date.length, 56);
  entry(40, OFFSET_TIME_ORIGINAL, 2, zone.length, 76);
  text(base + 56, date);
  text(base + 76, zone);
  return new Blob([v.buffer, jpeg.slice(2)], { type: jpeg.type });
}
