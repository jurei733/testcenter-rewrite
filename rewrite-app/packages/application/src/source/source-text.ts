import iconv from "iconv-lite";
import type { SourcePackage } from "@testcenter-rewrite-app/domain";
import { TextDecoder } from "node:util";
import {
  IBM037_ENCODING_NAMES,
  IBM037_TO_UNICODE,
  IBM1140_ENCODING_NAMES,
  IBM1141_ENCODING_NAMES,
  IBM273_ENCODING_NAMES,
  IBM273_TO_UNICODE,
  IBM500_ENCODING_NAMES,
  IBM500_TO_UNICODE,
  decodeEbcdicBytes
} from "./ebcdic.js";
import { decodePersistedSourceDocument } from "./source-document.js";
import {
  decodeUtf32Bytes,
  detectSourceTextByteEncoding,
  normalizeSourceTextEncodingName,
  readDeclaredXmlEncoding,
  stripTextByteOrderMark
} from "./source-text-signature.js";
import { decodeIso2022XmlBytes, getIso2022XmlEncoding } from "../xml-iso2022.js";
import { decodeIso6937XmlBytes, isIso6937XmlEncoding } from "../xml-iso6937.js";
import { decodeLegacyXmlEncodingAlias, isLegacyXmlEncodingAlias } from "../xml-legacy-aliases.js";
import { composeTcvnXmlText } from "../xml-tcvn.js";
import { decodeUtf7XmlBytes, isUtf7XmlEncoding } from "../xml-utf7.js";

// Node's WHATWG TextDecoder intentionally supports only the browser encoding
// set. Original Testcenter XML is decoded by libxml/iconv and can therefore use
// registered legacy encodings outside that set. Keep this fallback explicitly
// allowlisted so iconv-lite's transport codecs (for example base64 and hex)
// cannot become XML declaration encodings by accident. UTF-7 has a separate
// strict XML-only decoder rather than iconv-lite's permissive transport path.
export const ICONV_XML_ENCODING_NAMES = new Map<string, string>([
  // Node's EUC-KR decoder omits the extended Hangul syllables of CP949.
  ["cp949", "cp949"],
  ["iso-8859-10", "iso-8859-10"],
  ["iso-ir-157", "iso-8859-10"],
  ["l6", "iso-8859-10"],
  ["csisolatin6", "iso-8859-10"],
  ["latin6", "iso-8859-10"],
  ["iso-8859-14", "iso-8859-14"],
  ["iso-ir-199", "iso-8859-14"],
  ["latin8", "iso-8859-14"],
  ["iso-celtic", "iso-8859-14"],
  ["l8", "iso-8859-14"],
  ["csiso885914", "iso-8859-14"],
  ["iso-8859-16", "iso-8859-16"],
  ["iso8859-16", "iso-8859-16"],
  ["iso-ir-226", "iso-8859-16"],
  ["latin10", "iso-8859-16"],
  ["l10", "iso-8859-16"],
  ["koi8-t", "koi8-t"],
  ["ibm1125", "cp1125"],
  ["ibm737", "cp737"],
  ["ibm720", "cp720"],
  ["mac-cyrillic", "maccyrillic"],
  ["viscii", "viscii"],
  ["tcvn", "tcvn"],
  ["tcvn-5712", "tcvn"],
  ["tcvn5712-1", "tcvn"],
  ["pt154", "pt154"],
  ["rk1048", "rk1048"],
  ["strk1048-2002", "rk1048"],
  ["georgian-ps", "georgianps"],
  ["hp-roman8", "hproman8"],
  ["roman8", "hproman8"],
  ["r8", "hproman8"],
  ["cshproman8", "hproman8"],
  ["437", "cp437"],
  ["cp437", "cp437"],
  ["ibm437", "cp437"],
  ["cspc8codepage437", "cp437"],
  ["775", "cp775"],
  ["cp775", "cp775"],
  ["ibm775", "cp775"],
  ["cspc775baltic", "cp775"],
  ["850", "cp850"],
  ["cp850", "cp850"],
  ["ibm850", "cp850"],
  ["cspc850multilingual", "cp850"],
  ["852", "cp852"],
  ["cp852", "cp852"],
  ["ibm852", "cp852"],
  ["cspcp852", "cp852"],
  ["858", "cp858"],
  ["cp858", "cp858"],
  ["ibm00858", "cp858"],
  ["ibm858", "cp858"],
  ["ccsid00858", "cp858"],
  ["pc-multilingual-850+euro", "cp858"],
  ["855", "cp855"],
  ["cp855", "cp855"],
  ["ibm855", "cp855"],
  ["csibm855", "cp855"],
  ["857", "cp857"],
  ["cp857", "cp857"],
  ["ibm857", "cp857"],
  ["csibm857", "cp857"],
  ["860", "cp860"],
  ["cp860", "cp860"],
  ["ibm860", "cp860"],
  ["csibm860", "cp860"],
  ["861", "cp861"],
  ["cp861", "cp861"],
  ["cp-is", "cp861"],
  ["ibm861", "cp861"],
  ["csibm861", "cp861"],
  ["862", "cp862"],
  ["cp862", "cp862"],
  ["ibm862", "cp862"],
  ["cspc862latinhebrew", "cp862"],
  ["863", "cp863"],
  ["cp863", "cp863"],
  ["ibm863", "cp863"],
  ["csibm863", "cp863"],
  ["cp864", "cp864"],
  ["ibm864", "cp864"],
  ["csibm864", "cp864"],
  ["865", "cp865"],
  ["cp865", "cp865"],
  ["ibm865", "cp865"],
  ["csibm865", "cp865"],
  ["869", "cp869"],
  ["cp869", "cp869"],
  ["cp-gr", "cp869"],
  ["ibm869", "cp869"],
  ["csibm869", "cp869"]
]);

export const isSupportedEbcdicEncodingName = (normalizedEncoding: string): boolean =>
  [
    ...IBM037_ENCODING_NAMES,
    ...IBM273_ENCODING_NAMES,
    ...IBM500_ENCODING_NAMES,
    ...IBM1140_ENCODING_NAMES,
    ...IBM1141_ENCODING_NAMES
  ].includes(normalizedEncoding);

// Original libxml keeps ISO-8859-1's C1 code points. WHATWG TextDecoder
// treats these aliases as Windows-1252 instead.
export const ISO_8859_1_ENCODING_NAMES = new Set([
  "iso-8859-1", "iso8859-1", "latin1", "latin-1", "cp819", "ibm819",
  "iso88591", "iso-ir-100", "l1", "csisolatin1"
]);

const decodeSourceTextBytesWithDeclaredEncoding = (
  bytes: Buffer,
  declaredEncoding: string
): string | null => {
  const normalizedEncoding = normalizeSourceTextEncodingName(declaredEncoding);
  if (isLegacyXmlEncodingAlias(normalizedEncoding)) {
    return decodeLegacyXmlEncodingAlias(bytes, normalizedEncoding);
  }
  if (isUtf7XmlEncoding(normalizedEncoding)) {
    const decoded = decodeUtf7XmlBytes(bytes);
    return decoded === null ? null : stripTextByteOrderMark(decoded);
  }
  if (isIso6937XmlEncoding(declaredEncoding)) {
    return decodeIso6937XmlBytes(bytes);
  }
  if (ISO_8859_1_ENCODING_NAMES.has(normalizedEncoding)) {
    return bytes.toString("latin1");
  }
  if (
    ["windows-1252", "windows1252", "cp1252"].includes(normalizedEncoding)
  ) {
    return new TextDecoder("windows-1252").decode(bytes);
  }
  if (IBM037_ENCODING_NAMES.includes(normalizedEncoding)) {
    return decodeEbcdicBytes(bytes, IBM037_TO_UNICODE);
  }
  if (IBM273_ENCODING_NAMES.includes(normalizedEncoding)) {
    return decodeEbcdicBytes(bytes, IBM273_TO_UNICODE);
  }
  if (IBM500_ENCODING_NAMES.includes(normalizedEncoding)) {
    return decodeEbcdicBytes(bytes, IBM500_TO_UNICODE);
  }
  if (IBM1140_ENCODING_NAMES.includes(normalizedEncoding)) {
    return decodeEbcdicBytes(bytes, IBM037_TO_UNICODE, true);
  }
  if (IBM1141_ENCODING_NAMES.includes(normalizedEncoding)) {
    return decodeEbcdicBytes(bytes, IBM273_TO_UNICODE, true);
  }
  if (
    [
      "utf-16",
      "utf-16le",
      "utf16",
      "utf16le",
      "ucs-2",
      "ucs2",
      "iso-10646-ucs-2"
    ].includes(normalizedEncoding)
  ) {
    return stripTextByteOrderMark(new TextDecoder("utf-16le").decode(bytes));
  }
  if (["utf-16be", "utf16be"].includes(normalizedEncoding)) {
    return stripTextByteOrderMark(new TextDecoder("utf-16be").decode(bytes));
  }
  if (
    [
      "utf-32",
      "utf-32le",
      "utf32",
      "utf32le",
      "ucs-4",
      "ucs4",
      "iso-10646-ucs-4"
    ].includes(normalizedEncoding)
  ) {
    return decodeUtf32Bytes(bytes, "little-endian");
  }
  if (["utf-32be", "utf32be"].includes(normalizedEncoding)) {
    return decodeUtf32Bytes(bytes, "big-endian");
  }

  try {
    return stripTextByteOrderMark(
      new TextDecoder(normalizedEncoding).decode(bytes)
    );
  } catch {
    const iconvEncoding = ICONV_XML_ENCODING_NAMES.get(normalizedEncoding);
    if (!iconvEncoding) return null;
    const decoded = stripTextByteOrderMark(iconv.decode(bytes, iconvEncoding));
    // Match the Original's libxml tables where iconv-lite uses other glyphs
    // or preserves undefined codes as C1 control characters.
    switch (iconvEncoding) {
      case "cp1125":
        return decoded.replaceAll("·", "÷").replaceAll("√", "±");
      case "cp720":
        return decoded.replace(/[\u0080\u0081\u0084\u0086\u008D-\u0090]/gu, "\uFFFD");
      case "maccyrillic":
        return decoded.replaceAll("¢", "Ґ").replaceAll("∂", "ґ");
      case "tcvn":
        return composeTcvnXmlText(decoded);
      default:
        return decoded;
    }
  }
};

export const isSupportedSourceTextEncoding = (declaredEncoding: string): boolean =>
  Boolean(getIso2022XmlEncoding(normalizeSourceTextEncodingName(declaredEncoding))) ||
  decodeSourceTextBytesWithDeclaredEncoding(Buffer.alloc(0), declaredEncoding) !== null;

export const readSourceTextMimeCharset = (mediaType?: string): string | undefined =>
  mediaType?.match(/;\s*charset\s*=\s*["']?([^;"'\s]+)/i)?.[1];

export const decodeSourceTextBytes = (bytes: Buffer, mediaType?: string): string => {
  const detectedEncoding = detectSourceTextByteEncoding(bytes);
  if (detectedEncoding) {
    const encodedBytes = bytes.subarray(detectedEncoding.byteOffset);
    switch (detectedEncoding.encoding) {
      case "utf-8":
        return encodedBytes.toString("utf8");
      case "utf-16le":
        return stripTextByteOrderMark(
          new TextDecoder("utf-16le").decode(encodedBytes)
        );
      case "utf-16be":
        return stripTextByteOrderMark(
          new TextDecoder("utf-16be").decode(encodedBytes)
        );
      case "utf-32le":
        return decodeUtf32Bytes(encodedBytes, "little-endian");
      case "utf-32be":
        return decodeUtf32Bytes(encodedBytes, "big-endian");
      case "ibm037": {
        const declarationProbe = decodeEbcdicBytes(
          encodedBytes,
          IBM037_TO_UNICODE
        );
        const declaredEncoding = readDeclaredXmlEncoding(declarationProbe);
        if (
          declaredEncoding &&
          isSupportedEbcdicEncodingName(
            normalizeSourceTextEncodingName(declaredEncoding)
          )
        ) {
          return decodeSourceTextBytesWithDeclaredEncoding(
            encodedBytes,
            declaredEncoding
          )!;
        }
        return declarationProbe;
      }
    }
  }

  // Text in a comment or CDATA cannot declare the document's encoding.
  const declarationEnd = bytes.toString("latin1", 0, 5) === "<?xml"
    ? bytes.indexOf("?>", 5)
    : -1;
  const declaredXmlEncoding = declarationEnd === -1
    ? null
    : readDeclaredXmlEncoding(bytes.toString("latin1", 0, declarationEnd + 2));
  const iso2022Encoding = declaredXmlEncoding && getIso2022XmlEncoding(
    normalizeSourceTextEncodingName(declaredXmlEncoding)
  );
  if (iso2022Encoding) {
    return decodeIso2022XmlBytes(bytes, iso2022Encoding) ?? bytes.toString("utf8");
  }
  const declaredEncoding = declaredXmlEncoding ??
    readSourceTextMimeCharset(mediaType);
  if (declaredEncoding &&
      (declaredXmlEncoding || !isUtf7XmlEncoding(normalizeSourceTextEncodingName(declaredEncoding)))) {
    const decodedSourceDocument = decodeSourceTextBytesWithDeclaredEncoding(
      bytes,
      declaredEncoding
    );
    if (decodedSourceDocument !== null) {
      return decodedSourceDocument;
    }
  }

  return stripTextByteOrderMark(bytes.toString("utf8"));
};

export const readPersistedSourceText = (
  sourcePackage: SourcePackage,
  decodedDocument?: { mediaType: string; bytes: Buffer } | null
): string | null => {
  if (sourcePackage.sourceDocument === null) {
    return null;
  }
  if (!/^data:/i.test(sourcePackage.sourceDocument)) {
    return sourcePackage.sourceDocument;
  }
  const sourceBytes =
    decodedDocument === undefined
      ? decodePersistedSourceDocument(sourcePackage)
      : decodedDocument;
  return sourceBytes
    ? decodeSourceTextBytes(sourceBytes.bytes, sourceBytes.mediaType)
    : null;
};
