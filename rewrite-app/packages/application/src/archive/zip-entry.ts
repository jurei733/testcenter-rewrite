import * as zlib from "node:zlib";
import { MAX_EXTRACTED_RESOURCE_BYTES } from "./archive-input.js";
import { crc32 } from "./stored-zip.js";
import { decodeWorkspaceBzip2Member } from "../original-workspace-archive.js";
import { decodeSourceTextBytes } from "../source/source-text.js";
import type { ZipEntry } from "./zip-directory.js";
import { readZipUnicodePathExtraField } from "./zip-file-name.js";
import { readZip64EntryValues } from "./zip64.js";

export const readZipEntryBuffer = (
  zipBuffer: Buffer,
  entry: ZipEntry,
  maxOutputBytes: number,
  allowBzip2 = false
): Buffer | null => {
  if (
    entry.uncompressedSize > maxOutputBytes ||
    entry.localHeaderOffset + 30 > zipBuffer.length ||
    zipBuffer.readUInt32LE(entry.localHeaderOffset) !== 0x04034b50 ||
    (entry.generalPurposeBitFlag & 0x0001) !== 0
  ) {
    return null;
  }

  const localGeneralPurposeBitFlag = zipBuffer.readUInt16LE(
    entry.localHeaderOffset + 6
  );
  const localCompressionMethod = zipBuffer.readUInt16LE(
    entry.localHeaderOffset + 8
  );
  const localChecksum = zipBuffer.readUInt32LE(entry.localHeaderOffset + 14);
  const localCompressedSize = zipBuffer.readUInt32LE(
    entry.localHeaderOffset + 18
  );
  const localUncompressedSize = zipBuffer.readUInt32LE(
    entry.localHeaderOffset + 22
  );
  const fileNameLength = zipBuffer.readUInt16LE(entry.localHeaderOffset + 26);
  const extraLength = zipBuffer.readUInt16LE(entry.localHeaderOffset + 28);
  const fileNameStart = entry.localHeaderOffset + 30;
  const fileNameEnd = fileNameStart + fileNameLength;
  const extraEnd = fileNameEnd + extraLength;
  if (extraEnd > zipBuffer.length) {
    return null;
  }
  const localZip64Values = readZip64EntryValues(
    zipBuffer.subarray(fileNameEnd, extraEnd),
    {
      uncompressedSize: localUncompressedSize === 0xffffffff,
      compressedSize: localCompressedSize === 0xffffffff,
      localHeaderOffset: false,
      diskNumber: false
    }
  );
  const resolvedLocalCompressedSize =
    localCompressedSize === 0xffffffff
      ? localZip64Values?.compressedSize
      : localCompressedSize;
  const resolvedLocalUncompressedSize =
    localUncompressedSize === 0xffffffff
      ? localZip64Values?.uncompressedSize
      : localUncompressedSize;
  const localRawFileName = zipBuffer.subarray(fileNameStart, fileNameEnd);
  const localUnicodePath =
    (localGeneralPurposeBitFlag & 0x0800) === 0 && extraEnd <= zipBuffer.length
      ? readZipUnicodePathExtraField(
          localRawFileName,
          zipBuffer.subarray(fileNameEnd, extraEnd)
        )
      : null;
  const usesDataDescriptor = (entry.generalPurposeBitFlag & 0x0008) !== 0;
  if (
    localGeneralPurposeBitFlag !== entry.generalPurposeBitFlag ||
    localCompressionMethod !== entry.compressionMethod ||
    (!usesDataDescriptor &&
      (localChecksum !== entry.checksum ||
        resolvedLocalCompressedSize !== entry.compressedSize ||
        resolvedLocalUncompressedSize !== entry.uncompressedSize)) ||
    localZip64Values == null ||
    !localRawFileName.equals(entry.rawFileName) ||
    (localUnicodePath != null && localUnicodePath !== entry.fileName)
  ) {
    return null;
  }
  const dataStart = extraEnd;
  const dataEnd = dataStart + entry.compressedSize;
  if (dataEnd > zipBuffer.length) {
    return null;
  }

  const compressedData = zipBuffer.subarray(dataStart, dataEnd);
  let data: Buffer | null = null;
  try {
    switch (entry.compressionMethod) {
      case 0:
        data = compressedData;
        break;
      case 8:
        data = zlib.inflateRawSync(compressedData, { maxOutputLength: maxOutputBytes + 1 });
        break;
      case 12:
        if (allowBzip2) data = decodeWorkspaceBzip2Member(compressedData, entry.uncompressedSize);
        break;
    }
  } catch {
    return null;
  }

  if (
    !data ||
    data.length > maxOutputBytes ||
    data.length !== entry.uncompressedSize ||
    crc32(data) !== entry.checksum
  ) {
    return null;
  }

  return data;
};

export const readZipEntryText = (
  zipBuffer: Buffer,
  entry: ZipEntry,
  maxOutputBytes = MAX_EXTRACTED_RESOURCE_BYTES
): string | null => {
  const bytes = readZipEntryBuffer(zipBuffer, entry, maxOutputBytes);
  return bytes ? decodeSourceTextBytes(bytes) : null;
};
