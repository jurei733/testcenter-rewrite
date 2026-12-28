import { TextDecoder } from "node:util";
import { crc32 } from "./stored-zip.js";

const ZIP_CP437_EXTENDED_CHARACTERS = [
  "ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒ",
  "áíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐",
  "└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀",
  "αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■ "
].join("");

export const readZipUnicodePathExtraField = (
  fileNameBytes: Buffer,
  extraFields: Buffer
): string | null => {
  let offset = 0;
  while (offset + 4 <= extraFields.length) {
    const headerId = extraFields.readUInt16LE(offset);
    const dataSize = extraFields.readUInt16LE(offset + 2);
    const dataStart = offset + 4;
    const dataEnd = dataStart + dataSize;
    if (dataEnd > extraFields.length) {
      return null;
    }

    if (
      headerId === 0x7075 &&
      dataSize >= 5 &&
      extraFields[dataStart] === 1 &&
      extraFields.readUInt32LE(dataStart + 1) === crc32(fileNameBytes)
    ) {
      try {
        return new TextDecoder("utf-8", { fatal: true }).decode(
          extraFields.subarray(dataStart + 5, dataEnd)
        );
      } catch {
        return null;
      }
    }

    offset = dataEnd;
  }

  return null;
};

export const decodeZipFileName = (
  fileNameBytes: Buffer,
  generalPurposeBitFlag: number,
  extraFields: Buffer = Buffer.alloc(0)
): string | null => {
  if ((generalPurposeBitFlag & 0x0800) !== 0) {
    try {
      return new TextDecoder("utf-8", { fatal: true }).decode(fileNameBytes);
    } catch {
      // PKWARE's language-encoding flag requires a valid UTF-8 filename. The
      // Original's libzip/ZipArchive boundary rejects the complete archive
      // instead of normalizing malformed bytes to replacement characters.
      return null;
    }
  }

  const unicodePath = readZipUnicodePathExtraField(
    fileNameBytes,
    extraFields
  );
  if (unicodePath != null) {
    return unicodePath;
  }

  let fileName = "";
  for (const byte of fileNameBytes) {
    fileName +=
      byte < 0x80
        ? String.fromCharCode(byte)
        : ZIP_CP437_EXTENDED_CHARACTERS.charAt(byte - 0x80);
  }
  return fileName;
};
