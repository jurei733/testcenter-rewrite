import assert from "node:assert/strict";
import iconv from "iconv-lite";

export const encodeUtf7XmlFixture = (xml: string): Buffer => {
  if (!xml.startsWith("<?xml")) xml = '<?xml version="1.0" encoding="UTF-7"?>' + xml;
  const end = xml.indexOf("?>") + 2;
  return Buffer.concat([Buffer.from(xml.slice(0, end), "ascii"), iconv.encode(xml.slice(end), "utf7")]);
};

export const encodeUtf32 = (
  value: string,
  byteOrder: "little-endian" | "big-endian"
): Buffer => {
  const codePoints = Array.from(value, character => character.codePointAt(0)!);
  const bytes = Buffer.alloc(codePoints.length * 4);
  for (const [index, codePoint] of codePoints.entries()) {
    if (byteOrder === "little-endian") {
      bytes.writeUInt32LE(codePoint, index * 4);
    } else {
      bytes.writeUInt32BE(codePoint, index * 4);
    }
  }
  return bytes;
};

const IBM037_TO_LATIN1 = Buffer.from(
  "AAECA5wJhn+XjY4LDA0ODxAREhOdhQiHGBmSjxwdHh+AgYKDhAoXG4iJiouMBQYHkJEWk5SVlgSYmZqbFBWeGiCg4uTg4ePl5/GiLjwoK3wm6err6O3u7+zfISQqKTusLS/CxMDBw8XH0aYsJV8+P/jJysvIzc7PzGA6I0AnPSLYYWJjZGVmZ2hpq7vw/f6xsGprbG1ub3Bxcqq65rjGpLV+c3R1dnd4eXqhv9Dd3q5eo6W3qae2vL2+W12vqLTXe0FCQ0RFRkdISa309vLz9X1KS0xNTk9QUVK5+/z5+v9c91NUVVZXWFlastTW0tPVMDEyMzQ1Njc4ObPb3Nnanw==",
  "base64"
);
const IBM037_TO_UNICODE = Buffer.from(
  IBM037_TO_LATIN1.toString("latin1"),
  "utf16le"
);
const IBM273_TO_UNICODE = Buffer.from(
  "AAABAAIAAwCcAAkAhgB/AJcAjQCOAAsADAANAA4ADwAQABEAEgATAJ0AhQAIAIcAGAAZAJIAjwAcAB0AHgAfAIAAgQCCAIMAhAAKABcAGwCIAIkAigCLAIwABQAGAAcAkACRABYAkwCUAJUAlgAEAJgAmQCaAJsAFAAVAJ4AGgAgAKAA4gB7AOAA4QDjAOUA5wDxAMQALgA8ACgAKwAhACYA6QDqAOsA6ADtAO4A7wDsAH4A3AAkACoAKQA7AF4ALQAvAMIAWwDAAMEAwwDFAMcA0QD2ACwAJQBfAD4APwD4AMkAygDLAMgAzQDOAM8AzABgADoAIwCnACcAPQAiANgAYQBiAGMAZABlAGYAZwBoAGkAqwC7APAA/QD+ALEAsABqAGsAbABtAG4AbwBwAHEAcgCqALoA5gC4AMYApAC1AN8AcwB0AHUAdgB3AHgAeQB6AKEAvwDQAN0A3gCuAKIAowClALcAqQBAALYAvAC9AL4ArAB8AD4gqAC0ANcA5ABBAEIAQwBEAEUARgBHAEgASQCtAPQApgDyAPMA9QD8AEoASwBMAE0ATgBPAFAAUQBSALkA+wB9APkA+gD/ANYA9wBTAFQAVQBWAFcAWABZAFoAsgDUAFwA0gDTANUAMAAxADIAMwA0ADUANgA3ADgAOQCzANsAXQDZANoAnwA=",
  "base64"
);
const IBM500_TO_UNICODE = Buffer.from(
  "AAABAAIAAwCcAAkAhgB/AJcAjQCOAAsADAANAA4ADwAQABEAEgATAJ0AhQAIAIcAGAAZAJIAjwAcAB0AHgAfAIAAgQCCAIMAhAAKABcAGwCIAIkAigCLAIwABQAGAAcAkACRABYAkwCUAJUAlgAEAJgAmQCaAJsAFAAVAJ4AGgAgAKAA4gDkAOAA4QDjAOUA5wDxAFsALgA8ACgAKwAhACYA6QDqAOsA6ADtAO4A7wDsAN8AXQAkACoAKQA7AF4ALQAvAMIAxADAAMEAwwDFAMcA0QCmACwAJQBfAD4APwD4AMkAygDLAMgAzQDOAM8AzABgADoAIwBAACcAPQAiANgAYQBiAGMAZABlAGYAZwBoAGkAqwC7APAA/QD+ALEAsABqAGsAbABtAG4AbwBwAHEAcgCqALoA5gC4AMYApAC1AH4AcwB0AHUAdgB3AHgAeQB6AKEAvwDQAN0A3gCuAKIAowClALcAqQCnALYAvAC9AL4ArAB8AK8AqAC0ANcAewBBAEIAQwBEAEUARgBHAEgASQCtAPQA9gDyAPMA9QB9AEoASwBMAE0ATgBPAFAAUQBSALkA+wD8APkA+gD/AFwA9wBTAFQAVQBWAFcAWABZAFoAsgDUANYA0gDTANUAMAAxADIAMwA0ADUANgA3ADgAOQCzANsA3ADZANoAnwA=",
  "base64"
);

const encodeEbcdic = (
  value: string,
  mapping: Buffer,
  replacesCurrencyWithEuro = false
): Buffer => {
  const unicodeToEbcdic = new Int16Array(0x10000).fill(-1);
  for (let encodedByte = 0; encodedByte < 256; encodedByte += 1) {
    unicodeToEbcdic[mapping.readUInt16LE(encodedByte * 2)] = encodedByte;
  }
  if (replacesCurrencyWithEuro) {
    unicodeToEbcdic[0x20ac] = 0x9f;
  }
  const encodedBytes = Buffer.alloc(value.length);
  for (let index = 0; index < value.length; index += 1) {
    const codePoint = value.charCodeAt(index);
    const encodedByte = unicodeToEbcdic[codePoint]!;
    assert.notEqual(
      encodedByte,
      -1,
      `EBCDIC fixture cannot encode U+${codePoint.toString(16)}`
    );
    encodedBytes[index] = encodedByte;
  }
  return encodedBytes;
};

export const encodeIbm037 = (value: string): Buffer =>
  encodeEbcdic(value, IBM037_TO_UNICODE);
export const encodeIbm273 = (value: string): Buffer =>
  encodeEbcdic(value, IBM273_TO_UNICODE);
export const encodeIbm500 = (value: string): Buffer =>
  encodeEbcdic(value, IBM500_TO_UNICODE);
export const encodeIbm1140 = (value: string): Buffer =>
  encodeEbcdic(value, IBM037_TO_UNICODE, true);
export const encodeIbm1141 = (value: string): Buffer =>
  encodeEbcdic(value, IBM273_TO_UNICODE, true);
