export const stripTextByteOrderMark = (value: string): string =>
  value.startsWith("\uFEFF") ? value.slice(1) : value;

export type SourceTextByteEncoding =
  | "utf-8"
  | "utf-16le"
  | "utf-16be"
  | "utf-32le"
  | "utf-32be"
  | "ibm037";

type DetectedSourceTextByteEncoding = {
  encoding: SourceTextByteEncoding;
  byteOffset: number;
};

export const detectSourceTextByteEncoding = (
  bytes: Buffer
): DetectedSourceTextByteEncoding | null => {
  if (
    bytes.length >= 4 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xfe &&
    bytes[2] === 0x00 &&
    bytes[3] === 0x00
  ) {
    return { encoding: "utf-32le", byteOffset: 4 };
  }
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x00 &&
    bytes[1] === 0x00 &&
    bytes[2] === 0xfe &&
    bytes[3] === 0xff
  ) {
    return { encoding: "utf-32be", byteOffset: 4 };
  }
  if (
    bytes.length >= 3 &&
    bytes.subarray(0, 3).equals(Buffer.from([0xef, 0xbb, 0xbf]))
  ) {
    return { encoding: "utf-8", byteOffset: 3 };
  }
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return { encoding: "utf-16le", byteOffset: 2 };
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return { encoding: "utf-16be", byteOffset: 2 };
  }

  if (
    bytes.length >= 8 &&
    bytes[0] === 0x3c &&
    bytes[1] === 0x00 &&
    bytes[2] === 0x00 &&
    bytes[3] === 0x00 &&
    bytes[4] !== 0x00 &&
    bytes[5] === 0x00 &&
    bytes[6] === 0x00 &&
    bytes[7] === 0x00
  ) {
    return { encoding: "utf-32le", byteOffset: 0 };
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x00 &&
    bytes[1] === 0x00 &&
    bytes[2] === 0x00 &&
    bytes[3] === 0x3c &&
    bytes[4] === 0x00 &&
    bytes[5] === 0x00 &&
    bytes[6] === 0x00 &&
    bytes[7] !== 0x00
  ) {
    return { encoding: "utf-32be", byteOffset: 0 };
  }
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x3c &&
    bytes[1] === 0x00 &&
    bytes[2] !== 0x00 &&
    bytes[3] === 0x00
  ) {
    return { encoding: "utf-16le", byteOffset: 0 };
  }
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x00 &&
    bytes[1] === 0x3c &&
    bytes[2] === 0x00 &&
    bytes[3] !== 0x00
  ) {
    return { encoding: "utf-16be", byteOffset: 0 };
  }
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x4c &&
    bytes[1] === 0x6f &&
    bytes[2] === 0xa7 &&
    bytes[3] === 0x94
  ) {
    return { encoding: "ibm037", byteOffset: 0 };
  }

  return null;
};

const xmlEncodingPattern = /\bencoding\s*=\s*["']\s*([^"'\s]+)\s*["']/i;

const wideXmlAliases = new Map([
  ["ucs-2le", "utf-16le"],
  ["ucs-2be", "utf-16be"],
  ["ucs-4be", "utf-32be"]
]);

export const normalizeSourceTextEncodingName = (value: string): string => {
  const name = value.toLowerCase().replace(/_/g, "-");
  return wideXmlAliases.get(name) ?? name;
};

export const readDeclaredXmlEncoding = (sourceDocument: string): string | null =>
  sourceDocument.match(/^<\?xml[ \t\r\n][\t\r\n\x20-\x7e]*?\?>/)?.[0]
    ?.match(xmlEncodingPattern)?.[1] ?? null;

export const decodeUtf32Bytes = (
  bytes: Buffer,
  byteOrder: "little-endian" | "big-endian"
): string => {
  const decodedChunks: string[] = [];
  let codePoints: number[] = [];
  const flushCodePoints = (): void => {
    if (codePoints.length > 0) {
      decodedChunks.push(String.fromCodePoint(...codePoints));
      codePoints = [];
    }
  };
  for (let offset = 0; offset + 3 < bytes.length; offset += 4) {
    const codePoint =
      byteOrder === "little-endian"
        ? bytes.readUInt32LE(offset)
        : bytes.readUInt32BE(offset);
    codePoints.push(
      codePoint <= 0x10ffff && !(codePoint >= 0xd800 && codePoint <= 0xdfff)
        ? codePoint
        : 0xfffd
    );
    if (codePoints.length === 8192) {
      flushCodePoints();
    }
  }
  if (bytes.length % 4 !== 0) {
    codePoints.push(0xfffd);
  }
  flushCodePoints();
  return decodedChunks.join("");
};
