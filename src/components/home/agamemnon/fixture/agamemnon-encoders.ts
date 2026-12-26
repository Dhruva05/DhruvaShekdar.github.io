/**
 * Deterministic, dependency-free encoders for the temporary fixture's tiny
 * textures and environment. Not used by application code. PNG data is stored
 * uncompressed (deflate "stored" blocks): bytes, not size, matter here.
 */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function adler32(bytes: Uint8Array): number {
  let a = 1;
  let b = 0;
  for (const byte of bytes) {
    a = (a + byte) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const output = new Uint8Array(parts.reduce((sum, part) => sum + part.byteLength, 0));
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.byteLength;
  }
  return output;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const body = concat([new TextEncoder().encode(type), data]);
  const output = new Uint8Array(12 + data.byteLength);
  const view = new DataView(output.buffer);
  view.setUint32(0, data.byteLength);
  output.set(body, 4);
  view.setUint32(8 + data.byteLength, crc32(body));
  return output;
}

/** RGBA8 PNG from `pixel(x, y)`, which returns four 0–255 channels. */
export function encodePng(width: number, height: number, pixel: (x: number, y: number) => readonly number[]): Uint8Array {
  const raw = new Uint8Array(height * (1 + width * 4));
  for (let y = 0; y < height; y += 1) {
    const row = y * (1 + width * 4);
    raw[row] = 0;
    for (let x = 0; x < width; x += 1) {
      const value = pixel(x, y);
      for (let channel = 0; channel < 4; channel += 1) raw[row + 1 + x * 4 + channel] = Math.max(0, Math.min(255, Math.round(value[channel])));
    }
  }
  const blocks: Uint8Array[] = [Uint8Array.of(0x78, 0x01)];
  for (let offset = 0; offset < raw.byteLength || offset === 0; offset += 65535) {
    const length = Math.min(65535, raw.byteLength - offset);
    const header = new Uint8Array(5);
    header[0] = offset + length >= raw.byteLength ? 1 : 0;
    new DataView(header.buffer).setUint16(1, length, true);
    new DataView(header.buffer).setUint16(3, ~length & 0xffff, true);
    blocks.push(header, raw.subarray(offset, offset + length));
  }
  const checksum = new Uint8Array(4);
  new DataView(checksum.buffer).setUint32(0, adler32(raw));
  blocks.push(checksum);
  const ihdr = new Uint8Array(13);
  const view = new DataView(ihdr.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  ihdr.set([8, 6, 0, 0, 0], 8);
  return concat([
    Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a),
    chunk("IHDR", ihdr),
    chunk("IDAT", concat(blocks)),
    chunk("IEND", new Uint8Array(0)),
  ]);
}

/** Shared-exponent RGBE for one linear colour, scaled as three.js decodes it (÷ 255). */
export function rgbeEncode(red: number, green: number, blue: number): [number, number, number, number] {
  const value = Math.max(red, green, blue);
  if (!(value > 1e-32)) return [0, 0, 0, 0];
  const exponent = Math.ceil(Math.log2(value) + 1e-9);
  const scale = 255 / 2 ** exponent;
  return [Math.min(255, Math.round(red * scale)), Math.min(255, Math.round(green * scale)), Math.min(255, Math.round(blue * scale)), exponent + 128];
}

/**
 * Flat (not run-length encoded) Radiance file, top row first. three.js reads a
 * scanline as flat unless it starts with the RLE marker 2, 2; the encoder
 * nudges a first pixel that would collide with it.
 */
export function encodeRgbe(width: number, height: number, radiance: (x: number, y: number) => readonly [number, number, number]): Uint8Array {
  const header = new TextEncoder().encode(`#?RADIANCE\n# Temporary Agamemnon fixture environment\nFORMAT=32-bit_rle_rgbe\n\n-Y ${height} +X ${width}\n`);
  const pixels = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const encoded = rgbeEncode(...radiance(x, y));
      if (x === 0 && encoded[0] === 2 && encoded[1] === 2 && encoded[2] < 128) encoded[0] = 3;
      pixels.set(encoded, (y * width + x) * 4);
    }
  }
  return concat([header, pixels]);
}
