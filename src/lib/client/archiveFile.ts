/** Streaming envelope. Header, encrypted library settings, then metadata followed by fixed-size file chunks.
 * Each record is length-prefixed and bound to its position. A new salt derives a fresh key per export.
 */
const utf8 = new TextEncoder();
const magic = utf8.encode("BOOKWORM02");
const deskMagic = utf8.encode("BOOKWORM03");
const legacyMagic = utf8.encode("BOOKWORM01");
const headerLength = magic.length + 16;
const maxMetadata = 64 * 1024 * 1024;
const legacyLimit = 120 * 1024 * 1024;
const maxRecord = 4 * 1024 * 1024;
type Bytes = Uint8Array<ArrayBuffer>;

async function derive(password: string, header: Bytes) {
  if (!password) throw new Error("Empty password");
  const base = await crypto.subtle.importKey("raw", utf8.encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({
    name: "PBKDF2", hash: "SHA-256", salt: header.slice(magic.length), iterations: 600000,
  }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

function parameters(header: Bytes, index: number) {
  const iv = new Uint8Array(12);
  new DataView(iv.buffer).setBigUint64(4, BigInt(index));
  return { name: "AES-GCM", iv, additionalData: header };
}

export async function archiveWriter(password: string, withDesk = false) {
  const header = new Uint8Array(headerLength);
  header.set(withDesk ? deskMagic : magic);
  crypto.getRandomValues(header.subarray(magic.length));
  const key = await derive(password, header);
  const parts: BlobPart[] = [header];
  let index = 0;
  const append = async (bytes: Bytes, limit = maxRecord) => {
    if (!bytes.length || bytes.length > limit) throw new Error("Invalid record length");
    const encrypted = await crypto.subtle.encrypt(parameters(header, index++), key, bytes);
    const length = new DataView(new ArrayBuffer(4));
    length.setUint32(0, encrypted.byteLength);
    parts.push(new Blob([length, encrypted]));
  };
  return {
    json: (value: unknown) => append(utf8.encode(JSON.stringify(value)), maxMetadata),
    append,
    finish: () => new Blob(parts, { type: "application/octet-stream" }),
  };
}

export async function archiveReader(file: Blob, password: string) {
  const header = new Uint8Array(await file.slice(0, headerLength).arrayBuffer());
  const legacy = legacyMagic.every((b, i) => b === header[i]);
  const withDesk = deskMagic.every((b, i) => b === header[i]);
  if (header.length !== headerLength || (!legacy && !withDesk && !magic.every((b, i) => b === header[i]))) throw new Error("Invalid archive");
  const key = await derive(password, header);
  // Open independent cursors for verification and restore. The Blob remains immutable.
  return () => {
    let offset = headerLength, index = 0;
    const read = async (limit = legacy ? legacyLimit : maxRecord) => {
      const length = new DataView(await file.slice(offset, offset + 4).arrayBuffer()).getUint32(0);
      offset += 4;
      if (length <= 16 || length > limit + 16 || offset + length > file.size) throw new Error("Invalid length");
      const ciphertext = await file.slice(offset, offset + length).arrayBuffer();
      offset += length;
      return new Uint8Array(await crypto.subtle.decrypt(parameters(header, index++), key, ciphertext));
    };
    return {
      withDesk,
      json: async () => JSON.parse(new TextDecoder("utf8", { fatal: true }).decode(await read(maxMetadata))),
      read,
      async *parts(size: number) {
        const step = legacy ? legacyLimit : maxRecord;
        if (legacy && size > step) throw new Error("Invalid legacy size");
        for (let offset = 0; offset < size; offset += step) {
          const expected = Math.min(step, size - offset);
          const part = await read(expected);
          if (part.length !== expected) throw new Error("Invalid chunk length");
          // Version 1 must be authenticated as a whole. Rechunk before
          // handing it to the fixed-stride encrypted device store.
          for (let start = 0; start < part.length; start += maxRecord) {
            yield part.subarray(start, start + maxRecord);
          }
        }
      },
      finish: () => { if (offset !== file.size) throw new Error("Trailing data"); },
    };
  };
}
