/** Upload limits and file checks. Spec: docs/security.md, "Uploads". */

export const PHOTO_TYPES = ['image/jpeg', 'image/png'] as const;
export const VIDEO_TYPES = ['video/mp4', 'video/quicktime'] as const;
export const ALLOWED_TYPES: readonly string[] = [...PHOTO_TYPES, ...VIDEO_TYPES];
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 100 * 1024 * 1024;
export const MAX_FILES_PER_JOB = 12;
export const TOKEN_TTL_MS = 10 * 60 * 1000;
export const MAX_PHOTO_EDGE_PX = 2048;

export const isVideoType = (type: string): boolean => (VIDEO_TYPES as readonly string[]).includes(type);
export const maxBytesFor = (type: string): number => (isVideoType(type) ? MAX_VIDEO_BYTES : MAX_PHOTO_BYTES);
export const extensionFor = (type: string): string =>
  ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'video/mp4': 'mp4', 'video/quicktime': 'mov' })[type] ?? 'bin';

/** What the first bytes say the file is; a declared type that differs is refused. */
export function sniffType(bytes: Uint8Array): string | null {
  const startsWith = (...b: number[]) => b.every((v, i) => bytes[i] === v);
  if (startsWith(0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (startsWith(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png';
  if (bytes.length >= 12 && String.fromCharCode(...bytes.subarray(4, 8)) === 'ftyp') {
    return String.fromCharCode(...bytes.subarray(8, 12)) === 'qt  ' ? 'video/quicktime' : 'video/mp4';
  }
  return null;
}

const ascii = (bytes: Uint8Array, start: number, end: number) => String.fromCharCode(...bytes.subarray(start, end));

/** Finds the byte range of the top-level moov box, or null. Only box headers are read, never the media data. */
function moovRange(bytes: Uint8Array): [number, number] | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let i = 0;
  while (i + 8 <= bytes.length) {
    let size = view.getUint32(i);
    const type = ascii(bytes, i + 4, i + 8);
    let header = 8;
    if (size === 1 && i + 16 <= bytes.length) {
      size = Number(view.getBigUint64(i + 8));
      header = 16;
    } else if (size === 0) size = bytes.length - i; // the last box runs to the end of the file
    if (size < header) return null;
    if (type === 'moov') return [i + header, Math.min(bytes.length, i + size)];
    i += size;
  }
  return null;
}

// No Buffer here: the phone's browser script imports this module for the size constants.
const KEYED_LOCATION = Uint8Array.from('com.apple.quicktime.location', (c) => c.charCodeAt(0));
const XYZ_ATOM = Uint8Array.of(0xa9, 0x78, 0x79, 0x7a);

function includesBytes(haystack: Uint8Array, needle: Uint8Array): boolean {
  for (let i = 0; i + needle.length <= haystack.length; i++) {
    if (needle.every((v, k) => haystack[i + k] === v)) return true;
  }
  return false;
}

/**
 * True when the file still carries location-bearing metadata: an Exif or XMP segment in a JPEG,
 * an eXIf chunk in a PNG, or in a video's moov box either the (c)xyz atom (Android and older
 * iPhone files) or Apple's keyed com.apple.quicktime.location.ISO6709 item. Photos are
 * re-encoded on the phone, which drops these; a server refusal means the client did not.
 */
export function carriesLocationMetadata(bytes: Uint8Array, type: string): boolean {
  if (type === 'image/jpeg') {
    let i = 2;
    while (i + 4 <= bytes.length && bytes[i] === 0xff) {
      const marker = bytes[i + 1]!;
      if (marker === 0xda) break; // start of scan: no more metadata segments
      const length = (bytes[i + 2]! << 8) | bytes[i + 3]!;
      if (marker === 0xe1) {
        const head = String.fromCharCode(...bytes.subarray(i + 4, i + 4 + 29));
        if (head.startsWith('Exif\0') || head.startsWith('http://ns.adobe.com/xap/1.0/')) return true;
      }
      i += 2 + length;
    }
    return false;
  }
  if (type === 'image/png') {
    let i = 8;
    while (i + 8 <= bytes.length) {
      const length = ((bytes[i]! << 24) | (bytes[i + 1]! << 16) | (bytes[i + 2]! << 8) | bytes[i + 3]!) >>> 0;
      const name = String.fromCharCode(...bytes.subarray(i + 4, i + 8));
      if (name === 'eXIf') return true;
      if (name === 'IDAT') break;
      i += length + 12;
    }
    return false;
  }
  // Compressed media data holds any byte pattern, so only the moov box is searched.
  const range = moovRange(bytes);
  if (!range) return false;
  const moov = bytes.subarray(range[0], range[1]);
  return includesBytes(moov, XYZ_ATOM) || includesBytes(moov, KEYED_LOCATION);
}
