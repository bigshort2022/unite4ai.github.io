import { crc32, deflateSync, inflateSync } from 'node:zlib';

/** Synthetic stand-ins for customer media. Fully deterministic, so no real home media enters the repo. */

export type Point = readonly [number, number];

export interface WallImageTruth {
  width: number;
  height: number;
  /** Letter sheet corners in pixels, clockwise from top-left. */
  sheetCorners: [Point, Point, Point, Point];
  /** The sheet is 8.5 x 11 in portrait, so this many pixels make one inch. */
  pixelsPerInch: number;
  outlet: { x: number; y: number; width: number; height: number };
}

export interface WallImage {
  png: Uint8Array;
  truth: WallImageTruth;
}

export const WALL_COLOR = [201, 190, 172] as const;
export const SHEET_COLOR = [255, 255, 255] as const;
export const OUTLET_COLOR = [64, 64, 64] as const;

function chunk(type: string, data: Uint8Array): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
}

export function encodePng(width: number, height: number, rgb: Uint8Array): Uint8Array {
  const raw = Buffer.alloc((width * 3 + 1) * height);
  for (let y = 0; y < height; y++) {
    // Filter byte 0 (none) leads each scanline.
    Buffer.from(rgb.subarray(y * width * 3, (y + 1) * width * 3)).copy(raw, y * (width * 3 + 1) + 1);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8); // 8-bit RGB, no interlace
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Decodes only what encodePng writes: 8-bit RGB with filter 0. Lets tests read pixels back. */
export function decodePng(png: Uint8Array): { width: number; height: number; rgb: Uint8Array } {
  const buf = Buffer.from(png);
  let offset = 8;
  let width = 0;
  let height = 0;
  const idat: Buffer[] = [];
  while (offset < buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.toString('ascii', offset + 4, offset + 8);
    const data = buf.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
    } else if (type === 'IDAT') idat.push(data);
    offset += length + 12;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const rgb = new Uint8Array(width * height * 3);
  for (let y = 0; y < height; y++) {
    const row = y * (width * 3 + 1);
    if (raw[row] !== 0) throw new Error('Unsupported PNG filter');
    rgb.set(raw.subarray(row + 1, row + 1 + width * 3), y * width * 3);
  }
  return { width, height, rgb };
}

/** A flat wall with faint horizontal banding, a white letter sheet at known corners, and a dark outlet. */
export function generateWallImage(width = 1200, height = 900): WallImage {
  const pixelsPerInch = 40;
  const sheetW = Math.round(8.5 * pixelsPerInch);
  const sheetH = 11 * pixelsPerInch;
  const left = Math.round(width * 0.36);
  const top = Math.round(height * 0.25);
  const outlet = { x: Math.round(width * 0.75), y: Math.round(height * 0.78), width: 60, height: 90 };
  const rgb = new Uint8Array(width * height * 3);
  for (let y = 0; y < height; y++) {
    const band = (y % 40 < 2 ? -6 : 0);
    for (let x = 0; x < width; x++) {
      let color: readonly number[] = WALL_COLOR.map((c) => c + band);
      if (x >= left && x < left + sheetW && y >= top && y < top + sheetH) color = SHEET_COLOR;
      else if (x >= outlet.x && x < outlet.x + outlet.width && y >= outlet.y && y < outlet.y + outlet.height) color = OUTLET_COLOR;
      rgb.set(color, (y * width + x) * 3);
    }
  }
  const right = left + sheetW - 1;
  const bottom = top + sheetH - 1;
  return {
    png: encodePng(width, height, rgb),
    truth: {
      width,
      height,
      sheetCorners: [[left, top], [right, top], [right, bottom], [left, bottom]],
      pixelsPerInch,
      outlet,
    },
  };
}

export interface TestPatternVideo {
  /** Uncompressed YUV4MPEG2 (4:2:0). Convert to MP4 with ffmpeg where a test needs the upload type. */
  y4m: Uint8Array;
  width: number;
  height: number;
  frames: number;
  fps: number;
}

/** A gradient with a white bar that moves 8 px per frame, so every frame differs. */
export function generateTestPatternVideo(width = 320, height = 240, frames = 24, fps = 24): TestPatternVideo {
  const header = Buffer.from(`YUV4MPEG2 W${width} H${height} F${fps}:1 Ip A1:1 C420jpeg\n`, 'ascii');
  const marker = Buffer.from('FRAME\n', 'ascii');
  const chromaSize = (width / 2) * (height / 2);
  const parts: Buffer[] = [header];
  for (let f = 0; f < frames; f++) {
    const luma = Buffer.alloc(width * height);
    const barX = (f * 8) % width;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        luma[y * width + x] = x >= barX && x < barX + 16 ? 235 : 16 + Math.floor((x * 100) / width);
      }
    }
    parts.push(marker, luma, Buffer.alloc(chromaSize, 128), Buffer.alloc(chromaSize, 128));
  }
  return { y4m: Buffer.concat(parts), width, height, frames, fps };
}
