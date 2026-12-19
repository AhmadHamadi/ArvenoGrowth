import { inflateSync } from 'node:zlib';
import { HttpError } from './http.js';

const MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/**
 * Accepts a canvas PNG data URL and returns its bytes. It is fully decoded here so that a
 * blank or broken image is refused at signing time instead of breaking the PDF later.
 */
export function readSignature(dataUrl, missing = 'Draw your signature before signing.') {
  const match = /^data:image\/png;base64,([A-Za-z0-9+/]+=*)$/.exec(String(dataUrl || ''));
  if (!match) throw new HttpError(400, missing);
  const bytes = Buffer.from(match[1], 'base64');
  const bad = () => new HttpError(400, 'That signature image could not be read. Please try again.');
  if (bytes.length > 700_000) throw new HttpError(400, 'That signature image is too large.');
  if (bytes.length < 60 || !bytes.subarray(0, 8).equals(MAGIC)) throw bad();

  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  const channels = { 2: 3, 6: 4 }[bytes[25]];
  if (bytes[24] !== 8 || !channels || bytes[28] !== 0 || !width || !height || width > 2400 || height > 1200) throw bad();

  const idat = [];
  let ended = false;
  for (let at = 8; at + 12 <= bytes.length;) {
    const size = bytes.readUInt32BE(at);
    const type = bytes.toString('latin1', at + 4, at + 8);
    if (at + 12 + size > bytes.length) throw bad();
    if (type === 'IDAT') idat.push(bytes.subarray(at + 8, at + 8 + size));
    if (type === 'IEND') { ended = true; break; }
    at += 12 + size;
  }
  const stride = width * channels + 1;
  let raw;
  try { raw = inflateSync(Buffer.concat(idat), { maxOutputLength: stride * height }); } catch { throw bad(); }
  if (!ended || raw.length !== stride * height) throw bad();

  // A blank canvas filters to all zeros (apart from the per-row filter byte).
  let marks = 0;
  for (let i = 0; i < raw.length; i++) if (i % stride && raw[i]) marks++;
  if (marks < 40) throw new HttpError(400, missing);
  return bytes;
}
