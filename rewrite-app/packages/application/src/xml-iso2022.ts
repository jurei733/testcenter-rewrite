import iconv from "iconv-lite";

type Iso2022XmlEncoding = "kr" | "jp2";
type DoubleByteSet = "ksc5601" | "jis208" | "jis212" | "gb2312";
type G0 = "ascii" | "roman" | DoubleByteSet;

const encodingNames = new Map<string, Iso2022XmlEncoding>([
  ["iso-2022-kr", "kr"],
  ["csiso2022kr", "kr"],
  ["iso-2022-jp-2", "jp2"],
  ["csiso2022jp2", "jp2"]
]);

export const getIso2022XmlEncoding = (normalizedEncoding: string): Iso2022XmlEncoding | undefined =>
  encodingNames.get(normalizedEncoding);

// RFC 1554 designations following ESC. The 1978 and 1983 JIS X 0208
// designations use the same table in the Original's glibc iconv.
const jp2G0Designations = new Map<string, G0>([
  ["(B", "ascii"],
  ["(J", "roman"],
  ["$@", "jis208"],
  ["$B", "jis208"],
  ["$(D", "jis212"],
  ["$(C", "ksc5601"],
  ["$A", "gb2312"]
]);

const eucEncodings: Record<DoubleByteSet, string> = {
  ksc5601: "euc-kr",
  jis208: "euc-jp",
  jis212: "euc-jp",
  gb2312: "gb2312"
};

// Differences from iconv-lite, in ISO-2022 row/cell coordinates. Checked
// against the Original's iconv for every pair in each 94-by-94 repertoire.
const originalMappings: Record<DoubleByteSet, ReadonlyMap<number, string>> = {
  ksc5601: new Map([[0x2268, "㉾"]]),
  jis208: new Map([
    [0x2141, "〜"], [0x2142, "‖"], [0x215d, "−"],
    [0x2171, "¢"], [0x2172, "£"], [0x224c, "¬"]
  ]),
  jis212: new Map(),
  gb2312: new Map([[0x2124, "・"], [0x212a, "―"]])
};

const gb2312ExtendedCells = new Set([0x283b, 0x283d, 0x283e, 0x2840]);
const decodedPairs: Record<DoubleByteSet, Map<number, string | null>> = {
  ksc5601: new Map(),
  jis208: new Map(),
  jis212: new Map(),
  gb2312: new Map()
};

const decodePair = (set: DoubleByteSet, lead: number, trail: number): string | null => {
  const pair = (lead << 8) | trail;
  // Exclude Windows extensions in EUC-JP and GBK extensions in GB2312.
  if (
    (set === "jis208" && (lead === 0x2d || lead >= 0x75)) ||
    (set === "gb2312" && (
      (lead === 0x22 && trail <= 0x2a) ||
      (lead === 0x26 && trail >= 0x60) ||
      gb2312ExtendedCells.has(pair)
    ))
  ) {
    return null;
  }
  const cache = decodedPairs[set];
  const cached = cache.get(pair);
  if (cached !== undefined) {
    return cached;
  }
  const euc = [lead | 0x80, trail | 0x80];
  if (set === "jis212") {
    euc.unshift(0x8f);
  }
  const decoded = originalMappings[set].get(pair) ?? iconv.decode(Buffer.from(euc), eucEncodings[set]);
  const character = decoded.length === 1 && decoded !== "\uFFFD" ? decoded : null;
  cache.set(pair, character);
  return character;
};

const ESC = 0x1b;
const SO = 0x0e;
const SI = 0x0f;
const isDirectByte = (byte: number): boolean =>
  byte < 0x80 && byte !== ESC && byte !== SO && byte !== SI;
const isDoubleByteCell = (byte: number): boolean => byte >= 0x21 && byte <= 0x7e;
const greek = iconv.decode(Buffer.from(Array.from({ length: 96 }, (_, i) => 0xa0 + i)), "iso-8859-7");

// ISO-2022-KR (RFC 1557) and ISO-2022-JP-2 (RFC 1554). Validate shifts and
// designations before using iconv-lite for the individual character tables.
const scanIso2022XmlBytes = (
  bytes: Buffer, encoding: Iso2022XmlEncoding, append?: (text: string) => void
): boolean => {
  let g0: G0 = "ascii";
  let g2: "latin1" | "greek" | null = null;
  let koreanDesignated = false;
  let koreanShiftStart = 0;
  for (let offset = 0; offset < bytes.length;) {
    const byte = bytes[offset++]!;
    if (byte === ESC) {
      if (encoding === "kr") {
        if (koreanDesignated || bytes.toString("latin1", offset, offset + 3) !== "$)C") {
          return false;
        }
        koreanDesignated = true;
        offset += 3;
        continue;
      }
      const escape = bytes.toString("latin1", offset, offset + 2);
      if (escape === ".A" || escape === ".F") {
        g2 = escape === ".A" ? "latin1" : "greek";
        offset += 2;
        continue;
      }
      if (bytes[offset] === 0x4e) { // ESC N invokes G2 for one byte.
        const cell = bytes[offset + 1]!;
        if (!g2 || !(cell >= 0x20 && cell <= 0x7f)) {
          return false;
        }
        const character = g2 === "latin1" ? String.fromCharCode(cell | 0x80) : greek[cell - 0x20];
        if (character === "\uFFFD") {
          return false;
        }
        append?.(character!);
        offset += 2;
        continue;
      }
      const designationSize = escape === "$(" ? 3 : 2;
      const designation = jp2G0Designations.get(bytes.toString("latin1", offset, offset + designationSize));
      if (!designation) {
        return false;
      }
      g0 = designation;
      offset += designationSize;
      continue;
    }
    if (byte === SO || byte === SI) {
      if (encoding !== "kr" || !koreanDesignated) {
        return false;
      }
      if (byte === SO) {
        if (g0 !== "ascii") {
          return false;
        }
        g0 = "ksc5601";
        koreanShiftStart = offset;
      } else {
        if (g0 !== "ksc5601" || offset - 1 === koreanShiftStart) {
          return false;
        }
        g0 = "ascii";
      }
      continue;
    }
    if (g0 === "ascii" || g0 === "roman") {
      if (!isDirectByte(byte)) {
        return false;
      }
      const start = offset - 1;
      while (offset < bytes.length && isDirectByte(bytes[offset]!)) {
        offset++;
      }
      if (append) {
        const direct = bytes.toString("ascii", start, offset);
        append(g0 === "roman" ? direct.replace(/[\\~]/g, value => value === "\\" ? "¥" : "‾") : direct);
      }
      continue;
    }
    // The Original's XML decoder preserves whitespace between JP-2 pairs
    // and keeps the active designations. A partial pair still fails below.
    if (encoding === "jp2" && (byte === 0x09 || byte === 0x0a || byte === 0x0d || byte === 0x20)) {
      append?.(String.fromCharCode(byte));
      continue;
    }
    const trail = bytes[offset++]!;
    if (!isDoubleByteCell(byte) || !isDoubleByteCell(trail)) {
      return false;
    }
    const character = decodePair(g0, byte, trail);
    if (character === null) {
      return false;
    }
    append?.(character);
  }
  return g0 === "ascii" || (encoding === "jp2" && g0 === "roman");
};

export const isValidIso2022XmlBytes = (bytes: Buffer, encoding: Iso2022XmlEncoding): boolean =>
  scanIso2022XmlBytes(bytes, encoding);

export const decodeIso2022XmlBytes = (bytes: Buffer, encoding: Iso2022XmlEncoding): string | null => {
  const output: string[] = [];
  const chunk: string[] = [];
  if (!scanIso2022XmlBytes(bytes, encoding, text => {
    chunk.push(text);
    if (chunk.length === 8192) {
      output.push(chunk.join(""));
      chunk.length = 0;
    }
  })) return null;
  output.push(chunk.join(""));
  return output.join("");
};
