import assert from "node:assert/strict";
import { deflateRawSync } from "node:zlib";

type ZipCompressionMethod = 0 | 8;
export type ZipFixtureEntry = {
  fileName: string;
  fileNameBytes?: Buffer;
  usesUtf8FileName?: boolean;
  unicodePathExtra?: string;
  unicodePathChecksum?: number;
  content: string | Buffer;
  compressionMethod?: ZipCompressionMethod;
  compressedContent?: Buffer;
  uncompressedSize?: number;
  checksum?: number;
  usesDataDescriptor?: boolean;
  localChecksum?: number;
  localCompressedSize?: number;
  localUncompressedSize?: number;
};

const zipFixtureCrc32Table = Array.from({ length: 256 }, (_, value) => {
  let checksum = value;
  for (let bit = 0; bit < 8; bit += 1) {
    checksum =
      (checksum & 1) !== 0
        ? 0xedb88320 ^ (checksum >>> 1)
        : checksum >>> 1;
  }
  return checksum >>> 0;
});

export const zipFixtureCrc32 = (content: Buffer): number => {
  let checksum = 0xffffffff;
  for (const byte of content) {
    checksum =
      zipFixtureCrc32Table[(checksum ^ byte) & 0xff]! ^ (checksum >>> 8);
  }
  return (checksum ^ 0xffffffff) >>> 0;
};

export const createZipBase64 = (
  entries: ZipFixtureEntry[],
  options: {
    compressionMethod?: ZipCompressionMethod;
    archiveComment?: Buffer;
    zip64?: boolean;
  } = {}
): string => {
  const localFileHeaders: Buffer[] = [];
  const centralDirectoryHeaders: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const compressionMethod =
      entry.compressionMethod ?? options.compressionMethod ?? 0;
    const fileName = entry.fileNameBytes ?? Buffer.from(entry.fileName, "utf8");
    const uncompressedContent = Buffer.isBuffer(entry.content)
      ? entry.content
      : Buffer.from(entry.content, "utf8");
    const content =
      entry.compressedContent ??
      (compressionMethod === 8
        ? deflateRawSync(uncompressedContent)
        : uncompressedContent);
    const uncompressedSize = entry.uncompressedSize ?? uncompressedContent.length;
    const checksum = entry.checksum ?? zipFixtureCrc32(uncompressedContent);
    const unicodePath = entry.unicodePathExtra == null
      ? null
      : Buffer.from(entry.unicodePathExtra, "utf8");
    const unicodePathExtraField = unicodePath == null
      ? Buffer.alloc(0)
      : Buffer.alloc(9 + unicodePath.length);
    if (unicodePath && unicodePathExtraField.length > 0) {
      unicodePathExtraField.writeUInt16LE(0x7075, 0);
      unicodePathExtraField.writeUInt16LE(5 + unicodePath.length, 2);
      unicodePathExtraField.writeUInt8(1, 4);
      unicodePathExtraField.writeUInt32LE(
        entry.unicodePathChecksum ?? zipFixtureCrc32(fileName),
        5
      );
      unicodePath.copy(unicodePathExtraField, 9);
    }
    const localZip64ExtraField = options.zip64 ? Buffer.alloc(20) : Buffer.alloc(0);
    if (options.zip64) {
      localZip64ExtraField.writeUInt16LE(0x0001, 0);
      localZip64ExtraField.writeUInt16LE(16, 2);
      localZip64ExtraField.writeBigUInt64LE(BigInt(uncompressedSize), 4);
      localZip64ExtraField.writeBigUInt64LE(BigInt(content.length), 12);
    }
    const centralZip64ExtraField = options.zip64 ? Buffer.alloc(28) : Buffer.alloc(0);
    if (options.zip64) {
      centralZip64ExtraField.writeUInt16LE(0x0001, 0);
      centralZip64ExtraField.writeUInt16LE(24, 2);
      centralZip64ExtraField.writeBigUInt64LE(BigInt(uncompressedSize), 4);
      centralZip64ExtraField.writeBigUInt64LE(BigInt(content.length), 12);
      centralZip64ExtraField.writeBigUInt64LE(BigInt(offset), 20);
    }
    const localExtraField = Buffer.concat([
      localZip64ExtraField,
      unicodePathExtraField
    ]);
    const centralExtraField = Buffer.concat([
      centralZip64ExtraField,
      unicodePathExtraField
    ]);
    const generalPurposeBitFlag =
      (entry.usesUtf8FileName === false ? 0 : 0x0800) |
      (entry.usesDataDescriptor ? 0x0008 : 0);
    const localHeader = Buffer.alloc(
      30 + fileName.length + localExtraField.length
    );
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(options.zip64 ? 45 : 20, 4);
    localHeader.writeUInt16LE(generalPurposeBitFlag, 6);
    localHeader.writeUInt16LE(compressionMethod, 8);
    localHeader.writeUInt32LE(0, 10);
    localHeader.writeUInt32LE(
      entry.localChecksum ?? (entry.usesDataDescriptor ? 0 : checksum),
      14
    );
    localHeader.writeUInt32LE(
      entry.localCompressedSize ??
        (entry.usesDataDescriptor
          ? 0
          : options.zip64
            ? 0xffffffff
            : content.length),
      18
    );
    localHeader.writeUInt32LE(
      entry.localUncompressedSize ??
        (entry.usesDataDescriptor
          ? 0
          : options.zip64
            ? 0xffffffff
            : uncompressedSize),
      22
    );
    localHeader.writeUInt16LE(fileName.length, 26);
    localHeader.writeUInt16LE(localExtraField.length, 28);
    fileName.copy(localHeader, 30);
    localExtraField.copy(localHeader, 30 + fileName.length);
    const dataDescriptor = entry.usesDataDescriptor
      ? Buffer.alloc(options.zip64 ? 24 : 16)
      : null;
    if (dataDescriptor) {
      dataDescriptor.writeUInt32LE(0x08074b50, 0);
      dataDescriptor.writeUInt32LE(checksum, 4);
      if (options.zip64) {
        dataDescriptor.writeBigUInt64LE(BigInt(content.length), 8);
        dataDescriptor.writeBigUInt64LE(BigInt(uncompressedSize), 16);
      } else {
        dataDescriptor.writeUInt32LE(content.length, 8);
        dataDescriptor.writeUInt32LE(uncompressedSize, 12);
      }
    }
    localFileHeaders.push(
      localHeader,
      content,
      ...(dataDescriptor ? [dataDescriptor] : [])
    );

    const centralDirectoryHeader = Buffer.alloc(
      46 + fileName.length + centralExtraField.length
    );
    centralDirectoryHeader.writeUInt32LE(0x02014b50, 0);
    centralDirectoryHeader.writeUInt16LE(20, 4);
    centralDirectoryHeader.writeUInt16LE(options.zip64 ? 45 : 20, 6);
    centralDirectoryHeader.writeUInt16LE(generalPurposeBitFlag, 8);
    centralDirectoryHeader.writeUInt16LE(compressionMethod, 10);
    centralDirectoryHeader.writeUInt32LE(0, 12);
    centralDirectoryHeader.writeUInt32LE(checksum, 16);
    centralDirectoryHeader.writeUInt32LE(
      options.zip64 ? 0xffffffff : content.length,
      20
    );
    centralDirectoryHeader.writeUInt32LE(
      options.zip64 ? 0xffffffff : uncompressedSize,
      24
    );
    centralDirectoryHeader.writeUInt16LE(fileName.length, 28);
    centralDirectoryHeader.writeUInt16LE(centralExtraField.length, 30);
    centralDirectoryHeader.writeUInt32LE(
      options.zip64 ? 0xffffffff : offset,
      42
    );
    fileName.copy(centralDirectoryHeader, 46);
    centralExtraField.copy(centralDirectoryHeader, 46 + fileName.length);
    centralDirectoryHeaders.push(centralDirectoryHeader);

    offset += localHeader.length + content.length + (dataDescriptor?.length ?? 0);
  }

  const centralDirectoryOffset = offset;
  const centralDirectory = Buffer.concat(centralDirectoryHeaders);
  const archiveComment = options.archiveComment ?? Buffer.alloc(0);
  assert.ok(
    archiveComment.length <= 0xffff,
    "ZIP fixture comments must fit the EOCD field."
  );
  const endOfCentralDirectory = Buffer.alloc(22 + archiveComment.length);
  endOfCentralDirectory.writeUInt32LE(0x06054b50, 0);
  endOfCentralDirectory.writeUInt16LE(
    options.zip64 ? 0xffff : entries.length,
    8
  );
  endOfCentralDirectory.writeUInt16LE(
    options.zip64 ? 0xffff : entries.length,
    10
  );
  endOfCentralDirectory.writeUInt32LE(
    options.zip64 ? 0xffffffff : centralDirectory.length,
    12
  );
  endOfCentralDirectory.writeUInt32LE(
    options.zip64 ? 0xffffffff : centralDirectoryOffset,
    16
  );
  endOfCentralDirectory.writeUInt16LE(archiveComment.length, 20);
  archiveComment.copy(endOfCentralDirectory, 22);

  const zip64EndOfCentralDirectory = options.zip64 ? Buffer.alloc(56) : null;
  const zip64Locator = options.zip64 ? Buffer.alloc(20) : null;
  if (zip64EndOfCentralDirectory && zip64Locator) {
    const zip64RecordOffset = centralDirectoryOffset + centralDirectory.length;
    zip64EndOfCentralDirectory.writeUInt32LE(0x06064b50, 0);
    zip64EndOfCentralDirectory.writeBigUInt64LE(44n, 4);
    zip64EndOfCentralDirectory.writeUInt16LE(45, 12);
    zip64EndOfCentralDirectory.writeUInt16LE(45, 14);
    zip64EndOfCentralDirectory.writeBigUInt64LE(BigInt(entries.length), 24);
    zip64EndOfCentralDirectory.writeBigUInt64LE(BigInt(entries.length), 32);
    zip64EndOfCentralDirectory.writeBigUInt64LE(BigInt(centralDirectory.length), 40);
    zip64EndOfCentralDirectory.writeBigUInt64LE(BigInt(centralDirectoryOffset), 48);
    zip64Locator.writeUInt32LE(0x07064b50, 0);
    zip64Locator.writeBigUInt64LE(BigInt(zip64RecordOffset), 8);
    zip64Locator.writeUInt32LE(1, 16);
  }
  return Buffer.concat([
    ...localFileHeaders,
    centralDirectory,
    ...(zip64EndOfCentralDirectory && zip64Locator
      ? [zip64EndOfCentralDirectory, zip64Locator]
      : []),
    endOfCentralDirectory
  ]).toString("base64");
};

export const readStoredZipTextEntries = (archive: Buffer): Map<string, string> => {
  const entries = new Map<string, string>();
  let offset = 0;
  while (
    offset + 30 <= archive.length &&
    archive.readUInt32LE(offset) === 0x04034b50
  ) {
    const compressionMethod = archive.readUInt16LE(offset + 8);
    assert.equal(compressionMethod, 0, "Expected an uncompressed ZIP entry.");
    const contentLength = archive.readUInt32LE(offset + 18);
    const fileNameLength = archive.readUInt16LE(offset + 26);
    const extraLength = archive.readUInt16LE(offset + 28);
    const fileNameStart = offset + 30;
    const contentStart = fileNameStart + fileNameLength + extraLength;
    const contentEnd = contentStart + contentLength;
    assert.ok(contentEnd <= archive.length, "ZIP entry exceeds archive bounds.");
    const fileName = archive
      .subarray(fileNameStart, fileNameStart + fileNameLength)
      .toString("utf8");
    entries.set(fileName, archive.subarray(contentStart, contentEnd).toString("utf8"));
    offset = contentEnd;
  }
  return entries;
};
