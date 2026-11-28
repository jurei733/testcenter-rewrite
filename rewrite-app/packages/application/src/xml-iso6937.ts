// ISO_6937 mappings measured against iconv in the pinned Original PHP runtime.
// Bytes below 0xA0 map directly. NUL marks unassigned bytes in this upper table.
const singleByteCharacters =
  "\u00A0¡¢£\0¥\0§¤‘“«←↑→↓" + // A0–AF
  "°±²³×µ¶·÷’”»¼½¾¿" +       // B0–BF
  "\0".repeat(16) +            // C0–CF: see the accent rows
  "—¹®©™♪¬¦\0\0\0\0⅛⅜⅝⅞" + // D0–DF
  "ΩÆÐªĦ\0ĲĿŁØŒºÞŦŊŉ" +     // E0–EF
  "ĸæđðħıĳŀłøœßþŧŋ\u00AD";   // F0–FF

// Each row lists the permitted trailing bytes and their corresponding
// Unicode characters in the same order. A leading space is a valid trail.
const accentRows = new Map<number, readonly [trails: string, characters: string]>([
  [0xc1, ["AEIOUaeiou", "ÀÈÌÒÙàèìòù"]],
  [0xc2, [" ACEILNORSUYZaceilnorsuyz", "´ÁĆÉÍĹŃÓŔŚÚÝŹáćéíĺńóŕśúýź"]],
  [0xc3, ["ACEGHIJOSUWYaceghijosuwy", "ÂĈÊĜĤÎĴÔŜÛŴŶâĉêĝĥîĵôŝûŵŷ"]],
  [0xc4, ["AINOUainou", "ÃĨÑÕŨãĩñõũ"]],
  [0xc5, [" AEIOUaeiou", "¯ĀĒĪŌŪāēīōū"]],
  [0xc6, [" AGUagu", "˘ĂĞŬăğŭ"]],
  [0xc7, [" CEGIZcegz", "˙ĊĖĠİŻċėġż"]],
  [0xc8, [" AEIOUYaeiouy", "¨ÄËÏÖÜŸäëïöüÿ"]],
  [0xca, [" AUau", "˚ÅŮåů"]],
  [0xcb, [" CGKLNRSTcgklnrst", "¸ÇĢĶĻŅŖŞŢçģķļņŗşţ"]],
  [0xcd, [" OUou", "˝ŐŰőű"]],
  [0xce, [" AEIUaeiu", "˛ĄĘĮŲąęįų"]],
  [0xcf, [" CDELNRSTZcdelnrstz", "ˇČĎĚĽŇŘŠŤŽčďěľňřšťž"]]
]);

// The Original recognizes ISO_6937 and rejects the hyphenated ISO-6937.
export const isIso6937XmlEncoding = (declaredEncoding: string): boolean =>
  declaredEncoding.toLowerCase() === "iso_6937";

const scanIso6937XmlBytes = (bytes: Buffer, append?: (codePoint: number) => void): boolean => {
  for (let offset = 0; offset < bytes.length;) {
    const byte = bytes[offset++]!;
    if (byte < 0xa0) {
      append?.(byte);
      continue;
    }

    let codePoint = singleByteCharacters.charCodeAt(byte - 0xa0);
    if (byte >= 0xc0 && byte <= 0xcf) {
      const row = accentRows.get(byte);
      if (!row || offset === bytes.length) return false;
      const trail = String.fromCharCode(bytes[offset++]!);
      codePoint = row[1].charCodeAt(row[0].indexOf(trail));
    }
    // Unassigned single bytes map to NUL above. Absent trails yield NaN.
    if (!codePoint) return false;
    append?.(codePoint);
  }
  return true;
};

export const isValidIso6937XmlBytes = (bytes: Buffer): boolean =>
  scanIso6937XmlBytes(bytes);

export const decodeIso6937XmlBytes = (bytes: Buffer): string | null => {
  let output = "";
  const chunk: number[] = [];
  if (!scanIso6937XmlBytes(bytes, codePoint => {
    chunk.push(codePoint);
    if (chunk.length === 8192) {
      output += String.fromCharCode(...chunk);
      chunk.length = 0;
    }
  })) return null;
  return output + String.fromCharCode(...chunk);
};
