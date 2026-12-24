import { MAX_PHOTO_EDGE_PX } from './media-rules.ts';

/** Target size for the phone-side JPEG re-encode: the long edge is at most 2048 px, never upscaled. */
export function fitWithin(width: number, height: number, maxEdge: number = MAX_PHOTO_EDGE_PX): { width: number; height: number } {
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}
