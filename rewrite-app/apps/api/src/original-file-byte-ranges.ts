import { randomBytes } from 'node:crypto';

type ByteRange = { start: number; end: number };
type RangeSelection = 'ignore' | 'unsatisfied' | ByteRange[];
type FileReply = { status: number; headers: Record<string, string>; bytes: Buffer };

export const MAX_PARTICIPANT_RESOURCE_BYTE_RANGES = 16;

export function originalFileErrorBody(status: number, reason: string): Buffer {
  return Buffer.from(`<html>\r\n<head><title>${status} ${reason}</title></head>\r\n<body>\r\n<center><h1>${status} ${reason}</h1></center>\r\n<hr><center>nginx</center>\r\n</body>\r\n</html>\r\n`);
}

// End offsets are exclusive. Retain the Original Nginx overflow checks,
// mixed unsatisfied members and rejection of repeated-range amplification.
export function selectOriginalFileRanges(value: string, byteLength: number, maxRanges?: number): RangeSelection {
  if (value.length < 7 || !/^bytes=/i.test(value)) return 'ignore';
  const entries = value.slice(6).split(',', maxRanges === undefined ? undefined : maxRanges + 1);
  if (maxRanges !== undefined && entries.length > maxRanges) return 'ignore';

  const result: ByteRange[] = [];
  const limit = 9223372036854775807n;
  const total = BigInt(byteLength);
  let selectedLength = 0;
  for (const entry of entries) {
    const match = /^ *(?:(\d+) *- *(\d*)|-(\d+)) *$/.exec(entry);
    if (!match) return 'unsatisfied';
    let start: bigint;
    let end: bigint;
    if (match[3] !== undefined) {
      const suffix = BigInt(match[3]);
      if (suffix > limit) return 'unsatisfied';
      start = suffix < total ? total - suffix : 0n;
      end = total;
    } else {
      start = BigInt(match[1]!);
      const last = match[2] ? BigInt(match[2]) : null;
      if (start > limit || (last !== null && last > limit)) return 'unsatisfied';
      end = last === null || last >= total ? total : last + 1n;
    }
    if (start < end) {
      const range = { start: Number(start), end: Number(end) };
      result.push(range);
      selectedLength += range.end - range.start;
    } else if (start === 0n) {
      return 'ignore';
    }
  }
  if (!result.length) return 'unsatisfied';
  return selectedLength > byteLength ? 'ignore' : result;
}

export function originalFileRangeReply(
  selection: RangeSelection,
  byteLength: number,
  contentType: string,
  head: boolean,
  readBytes: () => Buffer
): FileReply {
  if (selection === 'ignore') {
    return { status: 200, headers: {
      'content-type': contentType, 'content-length': String(byteLength), 'accept-ranges': 'bytes'
    }, bytes: head ? Buffer.alloc(0) : readBytes() };
  }
  if (selection === 'unsatisfied') {
    const bytes = originalFileErrorBody(416, 'Requested Range Not Satisfiable');
    return { status: 416, headers: {
      'content-type': 'text/html; charset=utf-8', 'content-length': String(bytes.length),
      'content-range': 'bytes */' + byteLength
    }, bytes };
  }

  const formatRange = ({ start, end }: ByteRange) => `bytes ${start}-${end - 1}/${byteLength}`;
  if (selection.length === 1) {
    const range = selection[0]!;
    return { status: 206, headers: {
      'content-type': contentType, 'content-length': String(range.end - range.start),
      'content-range': formatRange(range)
    }, bytes: head ? Buffer.alloc(0) : readBytes().subarray(range.start, range.end) };
  }

  const boundary = randomBytes(8).readBigUInt64BE().toString().padStart(20, '0');
  const partType = contentType.replace(/[\r\n]/g, '');
  const parts = selection.map(range => ({
    ...range,
    header: Buffer.from(`\r\n--${boundary}\r\nContent-Type: ${partType}\r\nContent-Range: ${formatRange(range)}\r\n\r\n`)
  }));
  const closing = Buffer.from(`\r\n--${boundary}--\r\n`);
  const length = parts.reduce((sum, part) => sum + part.header.length + part.end - part.start, closing.length);
  const bytes = head ? Buffer.alloc(0) : readBytes();
  return { status: 206, headers: {
    'content-type': 'multipart/byteranges; boundary=' + boundary, 'content-length': String(length)
  }, bytes: head ? bytes : Buffer.concat([...parts.flatMap(part => [
    part.header, bytes.subarray(part.start, part.end)
  ]), closing], length) };
}
