import { decodeZipFileName } from "./zip-file-name.js";
import {
  findZipEndOfCentralDirectoryOffset,
  readZip64DirectoryMetadata,
  readZip64EntryValues
} from "./zip64.js";

export type ZipEntry = {
  fileName: string;
  rawFileName: Buffer;
  generalPurposeBitFlag: number;
  compressionMethod: number;
  checksum: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
  modifiedAt?:string;
};

export const readZipEntries = (zipBuffer: Buffer, maximumEntries = Number.MAX_SAFE_INTEGER): ZipEntry[] | null => {
  const endOfCentralDirectoryOffset =
    findZipEndOfCentralDirectoryOffset(zipBuffer);
  if (endOfCentralDirectoryOffset < 0) {
    return null;
  }

  const diskNumber = zipBuffer.readUInt16LE(endOfCentralDirectoryOffset + 4);
  const centralDirectoryDisk = zipBuffer.readUInt16LE(
    endOfCentralDirectoryOffset + 6
  );
  const diskEntryCount = zipBuffer.readUInt16LE(
    endOfCentralDirectoryOffset + 8
  );
  const entryCount = zipBuffer.readUInt16LE(endOfCentralDirectoryOffset + 10);
  const centralDirectorySize = zipBuffer.readUInt32LE(
    endOfCentralDirectoryOffset + 12
  );
  const centralDirectoryOffset = zipBuffer.readUInt32LE(
    endOfCentralDirectoryOffset + 16
  );
  const zip64LocatorPresent =
    endOfCentralDirectoryOffset >= 20 &&
    zipBuffer.readUInt32LE(endOfCentralDirectoryOffset - 20) === 0x07064b50;
  const usesZip64 =
    zip64LocatorPresent ||
    diskEntryCount === 0xffff ||
    entryCount === 0xffff ||
    centralDirectorySize === 0xffffffff ||
    centralDirectoryOffset === 0xffffffff;
  const zip64Metadata = usesZip64
    ? readZip64DirectoryMetadata(zipBuffer, endOfCentralDirectoryOffset)
    : null;
  const resolvedEntryCount = zip64Metadata?.entryCount ?? entryCount;
  const resolvedCentralDirectorySize =
    zip64Metadata?.centralDirectorySize ?? centralDirectorySize;
  const resolvedCentralDirectoryOffset =
    zip64Metadata?.centralDirectoryOffset ?? centralDirectoryOffset;
  const centralDirectoryEnd =
    zip64Metadata?.centralDirectoryEnd ??
    resolvedCentralDirectoryOffset + resolvedCentralDirectorySize;
  if (
    resolvedEntryCount > maximumEntries ||
    diskNumber !== 0 ||
    centralDirectoryDisk !== 0 ||
    (usesZip64 && !zip64Metadata) ||
    (!usesZip64 && diskEntryCount !== entryCount) ||
    (zip64Metadata &&
      ((diskEntryCount !== 0xffff && diskEntryCount !== resolvedEntryCount) ||
        (entryCount !== 0xffff && entryCount !== resolvedEntryCount) ||
        (centralDirectorySize !== 0xffffffff &&
          centralDirectorySize !== resolvedCentralDirectorySize) ||
        (centralDirectoryOffset !== 0xffffffff &&
          centralDirectoryOffset !== resolvedCentralDirectoryOffset))) ||
    centralDirectoryEnd > zipBuffer.length ||
    (!zip64Metadata && centralDirectoryEnd !== endOfCentralDirectoryOffset)
  ) {
    return null;
  }

  const entries: ZipEntry[] = [];
  let offset = resolvedCentralDirectoryOffset;

  for (let index = 0; index < resolvedEntryCount; index += 1) {
    if (
      offset + 46 > centralDirectoryEnd ||
      zipBuffer.readUInt32LE(offset) !== 0x02014b50
    ) {
      return null;
    }

    const generalPurposeBitFlag = zipBuffer.readUInt16LE(offset + 8);
    const compressionMethod = zipBuffer.readUInt16LE(offset + 10);
    const checksum = zipBuffer.readUInt32LE(offset + 16);
    const compressedSize32 = zipBuffer.readUInt32LE(offset + 20);
    const uncompressedSize32 = zipBuffer.readUInt32LE(offset + 24);
    const fileNameLength = zipBuffer.readUInt16LE(offset + 28);
    const extraLength = zipBuffer.readUInt16LE(offset + 30);
    const commentLength = zipBuffer.readUInt16LE(offset + 32);
    const diskNumberStart = zipBuffer.readUInt16LE(offset + 34);
    const localHeaderOffset32 = zipBuffer.readUInt32LE(offset + 42);
    const fileNameStart = offset + 46;
    const fileNameEnd = fileNameStart + fileNameLength;
    const extraEnd = fileNameEnd + extraLength;
    const commentEnd = extraEnd + commentLength;

    if (commentEnd > centralDirectoryEnd) {
      return null;
    }

    const zip64Values = readZip64EntryValues(
      zipBuffer.subarray(fileNameEnd, extraEnd),
      {
        uncompressedSize: uncompressedSize32 === 0xffffffff,
        compressedSize: compressedSize32 === 0xffffffff,
        localHeaderOffset: localHeaderOffset32 === 0xffffffff,
        diskNumber: diskNumberStart === 0xffff
      }
    );
    const compressedSize =
      compressedSize32 === 0xffffffff
        ? zip64Values?.compressedSize
        : compressedSize32;
    const uncompressedSize =
      uncompressedSize32 === 0xffffffff
        ? zip64Values?.uncompressedSize
        : uncompressedSize32;
    const localHeaderOffset =
      localHeaderOffset32 === 0xffffffff
        ? zip64Values?.localHeaderOffset
        : localHeaderOffset32;
    const resolvedDiskNumber =
      diskNumberStart === 0xffff
        ? zip64Values?.diskNumber
        : diskNumberStart;
    if (
      zip64Values == null ||
      compressedSize == null ||
      uncompressedSize == null ||
      localHeaderOffset == null ||
      resolvedDiskNumber !== 0
    ) {
      return null;
    }

    const rawFileName = Buffer.from(
      zipBuffer.subarray(fileNameStart, fileNameEnd)
    );

    const fileName = decodeZipFileName(
      rawFileName,
      generalPurposeBitFlag,
      zipBuffer.subarray(fileNameEnd, extraEnd)
    );
    if (fileName === null) {
      return null;
    }

    entries.push({
      // Source PHP/libzip1.7.3 uses the central DOS time for stat/extract.
      // Its measured behavior normalizes zero dates and ignores UT/NTFS times.
      modifiedAt:new Date(Date.UTC(1980+(zipBuffer.readUInt16LE(offset+14)>>9),((zipBuffer.readUInt16LE(offset+14)>>5)&15)-1,
        zipBuffer.readUInt16LE(offset+14)&31,zipBuffer.readUInt16LE(offset+12)>>11,(zipBuffer.readUInt16LE(offset+12)>>5)&63,(zipBuffer.readUInt16LE(offset+12)&31)*2)).toISOString(),
      fileName,
      rawFileName,
      generalPurposeBitFlag,
      compressionMethod,
      checksum,
      compressedSize,
      uncompressedSize,
      localHeaderOffset
    });
    offset = commentEnd;
  }

  if (offset !== centralDirectoryEnd) {
    if (
      offset + 6 > centralDirectoryEnd ||
      zipBuffer.readUInt32LE(offset) !== 0x05054b50 ||
      offset + 6 + zipBuffer.readUInt16LE(offset + 4) !== centralDirectoryEnd
    ) {
      return null;
    }
  }

  return entries;
};
