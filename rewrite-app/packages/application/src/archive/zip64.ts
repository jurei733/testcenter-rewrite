export const findZipEndOfCentralDirectoryOffset = (zipBuffer: Buffer): number => {
  const minimumOffset = Math.max(0, zipBuffer.length - 65557);
  for (let offset = zipBuffer.length - 22; offset >= minimumOffset; offset -= 1) {
    if (
      zipBuffer.readUInt32LE(offset) === 0x06054b50 &&
      offset + 22 + zipBuffer.readUInt16LE(offset + 20) === zipBuffer.length
    ) {
      return offset;
    }
  }
  return -1;
};

const readZipSafeUInt64LE = (buffer: Buffer, offset: number): number | null => {
  if (offset < 0 || offset + 8 > buffer.length) {
    return null;
  }
  const value = buffer.readBigUInt64LE(offset);
  return value <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(value) : null;
};

export const readZip64DirectoryMetadata = (
  zipBuffer: Buffer,
  endOfCentralDirectoryOffset: number
): {
  entryCount: number;
  centralDirectorySize: number;
  centralDirectoryOffset: number;
  centralDirectoryEnd: number;
} | null => {
  const locatorOffset = endOfCentralDirectoryOffset - 20;
  if (
    locatorOffset < 0 ||
    zipBuffer.readUInt32LE(locatorOffset) !== 0x07064b50 ||
    zipBuffer.readUInt32LE(locatorOffset + 4) !== 0 ||
    zipBuffer.readUInt32LE(locatorOffset + 16) !== 1
  ) {
    return null;
  }
  const recordOffset = readZipSafeUInt64LE(zipBuffer, locatorOffset + 8);
  if (
    recordOffset == null ||
    recordOffset + 56 > locatorOffset ||
    zipBuffer.readUInt32LE(recordOffset) !== 0x06064b50
  ) {
    return null;
  }
  const recordSize = readZipSafeUInt64LE(zipBuffer, recordOffset + 4);
  if (
    recordSize == null ||
    recordSize < 44 ||
    recordOffset + 12 + recordSize !== locatorOffset ||
    zipBuffer.readUInt32LE(recordOffset + 16) !== 0 ||
    zipBuffer.readUInt32LE(recordOffset + 20) !== 0
  ) {
    return null;
  }
  const diskEntryCount = readZipSafeUInt64LE(zipBuffer, recordOffset + 24);
  const entryCount = readZipSafeUInt64LE(zipBuffer, recordOffset + 32);
  const centralDirectorySize = readZipSafeUInt64LE(zipBuffer, recordOffset + 40);
  const centralDirectoryOffset = readZipSafeUInt64LE(zipBuffer, recordOffset + 48);
  if (
    diskEntryCount == null ||
    entryCount == null ||
    centralDirectorySize == null ||
    centralDirectoryOffset == null ||
    diskEntryCount !== entryCount ||
    entryCount > 0xffff ||
    centralDirectoryOffset + centralDirectorySize !== recordOffset
  ) {
    return null;
  }
  return {
    entryCount,
    centralDirectorySize,
    centralDirectoryOffset,
    centralDirectoryEnd: recordOffset
  };
};

export const readZip64EntryValues = (
  extraFields: Buffer,
  fields: {
    uncompressedSize: boolean;
    compressedSize: boolean;
    localHeaderOffset: boolean;
    diskNumber: boolean;
  }
): {
  uncompressedSize?: number;
  compressedSize?: number;
  localHeaderOffset?: number;
  diskNumber?: number;
} | null => {
  let offset = 0;
  while (offset + 4 <= extraFields.length) {
    const headerId = extraFields.readUInt16LE(offset);
    const dataSize = extraFields.readUInt16LE(offset + 2);
    const dataStart = offset + 4;
    const dataEnd = dataStart + dataSize;
    if (dataEnd > extraFields.length) {
      return null;
    }
    if (headerId !== 0x0001) {
      offset = dataEnd;
      continue;
    }
    let valueOffset = dataStart;
    const values: {
      uncompressedSize?: number;
      compressedSize?: number;
      localHeaderOffset?: number;
      diskNumber?: number;
    } = {};
    for (const [fieldName, required, byteLength] of [
      ["uncompressedSize", fields.uncompressedSize, 8],
      ["compressedSize", fields.compressedSize, 8],
      ["localHeaderOffset", fields.localHeaderOffset, 8],
      ["diskNumber", fields.diskNumber, 4]
    ] as const) {
      if (!required) {
        continue;
      }
      if (valueOffset + byteLength > dataEnd) {
        return null;
      }
      const value = byteLength === 8
        ? readZipSafeUInt64LE(extraFields, valueOffset)
        : extraFields.readUInt32LE(valueOffset);
      if (value == null) {
        return null;
      }
      values[fieldName] = value;
      valueOffset += byteLength;
    }
    return values;
  }
  return Object.values(fields).some(Boolean) ? null : {};
};
