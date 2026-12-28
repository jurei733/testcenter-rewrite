import type { ImportJobDiagnostic } from "@testcenter-rewrite-app/domain";
import { TextDecoder } from "node:util";
import { createImportDiagnostic } from "../import-diagnostic.js";
import {
  detectSourceTextByteEncoding,
  normalizeSourceTextEncodingName,
  readDeclaredXmlEncoding
} from "../source/source-text-signature.js";
import type { SourceTextByteEncoding } from "../source/source-text-signature.js";
import {
  ICONV_XML_ENCODING_NAMES,
  ISO_8859_1_ENCODING_NAMES,
  isSupportedEbcdicEncodingName,
  isSupportedSourceTextEncoding,
  readSourceTextMimeCharset
} from "../source/source-text.js";
import { getIso2022XmlEncoding, isValidIso2022XmlBytes } from "../xml-iso2022.js";
import { isIso6937XmlEncoding, isValidIso6937XmlBytes } from "../xml-iso6937.js";
import { decodeLegacyXmlEncodingAlias, isLegacyXmlEncodingAlias } from "../xml-legacy-aliases.js";
import { decodeUtf7XmlBytes, isUtf7XmlEncoding } from "../xml-utf7.js";

export const isXmlEncodingCompatibleWithDetectedBytes = (
  declaredEncoding: string,
  detectedEncoding: SourceTextByteEncoding
): boolean => {
  const normalizedDeclaredEncoding =
    normalizeSourceTextEncodingName(declaredEncoding);
  switch (detectedEncoding) {
    case "utf-8":
      return ["utf-8", "utf8"].includes(normalizedDeclaredEncoding);
    case "utf-16le":
      return [
        "utf-16",
        "utf16",
        "utf-16le",
        "utf16le",
        "ucs-2",
        "ucs2",
        "iso-10646-ucs-2"
      ].includes(normalizedDeclaredEncoding);
    case "utf-16be":
      return [
        "utf-16",
        "utf16",
        "utf-16be",
        "utf16be",
        "ucs-2",
        "ucs2",
        "iso-10646-ucs-2"
      ].includes(normalizedDeclaredEncoding);
    case "utf-32le":
      return [
        "utf-32",
        "utf32",
        "utf-32le",
        "utf32le",
        "ucs-4",
        "ucs4",
        "iso-10646-ucs-4"
      ].includes(normalizedDeclaredEncoding);
    case "utf-32be":
      return [
        "utf-32",
        "utf32",
        "utf-32be",
        "utf32be",
        "ucs-4",
        "ucs4",
        "iso-10646-ucs-4"
      ].includes(normalizedDeclaredEncoding);
    case "ibm037":
      return isSupportedEbcdicEncodingName(normalizedDeclaredEncoding);
  }
};

const isValidUtf32ByteSequence = (
  bytes: Buffer,
  byteOrder: "little-endian" | "big-endian"
): boolean => {
  if (bytes.length % 4 !== 0) {
    return false;
  }
  for (let offset = 0; offset < bytes.length; offset += 4) {
    const codePoint =
      byteOrder === "little-endian"
        ? bytes.readUInt32LE(offset)
        : bytes.readUInt32BE(offset);
    if (
      codePoint > 0x10ffff ||
      (codePoint >= 0xd800 && codePoint <= 0xdfff)
    ) {
      return false;
    }
  }
  return true;
};

const hasValidXmlByteSequence = (
  bytes: Buffer,
  decodedSourceDocument: string,
  externalEncoding?: string | null
): boolean => {
  const detectedEncoding = detectSourceTextByteEncoding(bytes);
  const declaredEncoding =
    readDeclaredXmlEncoding(decodedSourceDocument) ?? externalEncoding ?? null;
  const normalizedDeclaredEncoding = declaredEncoding
    ? normalizeSourceTextEncodingName(declaredEncoding)
    : null;
  const encodedBytes = detectedEncoding
    ? bytes.subarray(detectedEncoding.byteOffset)
    : bytes;
  const effectiveEncoding = detectedEncoding?.encoding ??
    normalizedDeclaredEncoding ??
    "utf-8";

  // The byte order is shared with UTF-16, but UCS-2 has no surrogate pairs.
  if (declaredEncoding && /^ucs[-_]2[bl]e$/i.test(declaredEncoding) && /[\u{10000}-\u{10ffff}]/u.test(decodedSourceDocument)) {
    return false;
  }
  if (effectiveEncoding === "ibm037" || ISO_8859_1_ENCODING_NAMES.has(effectiveEncoding)) {
    return true;
  }
  if (
    [
      "utf-32",
      "utf32",
      "utf-32le",
      "utf32le",
      "ucs-4",
      "ucs4",
      "iso-10646-ucs-4"
    ].includes(effectiveEncoding)
  ) {
    return isValidUtf32ByteSequence(encodedBytes, "little-endian");
  }
  if (["utf-32be", "utf32be"].includes(effectiveEncoding)) {
    return isValidUtf32ByteSequence(encodedBytes, "big-endian");
  }
  if (isSupportedEbcdicEncodingName(effectiveEncoding)) {
    return true;
  }
  if (isUtf7XmlEncoding(effectiveEncoding)) {
    return decodeUtf7XmlBytes(encodedBytes) !== null;
  }
  if (!detectedEncoding && declaredEncoding && isIso6937XmlEncoding(declaredEncoding)) {
    return isValidIso6937XmlBytes(encodedBytes);
  }
  const iso2022Encoding = getIso2022XmlEncoding(effectiveEncoding);
  if (iso2022Encoding) {
    return isValidIso2022XmlBytes(encodedBytes, iso2022Encoding);
  }
  if (isLegacyXmlEncodingAlias(effectiveEncoding)) {
    return decodeLegacyXmlEncodingAlias(encodedBytes, effectiveEncoding) !== null;
  }
  if (ICONV_XML_ENCODING_NAMES.has(effectiveEncoding)) {
    // These single-byte pages cannot encode an authored U+FFFD. Some have
    // undefined bytes that iconv substitutes with it; reject before parsing.
    return !decodedSourceDocument.includes("\uFFFD");
  }

  try {
    new TextDecoder(effectiveEncoding, { fatal: true }).decode(encodedBytes);
    return true;
  } catch {
    // Unsupported names are diagnosed separately. A supported decoder that
    // throws here found an incomplete or invalid byte sequence.
    return !isSupportedSourceTextEncoding(effectiveEncoding);
  }
};

export const validateXmlEncoding = (
  bytes: Buffer,
  decodedSourceDocument: string,
  sourceFileName: string,
  mediaType?: string
): ImportJobDiagnostic[] => {
  const detectedEncoding = detectSourceTextByteEncoding(bytes)?.encoding;
  const declaredXmlEncoding = readDeclaredXmlEncoding(decodedSourceDocument);
  const declaredEncoding =
    declaredXmlEncoding ??
    readSourceTextMimeCharset(mediaType) ??
    null;
  if (!declaredEncoding) {
    return hasValidXmlByteSequence(bytes, decodedSourceDocument)
      ? []
      : [
          createImportDiagnostic(
            "source_document_xml_encoding_invalid_bytes",
            `Source package '${sourceFileName}' contains an invalid byte sequence for XML encoding '${detectedEncoding?.toUpperCase() ?? "UTF-8"}'.`
          )
        ];
  }

  const normalizedEncoding = normalizeSourceTextEncodingName(declaredEncoding);
  if (!isSupportedSourceTextEncoding(declaredEncoding) ||
      (!declaredXmlEncoding &&
       (getIso2022XmlEncoding(normalizedEncoding) || isUtf7XmlEncoding(normalizedEncoding)))) {
    return [
      createImportDiagnostic(
        "source_document_xml_encoding_unsupported",
        `Source package '${sourceFileName}' declares unsupported XML encoding '${declaredEncoding}'.`
      )
    ];
  }

  const diagnostics: ImportJobDiagnostic[] = [];
  if (
    !hasValidXmlByteSequence(bytes, decodedSourceDocument, declaredEncoding)
  ) {
    diagnostics.push(
      createImportDiagnostic(
        "source_document_xml_encoding_invalid_bytes",
        `Source package '${sourceFileName}' contains an invalid byte sequence for XML encoding '${declaredEncoding}'.`
      )
    );
  }

  if (
    !detectedEncoding ||
    isXmlEncodingCompatibleWithDetectedBytes(declaredEncoding, detectedEncoding)
  ) {
    return diagnostics;
  }

  diagnostics.push(
    createImportDiagnostic(
      "source_document_xml_encoding_mismatch",
      `Source package '${sourceFileName}' declares XML encoding '${declaredEncoding}', but its byte order mark or leading XML byte signature identifies '${detectedEncoding.toUpperCase()}'.`
    )
  );
  return diagnostics;
};
