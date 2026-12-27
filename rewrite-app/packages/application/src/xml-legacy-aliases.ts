// Both IQB releases use libxml. Some labels are absent from WHATWG and
// some name a smaller repertoire than the corresponding ICU decoder.
const decoderNames = new Map([
  ["cp932", "windows-31j"],
  ["cp936", "gbk"],
  ["cp950", "big5"],
  ["latin9", "iso-8859-15"],
  ["latin7", "iso-8859-13"],
  ["iso-ir-203", "iso-8859-15"],
  ["macroman", "macintosh"],
  ["big-5", "big5"],
  ["big5", "big5"],
  ["ms-ansi", "windows-1252"],
  ["windows-1252", "windows-1252"],
  ["cp1252", "windows-1252"],
  ["eucjp", "euc-jp"],
  ["euc-jp", "euc-jp"]
]);

export const isLegacyXmlEncodingAlias = (name: string): boolean => decoderNames.has(name);

type MappingRange = readonly [firstCode: number, lastCode: number, firstCodePoint: number | null];

// Only the differences measured against libxml are listed. Null marks an
// unsupported sequence. A range advances through valid trail bytes only.
const cp936: readonly MappingRange[] = [
  [0x00ff, 0x00ff, 0xf8f5],
  [0xa2e3, 0xa2e3, 0xe76c],
  [0xa3a0, 0xa3a0, 0xe5e5],
  [0xa6d9, 0xa6df, 0xe78d],
  [0xa6ec, 0xa6ed, 0xe794],
  [0xa6f3, 0xa6f3, 0xe796],
  [0xa8bc, 0xa8bc, 0xe7c7],
  [0xa8bf, 0xa8bf, 0xe7c8],
  [0xa989, 0xa995, 0xe7e7],
  [0xfe50, 0xfe50, 0xe815],
  [0xfe54, 0xfe6b, 0xe819],
  [0xfe6d, 0xfe75, 0xe832],
  [0xfe77, 0xfe90, 0xe83c],
  [0xfe92, 0xfea0, 0xe856]
];

const cp950: readonly MappingRange[] = [
  [0x007f, 0x0080, null],
  [0x00ff, 0x00ff, null],
  [0xa155, 0xa155, 0xfe31],
  [0xa156, 0xa156, 0x2014],
  [0xa157, 0xa157, 0xfe32],
  [0xa158, 0xa158, 0xfe58],
  [0xa1c2, 0xa1c2, 0x203e],
  [0xa1e3, 0xa1e3, 0x223c],
  [0xa1fd, 0xa1fd, 0xff5c],
  [0xa3c0, 0xa3df, 0x2400],
  [0xa3e0, 0xa3e0, 0x2421],
  [0xa3e1, 0xa3e1, null],
  [0xc255, 0xc255, 0x5f5e],
  [0xc6a1, 0xc6aa, 0x2460],
  [0xc6ab, 0xc6b4, 0x2474],
  [0xc6b5, 0xc6be, 0x2170],
  [0xc6bf, 0xc6bf, 0x4e36],
  [0xc6c0, 0xc6c0, 0x4e3f],
  [0xc6c1, 0xc6c1, 0x4e85],
  [0xc6c2, 0xc6c2, 0x4ea0],
  [0xc6c3, 0xc6c3, 0x5182],
  [0xc6c4, 0xc6c4, 0x5196],
  [0xc6c5, 0xc6c5, 0x51ab],
  [0xc6c6, 0xc6c6, 0x52f9],
  [0xc6c7, 0xc6c7, 0x5338],
  [0xc6c8, 0xc6c8, 0x5369],
  [0xc6c9, 0xc6c9, 0x53b6],
  [0xc6ca, 0xc6ca, 0x590a],
  [0xc6cb, 0xc6cb, 0x5b80],
  [0xc6cc, 0xc6cc, 0x5ddb],
  [0xc6cd, 0xc6cd, 0x5e7a],
  [0xc6ce, 0xc6ce, 0x5e7f],
  [0xc6cf, 0xc6cf, 0x5ef4],
  [0xc6d0, 0xc6d0, 0x5f50],
  [0xc6d1, 0xc6d1, 0x5f61],
  [0xc6d2, 0xc6d2, 0x6534],
  [0xc6d3, 0xc6d3, 0x65e0],
  [0xc6d4, 0xc6d4, 0x7592],
  [0xc6d5, 0xc6d5, 0x7676],
  [0xc6d6, 0xc6d6, 0x8fb5],
  [0xc6d7, 0xc6d7, 0x96b6],
  [0xc6d8, 0xc6d8, 0x00a8],
  [0xc6d9, 0xc6d9, 0xff3e],
  [0xc6da, 0xc6db, 0x30fd],
  [0xc6dc, 0xc6dd, 0x309d],
  [0xc6de, 0xc6de, 0x02ba],
  [0xc6df, 0xc6df, 0xf83e],
  [0xc6e0, 0xc6e2, 0x3005],
  [0xc6e3, 0xc6e3, 0x30fc],
  [0xc6e4, 0xc6e4, 0xff3b],
  [0xc6e5, 0xc6e5, 0xff3d],
  [0xc6e6, 0xc6e6, 0x273d],
  [0xc6e7, 0xc77a, 0x3041],
  [0xc77b, 0xc7f2, 0x30a1],
  [0xc7f3, 0xc7f8, 0x0410],
  [0xc7f9, 0xc7f9, 0x0401],
  [0xc7fa, 0xc85a, 0x0416],
  [0xc85b, 0xc85b, 0x0451],
  [0xc85c, 0xc875, 0x0436],
  [0xc876, 0xc876, 0x21e7],
  [0xc877, 0xc878, 0x21b8],
  [0xc879, 0xc8cc, null],
  [0xc8cd, 0xc8cd, 0xffe2],
  [0xc8ce, 0xc8ce, 0xffe4],
  [0xc8cf, 0xc8cf, 0xff07],
  [0xc8d0, 0xc8d0, 0xff02],
  [0xc8d1, 0xc8d1, 0x3231],
  [0xc8d2, 0xc8d2, 0x2116],
  [0xc8d3, 0xc8d3, 0x2121],
  [0xc8d4, 0xc8fe, null],
  [0xf9d6, 0xf9fe, 0xf813]
];

const validTrail = (byte: number, big5: boolean): boolean =>
  byte >= 0x40 && byte <= 0xfe && byte !== 0x7f && (!big5 || byte <= 0x7e || byte >= 0xa1);

const expandMappings = (ranges: readonly MappingRange[], big5: boolean): ReadonlyMap<number, string | null> => {
  const result = new Map<number, string | null>();
  for (const [first, last, firstCodePoint] of ranges) {
    let codePoint = firstCodePoint;
    for (let code = first; code <= last; code += 1) {
      if (code > 0xff && !validTrail(code & 0xff, big5)) continue;
      result.set(code, codePoint === null ? null : String.fromCodePoint(codePoint));
      if (codePoint !== null) codePoint += 1;
    }
  }
  return result;
};

const aliasedMappings = new Map([
  ["cp936", expandMappings(cp936, false)],
  ["cp950", expandMappings(cp950, true)]
]);

const isOriginalBig5 = (bytes: Buffer): boolean => {
  for (let i = 0; i < bytes.length; i++) {
    const lead = bytes[i];
    if (lead <= 0x80) continue;
    if (lead < 0xa1 || lead > 0xf9 || i + 1 === bytes.length) return false;
    const tail = bytes[++i];
    if (!validTrail(tail, true) || (lead === 0xa3 && tail >= 0xc0 && tail !== 0xe1)) return false;
  }
  return true;
};

// Keep the two-byte wave dash distinct from the full-width tilde in
// JIS X 0212 (8F A2 B7). Replacing characters after decoding loses this.
const jisSymbols = new Map([
  [0xa1c1, "〜"], [0xa1c2, "‖"], [0xa1dd, "−"],
  [0xa1f1, "¢"], [0xa1f2, "£"], [0xa2cc, "¬"]
]);

const decodeOriginalEucJp = (bytes: Buffer, decoder: TextDecoder): string | null => {
  let start = 0;
  let text = "";
  for (let i = 0; i < bytes.length; i++) {
    const lead = bytes[i];
    if (lead < 0xa0 && lead !== 0x8e && lead !== 0x8f) continue;
    if (i + 1 === bytes.length) return null;
    const second = bytes[i + 1];
    if (lead === 0x8f) {
      if (i + 2 >= bytes.length || second >= 0xf3) return null;
      i += 2;
      continue;
    }
    if (lead === 0xad || lead > 0xf4 || (lead === 0x8e && second > 0xdf)) return null;
    const symbol = jisSymbols.get((lead << 8) | second);
    if (symbol) {
      text += decoder.decode(bytes.subarray(start, i)) + symbol;
      start = i + 2;
    }
    i++;
  }
  return text + decoder.decode(bytes.subarray(start));
};

export const decodeLegacyXmlEncodingAlias = (bytes: Buffer, name: string): string | null => {
  const decoderName = decoderNames.get(name);
  if (!decoderName) return null;
  const decoder = new TextDecoder(decoderName, { fatal: true });
  const mappings = aliasedMappings.get(name);
  try {
    if (decoderName === "big5" && !isOriginalBig5(bytes)) return null;
    if (decoderName === "euc-jp") return decodeOriginalEucJp(bytes, decoder);
    if (decoderName === "windows-1252" && [0x81, 0x8d, 0x8f, 0x90, 0x9d].some(b => bytes.includes(b))) {
      return null;
    }
    if (!mappings) return decoder.decode(bytes);

    let result = "";
    let start = 0;
    for (let offset = 0; offset < bytes.length;) {
      const lead = bytes[offset];
      const doubleByte = lead >= 0x81 && lead <= 0xfe;
      const nextOffset = offset + (doubleByte ? 2 : 1);
      let code = lead;
      if (doubleByte) {
        if (nextOffset > bytes.length || !validTrail(bytes[offset + 1], name === "cp950")) return null;
        code = (lead << 8) | bytes[offset + 1];
      }
      const mapped = mappings.get(code);
      if (mapped === null) return null;
      if (mapped !== undefined) {
        if (start < offset) result += decoder.decode(bytes.subarray(start, offset));
        result += mapped;
        start = nextOffset;
      }
      offset = nextOffset;
    }
    return result + decoder.decode(bytes.subarray(start));
  } catch {
    return null;
  }
};
