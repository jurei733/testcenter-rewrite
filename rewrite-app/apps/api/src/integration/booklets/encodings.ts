import assert from "node:assert/strict";
import iconv from "iconv-lite";
import {
  encodeUtf7XmlFixture,
  encodeIbm500,
  encodeUtf32,
  encodeIbm037,
  encodeIbm273,
  encodeIbm1141,
  encodeIbm1140
} from "../fixtures/encodings.js";
import type { BookletWorkspace } from "./workspace.js";
import type { BookletDocuments } from "./schema-fallback.js";

export async function checkSupportedEncodings(
  workspace: BookletWorkspace,
  { validBookletXml }: BookletDocuments
) {
  const {
    tenantKey,
    createValidationWorkspace,
    requestJson,
    uploadMinimalOriginalUnitDependencies
  } = workspace;
  const utf16BookletXml = validBookletXml.replace(
    /encoding=["']utf-8["']/i,
    'encoding="UTF-16"'
  );
  const utf16BigEndianBookletBytes = Buffer.from(
    utf16BookletXml,
    "utf16le"
  ).swap16();
  const utf32BookletXml = validBookletXml.replace(
    /encoding=["']utf-8["']/i,
    'encoding="UTF-32"'
  );
  const ucs2BookletXml = validBookletXml.replace(
    /encoding=["']utf-8["']/i,
    'encoding="ISO-10646-UCS-2"'
  );
  const ucs2BigEndianBookletBytes = Buffer.from(
    ucs2BookletXml,
    "utf16le"
  ).swap16();
  const ucs4BookletXml = validBookletXml.replace(
    /encoding=["']utf-8["']/i,
    'encoding="ISO-10646-UCS-4"'
  );
  const latin1BookletXml = validBookletXml
    .replace(/encoding=["']utf-8["']/i, 'encoding="ISO-8859-1"')
    .replace(
      "<Label>Sample booklet</Label>",
      "<Label>Prüfung für München</Label>"
    );
  const windows1252BookletXml = validBookletXml
    .replace(/encoding=["']utf-8["']/i, 'encoding="Windows-1252"')
    .replace("<Label>Sample booklet</Label>", "<Label>Preis \u0080</Label>");
  const iso885915BookletXml = validBookletXml
    .replace(/encoding=["']utf-8["']/i, 'encoding="ISO-8859-15"')
    .replace("<Label>Sample booklet</Label>", "<Label>Preis ¤</Label>");
  const iso885916BookletXml = validBookletXml
    .replace(/encoding=["']utf-8["']/i, 'encoding="ISO-8859-16"')
    .replace("<Label>Sample booklet</Label>", "<Label>Preț 12 €</Label>");
  const registeredLatinEncodingBooklets = [
    {
      fileSlug: "iso-8859-10",
      xmlEncodings: [
        "ISO-8859-10",
        "iso-ir-157",
        "l6",
        "csISOLatin6",
        "latin6"
      ],
      iconvEncoding: "iso-8859-10",
      displayLabel: "Próf á Íslandi: Þór"
    },
    {
      fileSlug: "iso-8859-14",
      xmlEncodings: [
        "ISO-8859-14",
        "iso-ir-199",
        "ISO_8859-14",
        "latin8",
        "iso-celtic",
        "l8",
        "csISO885914"
      ],
      iconvEncoding: "iso-8859-14",
      displayLabel: "Ŵyl Gymraeg yng Nghaerdydd"
    }
  ].flatMap(encodedCase =>
    encodedCase.xmlEncodings.map((xmlEncoding, aliasIndex) => ({
      fileName: `${encodedCase.fileSlug}-${aliasIndex + 1}-original-booklet.xml`,
      bytes: iconv.encode(
        validBookletXml
          .replace(
            /encoding=["']utf-8["']/i,
            `encoding="${xmlEncoding}"`
          )
          .replace(
            "<Label>Sample booklet</Label>",
            `<Label>${encodedCase.displayLabel}</Label>`
          ),
        encodedCase.iconvEncoding
      ),
      displayLabel: encodedCase.displayLabel
    }))
  );
  const cp850BookletXml = validBookletXml
    .replace(/encoding=["']utf-8["']/i, 'encoding="IBM850"')
    .replace(
      "<Label>Sample booklet</Label>",
      "<Label>Größe für Köln</Label>"
    );
  const cp437BookletXml = validBookletXml
    .replace(/encoding=["']utf-8["']/i, 'encoding="IBM437"')
    .replace(
      "<Label>Sample booklet</Label>",
      "<Label>Größe für Köln</Label>"
    );
  const cp852BookletXml = validBookletXml
    .replace(/encoding=["']utf-8["']/i, 'encoding="IBM852"')
    .replace(
      "<Label>Sample booklet</Label>",
      "<Label>Příliš žluťoučký kůň</Label>"
    );
  const cp858BookletXml = validBookletXml
    .replace(/encoding=["']utf-8["']/i, 'encoding="IBM00858"')
    .replace("<Label>Sample booklet</Label>", "<Label>Preis 12 €</Label>");
  const windows1251BookletXml = validBookletXml
    .replace(/encoding=["']utf-8["']/i, 'encoding="Windows-1251"')
    .replace(
      "<Label>Sample booklet</Label>",
      "<Label>Проверка Москвы</Label>"
    );
  const shiftJisBookletXml = validBookletXml
    .replace(/encoding=["']utf-8["']/i, 'encoding="Shift_JIS"')
    .replace("<Label>Sample booklet</Label>", "<Label>東京の試験</Label>");
  const gb18030BookletXml = validBookletXml
    .replace(/encoding=["']utf-8["']/i, 'encoding="GB18030"')
    .replace("<Label>Sample booklet</Label>", "<Label>北京测试</Label>");
  const big5BookletXml = validBookletXml
    .replace(/encoding=["']utf-8["']/i, 'encoding="Big5"')
    .replace("<Label>Sample booklet</Label>", "<Label>臺北測試</Label>");
  const eucKrBookletXml = validBookletXml
    .replace(/encoding=["']utf-8["']/i, 'encoding="EUC-KR"')
    .replace("<Label>Sample booklet</Label>", "<Label>서울 시험</Label>");
  const ibm037BookletXml = validBookletXml
    .replace(/encoding=["']utf-8["']/i, 'encoding="IBM037"')
    .replace("<Label>Sample booklet</Label>", "<Label>Prüfung für Köln</Label>");
  const ibm273BookletXml = validBookletXml
    .replace(/encoding=["']utf-8["']/i, 'encoding="IBM273"')
    .replace("<Label>Sample booklet</Label>", "<Label>Größe für Köln: §</Label>");
  const registeredIbm500EncodingBooklets = [
    "IBM500",
    "cp500",
    "csIBM500",
    "EBCDIC-CP-BE",
    "EBCDIC-CP-CH"
  ].map((xmlEncoding, aliasIndex) => ({
    fileName: `ibm500-${aliasIndex + 1}-original-booklet.xml`,
    bytes: encodeIbm500(
      validBookletXml
        .replace(
          /encoding=["']utf-8["']/i,
          `encoding="${xmlEncoding}"`
        )
        .replace(
          "<Label>Sample booklet</Label>",
          "<Label>Épreuve à Genève: ç</Label>"
        )
    ),
    displayLabel: "Épreuve à Genève: ç"
  }));
  const ibm1141BookletXml = validBookletXml
    .replace(/encoding=["']utf-8["']/i, 'encoding="IBM01141"')
    .replace("<Label>Sample booklet</Label>", "<Label>Preis 12 € in Köln</Label>");
  const ibm1140BookletXml = validBookletXml
    .replace(/encoding=["']utf-8["']/i, 'encoding="IBM01140"')
    .replace("<Label>Sample booklet</Label>", "<Label>Price 12 €</Label>");
  const registeredDosEncodingBooklets = [
    {
      fileSlug: "ibm775",
      xmlEncodings: ["IBM775", "cp775", "csPC775Baltic"],
      iconvEncoding: "cp775",
      displayLabel: "Ārējā pārbaude Rīgā"
    },
    {
      fileSlug: "ibm855",
      xmlEncodings: ["IBM855", "cp855", "csIBM855"],
      iconvEncoding: "cp855",
      displayLabel: "Проверка Москвы"
    },
    {
      fileSlug: "ibm857",
      xmlEncodings: ["IBM857", "cp857", "csIBM857"],
      iconvEncoding: "cp857",
      displayLabel: "İstanbul sınavı"
    },
    {
      fileSlug: "ibm860",
      xmlEncodings: ["IBM860", "cp860", "csIBM860"],
      iconvEncoding: "cp860",
      displayLabel: "Avaliação em Lisboa"
    },
    {
      fileSlug: "ibm861",
      xmlEncodings: ["IBM861", "cp861", "cp-is", "csIBM861"],
      iconvEncoding: "cp861",
      displayLabel: "Próf í Reykjavík"
    },
    {
      fileSlug: "ibm862",
      xmlEncodings: ["IBM862", "cp862", "csPC862LatinHebrew"],
      iconvEncoding: "cp862",
      displayLabel: "מבחן בירושלים"
    },
    {
      fileSlug: "ibm863",
      xmlEncodings: ["IBM863", "cp863", "csIBM863"],
      iconvEncoding: "cp863",
      displayLabel: "Épreuve à Québec"
    },
    {
      fileSlug: "ibm864",
      xmlEncodings: ["IBM864", "cp864", "csIBM864"],
      iconvEncoding: "cp864",
      displayLabel: "ﺍﺑﺕ ١٢٣"
    },
    {
      fileSlug: "ibm865",
      xmlEncodings: ["IBM865", "cp865", "csIBM865"],
      iconvEncoding: "cp865",
      displayLabel: "Prøve i København"
    },
    {
      fileSlug: "ibm869",
      xmlEncodings: ["IBM869", "cp869", "cp-gr", "csIBM869"],
      iconvEncoding: "cp869",
      displayLabel: "Δοκιμή Αθήνας"
    }
  ].flatMap(encodedCase =>
    encodedCase.xmlEncodings.map((xmlEncoding, aliasIndex) => ({
      fileName: `${encodedCase.fileSlug}-${aliasIndex + 1}-original-booklet.xml`,
      bytes: iconv.encode(
        validBookletXml
          .replace(
            /encoding=["']utf-8["']/i,
            `encoding="${xmlEncoding}"`
          )
          .replace(
            "<Label>Sample booklet</Label>",
            `<Label>${encodedCase.displayLabel}</Label>`
          ),
        encodedCase.iconvEncoding
      ),
      displayLabel: encodedCase.displayLabel
    }))
  );
  const percentEncodedLatin1Booklet = Array.from(
    Buffer.from(latin1BookletXml, "latin1"),
    byte => `%${byte.toString(16).padStart(2, "0")}`
  ).join("");
  const charsetLatin1BookletXml = latin1BookletXml.replace(
    /^<\?xml[^>]*>\s*/i,
    ""
  );
  for (const encodedCase of [
    {
      fileName: "supported-schema-patch-original-booklet.xml",
      sourceDocument: validBookletXml.replace(
        /\/\d+\.\d+(?:\.\d+)?\/definitions\//,
        "/17.6.99/definitions/"
      ),
      displayLabel: "Sample booklet"
    },
    {
      fileName: "utf-16le-original-booklet.xml",
      bytes: Buffer.concat([
        Buffer.from([0xff, 0xfe]),
        Buffer.from(utf16BookletXml, "utf16le")
      ]),
      displayLabel: "Sample booklet"
    },
    {
      fileName: "utf-16be-original-booklet.xml",
      bytes: Buffer.concat([
        Buffer.from([0xfe, 0xff]),
        utf16BigEndianBookletBytes
      ]),
      displayLabel: "Sample booklet"
    },
    {
      fileName: "utf-32le-original-booklet.xml",
      bytes: Buffer.concat([
        Buffer.from([0xff, 0xfe, 0x00, 0x00]),
        encodeUtf32(utf32BookletXml, "little-endian")
      ]),
      displayLabel: "Sample booklet"
    },
    {
      fileName: "utf-32be-original-booklet.xml",
      bytes: Buffer.concat([
        Buffer.from([0x00, 0x00, 0xfe, 0xff]),
        encodeUtf32(utf32BookletXml, "big-endian")
      ]),
      displayLabel: "Sample booklet"
    },
    {
      fileName: "utf-32le-signature-original-booklet.xml",
      bytes: encodeUtf32(utf32BookletXml, "little-endian"),
      displayLabel: "Sample booklet"
    },
    {
      fileName: "ucs-2be-original-booklet.xml",
      bytes: Buffer.concat([
        Buffer.from([0xfe, 0xff]),
        ucs2BigEndianBookletBytes
      ]),
      displayLabel: "Sample booklet"
    },
    {
      fileName: "ucs-4le-original-booklet.xml",
      bytes: Buffer.concat([
        Buffer.from([0xff, 0xfe, 0x00, 0x00]),
        encodeUtf32(ucs4BookletXml, "little-endian")
      ]),
      displayLabel: "Sample booklet"
    },
    {
      fileName: "iso-8859-1-original-booklet.xml",
      bytes: Buffer.from(latin1BookletXml, "latin1"),
      displayLabel: "Prüfung für München"
    },
    {
      fileName: "windows-1252-original-booklet.xml",
      bytes: Buffer.from(windows1252BookletXml, "latin1"),
      displayLabel: "Preis €"
    },
    {
      fileName: "iso-8859-15-original-booklet.xml",
      bytes: Buffer.from(iso885915BookletXml, "latin1"),
      displayLabel: "Preis €"
    },
    {
      fileName: "iso-8859-16-original-booklet.xml",
      bytes: iconv.encode(iso885916BookletXml, "iso-8859-16"),
      displayLabel: "Preț 12 €"
    },
    ...["utf-8", "utf-16le", "utf-16be"].map(encoding => ({
      fileName: `authored-replacement-character-${encoding}-booklet.xml`,
      bytes: iconv.encode(validBookletXml
        .replace(/encoding=["']utf-8["']/i, `encoding="${encoding}"`)
        .replace("<Label>Sample booklet</Label>", "<Label>Authored � retained</Label>"), encoding),
      displayLabel: "Authored � retained"
    })),
    ...["UTF-7", "UTF7", "UTF_7", "unicode-1-1-utf-7"].map(encoding => {
      const xml = validBookletXml.replace(/encoding=["']utf-8["']/i, `encoding="${encoding}"`)
        .replace("<Label>Sample booklet</Label>", "<Label>Ä + 日本 😀 �</Label>");
      return { fileName: `utf7-${encoding}-original-booklet.xml`,
        bytes: encodeUtf7XmlFixture(xml),
        displayLabel: "Ä + 日本 😀 �" };
    }),
    ...registeredLatinEncodingBooklets,
    {
      fileName: "cp850-original-booklet.xml",
      bytes: iconv.encode(cp850BookletXml, "cp850"),
      displayLabel: "Größe für Köln"
    },
    {
      fileName: "cp437-original-booklet.xml",
      bytes: iconv.encode(cp437BookletXml, "cp437"),
      displayLabel: "Größe für Köln"
    },
    {
      fileName: "cp852-original-booklet.xml",
      bytes: iconv.encode(cp852BookletXml, "cp852"),
      displayLabel: "Příliš žluťoučký kůň"
    },
    {
      fileName: "cp858-original-booklet.xml",
      bytes: iconv.encode(cp858BookletXml, "cp858"),
      displayLabel: "Preis 12 €"
    },
    {
      fileName: "windows-1251-original-booklet.xml",
      bytes: iconv.encode(windows1251BookletXml, "windows-1251"),
      displayLabel: "Проверка Москвы"
    },
    {
      fileName: "shift-jis-original-booklet.xml",
      bytes: iconv.encode(shiftJisBookletXml, "shift_jis"),
      displayLabel: "東京の試験"
    },
    {
      fileName: "gb18030-original-booklet.xml",
      bytes: iconv.encode(gb18030BookletXml, "gb18030"),
      displayLabel: "北京测试"
    },
    {
      fileName: "big5-original-booklet.xml",
      bytes: iconv.encode(big5BookletXml, "big5"),
      displayLabel: "臺北測試"
    },
    {
      fileName: "euc-kr-original-booklet.xml",
      bytes: iconv.encode(eucKrBookletXml, "euc-kr"),
      displayLabel: "서울 시험"
    },
    {
      fileName: "ibm037-original-booklet.xml",
      bytes: encodeIbm037(ibm037BookletXml),
      displayLabel: "Prüfung für Köln"
    },
    {
      fileName: "ibm273-original-booklet.xml",
      bytes: encodeIbm273(ibm273BookletXml),
      displayLabel: "Größe für Köln: §"
    },
    ...registeredIbm500EncodingBooklets,
    {
      fileName: "ibm1141-original-booklet.xml",
      bytes: encodeIbm1141(ibm1141BookletXml),
      displayLabel: "Preis 12 € in Köln"
    },
    {
      fileName: "ibm1140-original-booklet.xml",
      bytes: encodeIbm1140(ibm1140BookletXml),
      displayLabel: "Price 12 €"
    },
    ...registeredDosEncodingBooklets,
    {
      fileName: "decoded-iso-8859-1-original-booklet.xml",
      sourceDocument: latin1BookletXml,
      displayLabel: "Prüfung für München"
    },
    {
      fileName: "percent-encoded-iso-8859-1-original-booklet.xml",
      sourceDocument: `data:application/xml,${percentEncodedLatin1Booklet}`,
      displayLabel: "Prüfung für München"
    },
    {
      fileName: "charset-iso-8859-1-original-booklet.xml",
      sourceDocument: `data:application/xml;charset=ISO-8859-1;base64,${Buffer.from(
        charsetLatin1BookletXml,
        "latin1"
      ).toString("base64")}`,
      displayLabel: "Prüfung für München"
    }
  ]) {
    const validationWorkspaceKey = await createValidationWorkspace(
      encodedCase.fileName
    );
    await uploadMinimalOriginalUnitDependencies(
      tenantKey,
      validationWorkspaceKey,
      ["UNIT.SAMPLE", "UNIT.SAMPLE-2"]
    );
    const sourcePackage = await requestJson<{
      sourcePackage: { sourcePackageId: string };
    }>(`/api/v1/tenants/${tenantKey}/workspaces/${validationWorkspaceKey}/source-packages`, {
      method: "POST",
      body: {
        fileName: encodedCase.fileName,
        mediaType: "application/xml",
        sourceDocument:
          "sourceDocument" in encodedCase
            ? encodedCase.sourceDocument
            : `data:application/xml;base64,${encodedCase.bytes.toString("base64")}`
      }
    });
    assert.equal(sourcePackage.status, 201, encodedCase.fileName);
    const importResult = await requestJson<{
      importJob: { status: string; diagnostics: Array<{ code: string }> };
      stagedContentRelease: {
        runtimeSnapshot: {
          bookletEntries: Array<{ bookletKey: string; displayLabel: string }>;
        };
      } | null;
    }>(`/api/v1/tenants/${tenantKey}/workspaces/${validationWorkspaceKey}/import-jobs`, {
      method: "POST",
      body: { sourcePackageId: sourcePackage.body.sourcePackage.sourcePackageId }
    });
    assert.equal(importResult.status, 201, encodedCase.fileName);
    assert.equal(
      importResult.body.importJob.status,
      "completed",
      `${encodedCase.fileName}: ${JSON.stringify(importResult.body.importJob.diagnostics)}`
    );
    assert.deepEqual(
      importResult.body.importJob.diagnostics,
      [],
      encodedCase.fileName
    );
    assert.equal(
      importResult.body.stagedContentRelease?.runtimeSnapshot.bookletEntries[0]
        ?.displayLabel,
      encodedCase.displayLabel,
      encodedCase.fileName
    );
  }

  return { utf16BookletXml, utf32BookletXml, shiftJisBookletXml };
}

export type EncodingExamples = Awaited<ReturnType<typeof checkSupportedEncodings>>;
