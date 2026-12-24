/** Private media storage (Vercel Private Blob in production). Reads are never public. */
export interface StoredObject {
  bytes: Uint8Array<ArrayBuffer>;
  contentType: string;
}

export interface StorageAdapter {
  put(path: string, bytes: Uint8Array, contentType: string): Promise<void>;
  /** Returns null for a missing or deleted object, which routes answer as 404. */
  get(path: string): Promise<StoredObject | null>;
  delete(path: string): Promise<void>;
  list(prefix: string): Promise<string[]>;
}

export class FakeStorage implements StorageAdapter {
  readonly #objects = new Map<string, StoredObject>();

  async put(path: string, bytes: Uint8Array, contentType: string): Promise<void> {
    this.#objects.set(path, { bytes: bytes.slice(), contentType });
  }

  async get(path: string): Promise<StoredObject | null> {
    const found = this.#objects.get(path);
    return found ? { bytes: found.bytes.slice(), contentType: found.contentType } : null;
  }

  async delete(path: string): Promise<void> {
    this.#objects.delete(path);
  }

  async list(prefix: string): Promise<string[]> {
    return [...this.#objects.keys()].filter((p) => p.startsWith(prefix)).sort();
  }
}
