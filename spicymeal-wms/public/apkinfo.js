'use strict';
/* Reads what an Android install file (.apk) says about itself, in the browser and without loading the whole file:
   its package, version, build number, and whether it may install updates. An .apk is a zip; AndroidManifest.xml in it
   is Android's binary XML: a list of texts, a list of attribute numbers, and the elements. Used by Menu Screens > TV app. */
const ApkInfo = (() => {
  const NOT_APK = 'This is not an Android install file (.apk)';
  const fail = (m = NOT_APK) => { throw new Error(m); };
  const VERSION_CODE = 0x0101021b, VERSION_NAME = 0x0101021c, NAME = 0x01010003; // Android's fixed numbers for these attributes
  const read = async (file, from, to) => new DataView(await file.slice(Math.max(0, from), to).arrayBuffer());

  async function manifestOf(file) {
    const tail = await read(file, file.size - 66000, file.size);
    let end = -1;
    for (let i = tail.byteLength - 22; i >= 0; i -= 1) if (tail.getUint32(i, true) === 0x06054b50) { end = i; break; }
    if (end < 0) fail();
    const count = tail.getUint16(end + 10, true), size = tail.getUint32(end + 12, true), at = tail.getUint32(end + 16, true);
    const dir = await read(file, at, at + size), dec = new TextDecoder();
    for (let i = 0, p = 0; i < count && p + 46 <= dir.byteLength; i += 1) {
      if (dir.getUint32(p, true) !== 0x02014b50) break;
      const n = dir.getUint16(p + 28, true);
      if (dec.decode(new Uint8Array(dir.buffer, dir.byteOffset + p + 46, n)) === 'AndroidManifest.xml') {
        const method = dir.getUint16(p + 10, true), packed = dir.getUint32(p + 20, true), whole = dir.getUint32(p + 24, true), local = dir.getUint32(p + 42, true);
        if (whole > 8e6 || (method !== 0 && method !== 8)) fail();
        const head = await read(file, local, local + 30);
        const from = local + 30 + head.getUint16(26, true) + head.getUint16(28, true), body = file.slice(from, from + packed);
        if (method === 0) return new DataView(await body.arrayBuffer());
        if (typeof DecompressionStream === 'undefined') fail('This browser is too old to open the file. Try a newer one.');
        return new DataView(await new Response(body.stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
      }
      p += 46 + n + dir.getUint16(p + 30, true) + dir.getUint16(p + 32, true);
    }
    return fail();
  }

  function strings(v, at) {
    const count = v.getUint32(at + 8, true), utf8 = !!(v.getUint32(at + 16, true) & 0x100), from = at + v.getUint32(at + 20, true), first = at + v.getUint16(at + 2, true);
    const out = [], bytes = (p, n) => new Uint8Array(v.buffer, v.byteOffset + p, n);
    for (let i = 0; i < count; i += 1) {
      let p = from + v.getUint32(first + i * 4, true), n;
      if (utf8) {
        p += v.getUint8(p) & 0x80 ? 2 : 1;   // how many letters, not needed
        n = v.getUint8(p); p += 1;
        if (n & 0x80) { n = ((n & 0x7f) << 8) | v.getUint8(p); p += 1; }
        out.push(new TextDecoder().decode(bytes(p, n)));
      } else {
        n = v.getUint16(p, true); p += 2;
        if (n & 0x8000) { n = ((n & 0x7fff) << 16) | v.getUint16(p, true); p += 2; }
        out.push(new TextDecoder('utf-16le').decode(bytes(p, n * 2)));
      }
    }
    return out;
  }

  function parse(v) {
    if (v.byteLength < 8 || v.getUint16(0, true) !== 0x0003) fail();
    const info = { package: null, version: null, code: null, permissions: [] };
    let words = [], ids = [];
    for (let p = v.getUint16(2, true); p + 8 <= v.byteLength;) {
      const type = v.getUint16(p, true), head = v.getUint16(p + 2, true), size = v.getUint32(p + 4, true);
      if (size < 8) fail();
      if (type === 0x0001) words = strings(v, p);
      else if (type === 0x0180) ids = Array.from({ length: (size - head) / 4 }, (_, i) => v.getUint32(p + head + i * 4, true));
      else if (type === 0x0102) {
        const e = p + head, tag = words[v.getUint32(e + 4, true)];
        const start = e + v.getUint16(e + 8, true), step = v.getUint16(e + 10, true), n = v.getUint16(e + 12, true);
        if (tag === 'manifest' || tag === 'uses-permission') {
          for (let i = 0; i < n; i += 1) {
            const a = start + i * step, name = v.getUint32(a + 4, true), kind = v.getUint8(a + 15), data = v.getUint32(a + 16, true);
            const text = kind === 3 ? words[data] ?? null : null;
            if (tag === 'uses-permission') { if (ids[name] === NAME && text) info.permissions.push(text); }
            else if (ids[name] === VERSION_CODE) info.code = data;
            else if (ids[name] === VERSION_NAME) info.version = text;
            else if (words[name] === 'package') info.package = text;
          }
        }
      }
      p += size;
    }
    if (!info.package || !info.code) fail();
    return { package: info.package, version: info.version, code: info.code, updates: info.permissions.includes('android.permission.REQUEST_INSTALL_PACKAGES') };
  }

  return { read: async (file) => { try { return parse(await manifestOf(file)); } catch (e) { throw e instanceof RangeError ? new Error(NOT_APK) : e; } } };
})();
