import assert from "node:assert/strict";
import iconv from "iconv-lite";
import { encodeUtf32, encodeIbm037 } from "../fixtures/encodings.js";
import type { BookletWorkspace } from "./workspace.js";
import type { BookletDocuments } from "./schema-fallback.js";
import type { EncodingExamples } from "./encodings.js";

export async function checkEncodingFailures(
  workspace: BookletWorkspace,
  { validBookletXml }: BookletDocuments,
  { utf16BookletXml, utf32BookletXml, shiftJisBookletXml }: EncodingExamples
): Promise<void> {
  const { tenantKey, createValidationWorkspace, requestJson } = workspace;
  const utf16EncodingMismatchBytes = Buffer.concat([
    Buffer.from([0xff, 0xfe]),
    Buffer.from(validBookletXml, "utf16le")
  ]);
  const utf32EncodingMismatchXml = validBookletXml.replace(
    /encoding=["']utf-8["']/i,
    'encoding="UTF-16"'
  );
  const utf32EncodingMismatchBytes = Buffer.concat([
    Buffer.from([0x00, 0x00, 0xfe, 0xff]),
    encodeUtf32(utf32EncodingMismatchXml, "big-endian")
  ]);
  const unsupportedEncodingXml = validBookletXml.replace(
    /encoding=["']utf-8["']/i,
    'encoding="x-testcenter-unknown"'
  );
  const iconvTransportEncodingXml = validBookletXml.replace(
    /encoding=["']utf-8["']/i,
    'encoding="base64"'
  );
  const invalidUtf7EncodingXml = validBookletXml.replace(
    /encoding=["']utf-8["']/i,
    'encoding="UTF-7"'
  ).replace("<Label>Sample booklet</Label>", "<Label>+AOQ/-</Label>");
  const ibm037EncodingMismatchXml = validBookletXml.replace(
    /encoding=["']utf-8["']/i,
    'encoding="UTF-8"'
  );
  const invalidEncodedBookletBytes = (
    sourceDocument: string,
    marker: string,
    invalidBytes: Buffer,
    encode: (value: string) => Buffer
  ): Buffer => {
    const markerOffset = sourceDocument.indexOf(marker);
    assert.notEqual(markerOffset, -1, `Missing encoding marker '${marker}'.`);
    return Buffer.concat([
      encode(sourceDocument.slice(0, markerOffset)),
      invalidBytes,
      encode(sourceDocument.slice(markerOffset + marker.length))
    ]);
  };
  const invalidUtf8BookletBytes = invalidEncodedBookletBytes(
    validBookletXml,
    "Sample booklet",
    Buffer.from([0xc3, 0x28]),
    value => Buffer.from(value, "utf8")
  );
  const invalidDefaultUtf8BookletBytes = invalidEncodedBookletBytes(
    validBookletXml.replace(/^<\?xml[^>]*>\s*/i, ""),
    "Sample booklet",
    Buffer.from([0xe2, 0x28, 0xa1]),
    value => Buffer.from(value, "utf8")
  );
  const invalidUtf16BookletBytes = Buffer.concat([
    Buffer.from([0xff, 0xfe]),
    invalidEncodedBookletBytes(
      utf16BookletXml,
      "Sample booklet",
      Buffer.from([0x00, 0xd8]),
      value => Buffer.from(value, "utf16le")
    )
  ]);
  const invalidUtf32CodePoint = Buffer.alloc(4);
  invalidUtf32CodePoint.writeUInt32LE(0x110000);
  const invalidUtf32BookletBytes = Buffer.concat([
    Buffer.from([0xff, 0xfe, 0x00, 0x00]),
    invalidEncodedBookletBytes(
      utf32BookletXml,
      "Sample booklet",
      invalidUtf32CodePoint,
      value => encodeUtf32(value, "little-endian")
    )
  ]);
  const invalidShiftJisBookletBytes = invalidEncodedBookletBytes(
    shiftJisBookletXml,
    "東京の試験",
    Buffer.from([0x82, 0x20]),
    value => iconv.encode(value, "shift_jis")
  );
  const invalidEncodingByteCases = [
    ...[
      { encoding: "IBM857", bytes: [0xd5, 0xe7, 0xf2] },
      { encoding: "IBM864", bytes: [0x9b, 0x9c, 0x9f, 0xa6, 0xa7, 0xff] },
      { encoding: "IBM869", bytes: [0x80, 0x81, 0x82, 0x83, 0x84, 0x85, 0x87, 0x93, 0x94] }
    ].flatMap(({ encoding, bytes }) => bytes.map(byte => ({
      fileName: `invalid-${encoding.toLowerCase()}-${byte.toString(16)}-booklet.xml`,
      bytes: invalidEncodedBookletBytes(
        validBookletXml.replace(/encoding=["']utf-8["']/i, `encoding="${encoding}"`),
        "Sample booklet", Buffer.from([byte]), value => iconv.encode(value, encoding)
      )
    }))),
    {
      fileName: "invalid-utf-8-original-booklet.xml",
      bytes: invalidUtf8BookletBytes
    },
    {
      fileName: "invalid-default-utf-8-original-booklet.xml",
      bytes: invalidDefaultUtf8BookletBytes
    },
    {
      fileName: "invalid-utf-16-original-booklet.xml",
      bytes: invalidUtf16BookletBytes
    },
    {
      fileName: "invalid-utf-32-original-booklet.xml",
      bytes: invalidUtf32BookletBytes
    },
    {
      fileName: "invalid-shift-jis-original-booklet.xml",
      bytes: invalidShiftJisBookletBytes
    }
  ];
  for (const encodingDiagnosticCase of [
    {
      fileName: "utf-16le-declared-utf-8-original-booklet.xml",
      sourceDocument: `data:application/xml;base64,${utf16EncodingMismatchBytes.toString("base64")}`,
      diagnosticCode: "source_document_xml_encoding_mismatch"
    },
    {
      fileName: "utf-32be-declared-utf-16-original-booklet.xml",
      sourceDocument: `data:application/xml,${Array.from(
        utf32EncodingMismatchBytes,
        byte => `%${byte.toString(16).padStart(2, "0")}`
      ).join("")}`,
      diagnosticCode: "source_document_xml_encoding_mismatch"
    },
    {
      fileName: "unsupported-encoding-original-booklet.xml",
      sourceDocument: `data:application/xml;base64,${Buffer.from(
        unsupportedEncodingXml,
        "utf8"
      ).toString("base64")}`,
      diagnosticCode: "source_document_xml_encoding_unsupported"
    },
    {
      fileName: "iconv-transport-encoding-original-booklet.xml",
      sourceDocument: `data:application/xml;base64,${Buffer.from(
        iconvTransportEncodingXml,
        "utf8"
      ).toString("base64")}`,
      diagnosticCode: "source_document_xml_encoding_unsupported"
    },
    {
      fileName: "utf-7-encoding-original-booklet.xml",
      sourceDocument: `data:application/xml;base64,${Buffer.from(
        invalidUtf7EncodingXml,
        "utf8"
      ).toString("base64")}`,
      diagnosticCode: "source_document_xml_encoding_invalid_bytes"
    },
    {
      fileName: "ibm037-declared-utf-8-original-booklet.xml",
      sourceDocument: `data:application/xml;base64,${encodeIbm037(
        ibm037EncodingMismatchXml
      ).toString("base64")}`,
      diagnosticCode: "source_document_xml_encoding_mismatch"
    },
    ...invalidEncodingByteCases.map(({ fileName, bytes }) => ({
      fileName,
      sourceDocument: `data:application/xml;base64,${bytes.toString("base64")}`,
      diagnosticCode: "source_document_xml_encoding_invalid_bytes"
    }))
  ]) {
    const validationWorkspaceKey = await createValidationWorkspace(
      encodingDiagnosticCase.fileName
    );
    const sourcePackage = await requestJson<{
      sourcePackage: { sourcePackageId: string };
    }>(`/api/v1/tenants/${tenantKey}/workspaces/${validationWorkspaceKey}/source-packages`, {
      method: "POST",
      body: {
        fileName: encodingDiagnosticCase.fileName,
        mediaType: "application/xml",
        sourceDocument: encodingDiagnosticCase.sourceDocument
      }
    });
    assert.equal(sourcePackage.status, 201, encodingDiagnosticCase.fileName);
    const importResult = await requestJson<{
      importJob: {
        status: string;
        diagnostics: Array<{ code: string; message: string }>;
      };
      stagedContentRelease: null;
    }>(`/api/v1/tenants/${tenantKey}/workspaces/${validationWorkspaceKey}/import-jobs`, {
      method: "POST",
      body: { sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId }
    });
    assert.equal(importResult.status, 201, encodingDiagnosticCase.fileName);
    assert.equal(
      importResult.body.importJob.status,
      "failed",
      encodingDiagnosticCase.fileName
    );
    assert.ok(
      importResult.body.importJob.diagnostics.some(
        diagnostic =>
          diagnostic.code === encodingDiagnosticCase.diagnosticCode &&
          diagnostic.message.includes(encodingDiagnosticCase.fileName)
      ),
      encodingDiagnosticCase.fileName
    );
    assert.equal(importResult.body.stagedContentRelease, null);
  }
  for (const malformedCase of [
    {
      fileName: "malformed-original-booklet.xml",
      sourceDocument: validBookletXml.replace(/<\/Booklet>\s*$/, ""),
      diagnosticCode: "source_document_xml_malformed"
    },
    {
      fileName: "doctype-original-booklet.xml",
      sourceDocument: validBookletXml.replace(
        /(<\?xml[^>]*\?>)/,
        '$1\n<!DOCTYPE Booklet [<!ENTITY unsafe "not-expanded">]>'
      ),
      diagnosticCode: "source_document_xml_doctype_unsupported"
    },
    {
      fileName: "wrong-schema-original-booklet.xml",
      sourceDocument: validBookletXml.replace("vo_Booklet.xsd", "vo_Unit.xsd"),
      diagnosticCode: "testcenter_xml_schema_reference_invalid"
    }
  ]) {
    const validationWorkspaceKey = await createValidationWorkspace(
      malformedCase.fileName
    );
    const sourcePackage = await requestJson<{
      sourcePackage: { sourcePackageId: string };
    }>(`/api/v1/tenants/${tenantKey}/workspaces/${validationWorkspaceKey}/source-packages`, {
      method: "POST",
      body: {
        fileName: malformedCase.fileName,
        mediaType: "application/xml",
        sourceDocument: malformedCase.sourceDocument
      }
    });
    const importResult = await requestJson<{
      importJob: { status: string; diagnostics: Array<{ code: string }> };
      stagedContentRelease: null;
    }>(`/api/v1/tenants/${tenantKey}/workspaces/${validationWorkspaceKey}/import-jobs`, {
      method: "POST",
      body: { sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId }
    });
    assert.equal(importResult.body.importJob.status, "failed", malformedCase.fileName);
    assert.ok(
      importResult.body.importJob.diagnostics.some(
        diagnostic => diagnostic.code === malformedCase.diagnosticCode
      ),
      malformedCase.fileName
    );
    assert.equal(importResult.body.stagedContentRelease, null);
  }
}
