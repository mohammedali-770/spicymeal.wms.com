'use strict';
// Writes zip files: the wallet card (stampwallet.js, stored as it is) and the e-invoice archive (poszatca.js, compressed).
const zlib = require('node:zlib');

const CRC = Array.from({ length: 256 }, (_, i) => { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const UTF8 = 0x0800; // the names are UTF-8

/** files: [[name, Buffer], …]. deflate: compress each file. */
function zip(files, { deflate = false } = {}) {
  const parts = [], list = [];
  let offset = 0;
  for (const [name, data] of files) {
    const n = Buffer.from(name), crc = crc32(data), body = deflate ? zlib.deflateRawSync(data) : data, method = deflate ? 8 : 0, h = Buffer.alloc(30), d = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(UTF8, 6); h.writeUInt16LE(method, 8); h.writeUInt16LE(0x21, 12); h.writeUInt32LE(crc, 14);
    h.writeUInt32LE(body.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26);
    d.writeUInt32LE(0x02014b50, 0); d.writeUInt16LE(20, 4); d.writeUInt16LE(20, 6); d.writeUInt16LE(UTF8, 8); d.writeUInt16LE(method, 10); d.writeUInt16LE(0x21, 14); d.writeUInt32LE(crc, 16);
    d.writeUInt32LE(body.length, 20); d.writeUInt32LE(data.length, 24); d.writeUInt16LE(n.length, 28); d.writeUInt32LE(offset, 42);
    parts.push(h, n, body); list.push(d, n); offset += 30 + n.length + body.length;
  }
  const dir = Buffer.concat(list), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(dir.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, dir, end]);
}

module.exports = { zip };
