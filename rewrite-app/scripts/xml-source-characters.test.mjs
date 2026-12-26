import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import iconv from "iconv-lite";
import { Pool } from "pg";
import { createFirstSliceServices, prepareOriginalXmlSchemaValidator } from "@testcenter-rewrite-app/application";
import { createInMemoryFirstSliceRepository } from "@testcenter-rewrite-app/memory-store";
import { createFileFirstSliceStorage } from "@testcenter-rewrite-app/file-store";
import { createSqliteFirstSliceStorage } from "@testcenter-rewrite-app/sqlite-store";
import { createPostgresFirstSliceStorage } from "@testcenter-rewrite-app/postgres-store";

const fixtureRoot = new URL("../test-fixtures/original-testcenter/", import.meta.url);
const corpus = JSON.parse(await readFile(new URL("corpus.json", fixtureRoot), "utf8"));
const bookletXml = await readFile(new URL(corpus.booklets[0].fixture, fixtureRoot), "utf8");
const encodeUtf7Xml = xml => {
  const declarationEnd = xml.indexOf("?>") + 2;
  assert.ok(declarationEnd > 1);
  return Buffer.concat([Buffer.from(xml.slice(0, declarationEnd), "ascii"),
    iconv.encode(xml.slice(declarationEnd), "utf7")]);
};
const undefinedBytes = [
  ["IBM857", [0xd5, 0xe7, 0xf2]],
  ["IBM864", [0x9b, 0x9c, 0x9f, 0xa6, 0xa7, 0xff]],
  ["IBM869", [0x80, 0x81, 0x82, 0x83, 0x84, 0x85, 0x87, 0x93, 0x94]]
];
const kinds = ["memory", "file", "sqlite"];
if (process.env.FIRST_SLICE_STORE === "postgres") {
  assert.ok(process.env.FIRST_SLICE_POSTGRES_URL);
  kinds.push("postgres");
}

for (const kind of kinds) test(`${kind}: XML distinguishes authored U+FFFD from undefined encoded bytes`, async t => {
  const directory = await mkdtemp(join(tmpdir(), "testcenter-xml-characters-"));
  const schema = "owned_xml_characters_" + randomUUID().replaceAll("-", "");
  const postgresUrl = kind === "postgres" ? new URL(process.env.FIRST_SLICE_POSTGRES_URL) : null;
  postgresUrl?.searchParams.set("options", `-c search_path=${schema}`);
  const root = postgresUrl ? new Pool({ connectionString: process.env.FIRST_SLICE_POSTGRES_URL }) : null;
  let storage, schemaCreated = false, sequence = 0;
  const retained = [], retainedChecks = [];
  const open = async () => {
    storage = kind === "memory" ? storage ?? { repository: createInMemoryFirstSliceRepository(), shutdown: async () => {} }
      : kind === "file" ? await createFileFirstSliceStorage(join(directory, "owned.json"))
      : kind === "sqlite" ? await createSqliteFirstSliceStorage(join(directory, "owned.sqlite"))
      : await createPostgresFirstSliceStorage(postgresUrl.toString());
  };
  const services = () => createFirstSliceServices({ repository: storage.repository, xmlSchemaProfile: "legacy-compatibility" });
  const setup = async (utf7Units = false) => {
    const scope = { tenantKey: "owned", workspaceKey: "owned-" + (++sequence) };
    await services().platform.createWorkspace({ ...scope, displayName: "Owned XML" });
    for (const unitId of ["UNIT.SAMPLE", "UNIT.SAMPLE-2"]) {
      const xml = `<Unit><Metadata><Id>${unitId}</Id><Label>Unit �</Label></Metadata><Definition player="">Compatibility �</Definition></Unit>`;
      await services().contentIntake.createSourcePackage({ ...scope, fileName: unitId + ".xml", mediaType: "application/xml",
        sourceDocument: utf7Units ? "data:application/xml;base64," + encodeUtf7Xml('<?xml version="1.0" encoding="UTF-7"?>' + xml).toString("base64") : xml });
    }
    return scope;
  };
  const importBytes = async (scope, bytes) => {
    const source = await services().contentIntake.createSourcePackage({ ...scope, fileName: "owned.xml", mediaType: "application/xml",
      sourceDocument: "data:application/xml;base64," + bytes.toString("base64") });
    return { source, result: await services().contentIntake.createImportJob({ ...scope, sourcePackageId: source.sourcePackageId }) };
  };
  const releases = source => storage.repository.listContentReleasesByWorkspace(source.tenantId, source.workspaceId);
  try {
    if (root) { await root.query(`CREATE SCHEMA "${schema}"`); schemaCreated = true; }
    await open();
    await services().platform.createTenant({ tenantKey: "owned", displayName: "Owned XML" });
    for (const encoding of ["utf-8", "utf-16le", "utf-16be"]) await t.test(`${encoding}: authored character survives Booklet and Unit projection`, async () => {
      const xml = bookletXml.replace(/encoding=["']utf-8["']/i, `encoding="${encoding}"`)
        .replace("<Label>Sample booklet</Label>", "<Label>Authored � retained</Label>");
      const { source, result } = await importBytes(await setup(), iconv.encode(xml, encoding));
      assert.equal(result.status, "completed", JSON.stringify(result.diagnostics));
      assert.deepEqual(result.diagnostics, []);
      const saved = await releases(source);
      assert.equal(saved.length, 1);
      assert.equal(saved[0].runtimeSnapshot.bookletEntries[0].displayLabel, "Authored � retained");
      assert.deepEqual(saved[0].runtimeSnapshot.bookletEntries[0].unitEntries.map(unit => unit.unitKey), corpus.booklets[0].unitKeys);
      assert.ok(saved[0].runtimeSnapshot.bookletEntries[0].unitEntries.every(unit => unit.unitDefinition.includes("Compatibility �")));
      retained.push({ source, saved });
    });
    for (const [encoding, bytes] of undefinedBytes) for (const byte of bytes) await t.test(`${encoding}: undefined byte 0x${byte.toString(16)} fails before release`, async () => {
      const xml = bookletXml.replace(/encoding=["']utf-8["']/i, `encoding="${encoding}"`);
      const offset = xml.indexOf("Sample booklet");
      assert.ok(offset >= 0);
      const raw = Buffer.concat([iconv.encode(xml.slice(0, offset), encoding), Buffer.from([byte]),
        iconv.encode(xml.slice(offset + "Sample booklet".length), encoding)]);
      const { source, result } = await importBytes(await setup(), raw);
      assert.equal(result.status, "failed");
      assert.ok(result.diagnostics.some(diagnostic => diagnostic.code === "source_document_xml_encoding_invalid_bytes"), JSON.stringify(result.diagnostics));
      assert.deepEqual(await releases(source), []);
    });
    for (const encoding of ["UTF-7", "UTF7", "UTF_7", "unicode-1-1-utf-7"]) await t.test(`${encoding}: declared XML retains authored Unicode and replacement characters`, async () => {
      const xml = bookletXml.replace(/encoding=["']utf-8["']/i, `encoding="${encoding}"`)
        .replace("<Label>Sample booklet</Label>", "<Label>Ä + 日本 😀 �</Label>");
      const { source, result } = await importBytes(await setup(true), encodeUtf7Xml(xml));
      assert.equal(result.status, "completed", JSON.stringify(result.diagnostics));
      assert.deepEqual(result.diagnostics, []);
      const saved = await releases(source);
      assert.equal(saved.length, 1);
      assert.equal(saved[0].runtimeSnapshot.bookletEntries[0].displayLabel, "Ä + 日本 😀 �");
      assert.ok(saved[0].runtimeSnapshot.bookletEntries[0].unitEntries.every(unit => unit.unitDefinition.includes("Compatibility �")));
      retained.push({ source, saved });
    });
    for (const invalid of ["+A-", "+AGEA-", "+AOQ/-", "+2AA-", "+3AA-", "+2AA-+3AA-", "+////-", "~", "\\", "\xff"]) await t.test(`UTF-7 rejects corrupt XML bytes ${JSON.stringify(invalid)} without publishing`, async () => {
      const xml = bookletXml.replace(/encoding=["']utf-8["']/i, 'encoding="UTF-7"')
        .replace("<Label>Sample booklet</Label>", `<Label>${invalid}</Label>`);
      const { source, result } = await importBytes(await setup(), Buffer.from(xml, "latin1"));
      assert.equal(result.status, "failed");
      assert.ok(result.diagnostics.some(diagnostic => diagnostic.code === "source_document_xml_encoding_invalid_bytes"), JSON.stringify(result.diagnostics));
      assert.deepEqual(await releases(source), []);
    });
    await t.test("UTF-7 decoding retains XML DOCTYPE rejection", async () => {
      const xml = bookletXml.replace(/encoding=["']utf-8["']/i, 'encoding="UTF-7"')
        .replace("?>", '?><!DOCTYPE Booklet [<!ENTITY owned "owned">]>');
      const { source, result } = await importBytes(await setup(), encodeUtf7Xml(xml));
      assert.equal(result.status, "failed");
      assert.ok(result.diagnostics.some(diagnostic => diagnostic.code === "source_document_xml_doctype_unsupported"), JSON.stringify(result.diagnostics));
      assert.deepEqual(await releases(source), []);
    });
    await t.test("UTF-7 MIME charset cannot decode JSON transport text", async () => {
      const scope = await setup();
      const title = "<?xml encoding='UTF-7'?> +AMQ-";
      const json = JSON.stringify({ manifest: { booklets: [{ bookletKey: "owned-json", title, unitRefs: "owned-unit" }] } });
      const source = await services().contentIntake.createSourcePackage({ ...scope, fileName: "owned.json", mediaType: "application/json",
        sourceDocument: "data:application/json;charset=UTF-7;base64," + Buffer.from(json).toString("base64") });
      const result = await services().contentIntake.createImportJob({ ...scope, sourcePackageId: source.sourcePackageId });
      assert.equal(result.status, "completed", JSON.stringify(result.diagnostics));
      const saved = await releases(source);
      assert.equal(saved[0].runtimeSnapshot.bookletEntries[0].displayLabel, title);
      retained.push({ source, saved });
    });
    await t.test("UTF-7 requires an XML declaration rather than a MIME-only charset", async () => {
      const scope = await setup();
      const xml = bookletXml.replace(/^<\?xml[^>]*>\s*/i, "")
        .replace("<Label>Sample booklet</Label>", "<Label><![CDATA[<?xml encoding='UTF-7'?> +AMQ-]]></Label>");
      const source = await services().contentIntake.createSourcePackage({ ...scope, fileName: "charset.xml", mediaType: "application/xml",
        sourceDocument: "data:application/xml;charset=UTF-7;base64," + Buffer.from(xml).toString("base64") });
      const result = await services().contentIntake.createImportJob({ ...scope, sourcePackageId: source.sourcePackageId });
      assert.equal(result.status, "failed");
      assert.ok(result.diagnostics.some(diagnostic => diagnostic.code === "source_document_xml_encoding_unsupported"), JSON.stringify(result.diagnostics));
      assert.deepEqual(await releases(source), []);
    });
    await t.test("UTF-8 BOM cannot claim UTF-7 encoding", async () => {
      const xml = bookletXml.replace(/encoding=["']utf-8["']/i, 'encoding="UTF-7"');
      const { source, result } = await importBytes(await setup(), Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(xml)]));
      assert.equal(result.status, "failed");
      assert.ok(result.diagnostics.some(diagnostic => diagnostic.code === "source_document_xml_encoding_mismatch"), JSON.stringify(result.diagnostics));
      assert.deepEqual(await releases(source), []);
    });
    for (const encoding of ["UTF-8", "UTF-7"]) await t.test(`Original 19 native XSD validation retains authored characters in ${encoding}`, async () => {
      const validate = await prepareOriginalXmlSchemaValidator(resolve(process.env.FIRST_SLICE_XML_SCHEMA_CACHE || ".data/original-xml-schemas"), false);
      const strict = createFirstSliceServices({ repository: storage.repository, xmlSchemaProfile: "original-19", originalXmlSchemaValidator: validate });
      const scope = { tenantKey: "owned", workspaceKey: "strict-" + encoding.toLowerCase() };
      await strict.platform.createWorkspace({ ...scope, displayName: "Strict XML" });
      const xml = `<?xml version="1.0" encoding="${encoding}"?><SysCheck xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/testcenter-syscheck-xml/18.0"><Metadata><Id>AUTHORED.CHARACTER</Id><Label>Authored � retained</Label></Metadata><Config skipnetwork="true"><Q id="feedback" type="string" prompt="Feedback �"/></Config></SysCheck>`;
      const source = await strict.contentIntake.createSourcePackage({ ...scope, fileName: "strict.xml", mediaType: "application/xml",
        sourceDocument: "data:application/xml;base64," + (encoding === "UTF-7" ? encodeUtf7Xml(xml) : Buffer.from(xml)).toString("base64") });
      const result = await strict.contentIntake.createImportJob({ ...scope, sourcePackageId: source.sourcePackageId });
      assert.equal(result.status, "completed", JSON.stringify(result.diagnostics));
      assert.deepEqual(result.diagnostics, []);
      const saved = await strict.systemCheck.listSystemChecks(scope);
      assert.equal(saved.length, 1);
      assert.equal(saved[0].displayLabel, "Authored � retained");
      assert.equal(saved[0].questions[0].prompt, "Feedback �");
      retainedChecks.push({ scope, saved });
    });
    await t.test("Original 19 preserves additional legacy XML encodings", async t => {
      const validate = await prepareOriginalXmlSchemaValidator(resolve(process.env.FIRST_SLICE_XML_SCHEMA_CACHE || ".data/original-xml-schemas"), false);
      const strict = createFirstSliceServices({
        repository: storage.repository, xmlSchemaProfile: "original-19", originalXmlSchemaValidator: validate
      });
      const importCheck = async (encoding, label, {
        prompt = label, transform = bytes => bytes, percentEncoded = false, mimeCharset = false
      } = {}) => {
        const scope = { tenantKey: "owned", workspaceKey: "legacy-check-" + (++sequence) };
        await strict.platform.createWorkspace({ ...scope, displayName: "Legacy XML" });
        const declaration = mimeCharset ? "" : `<?xml version="1.0" encoding="${encoding}"?>`;
        const bytes = transform(Buffer.concat([
          Buffer.from(declaration + '<SysCheck xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/testcenter-syscheck-xml/18.0"><Metadata><Id>LEGACY.CHARACTER</Id><Label>'),
          label, Buffer.from('</Label></Metadata><Config skipnetwork="true"><Q id="feedback" type="string" prompt="'),
          prompt, Buffer.from('"/></Config></SysCheck>')
        ]));
        const mediaType = mimeCharset ? "application/xml;charset=" + encoding : "application/xml";
        const sourceDocument = percentEncoded
          ? "data:" + mediaType + "," + Array.from(bytes, byte => "%" + byte.toString(16).padStart(2, "0")).join("")
          : "data:" + mediaType + ";base64," + bytes.toString("base64");
        const source = await strict.contentIntake.createSourcePackage({ ...scope, fileName: "legacy.xml", mediaType: "application/xml", sourceDocument });
        const job = await strict.contentIntake.createImportJob({ ...scope, sourcePackageId: source.sourcePackageId });
        return { scope, job, checks: await strict.systemCheck.listSystemChecks(scope) };
      };
      for (const [encoding, hex, label] of [
        ["KOI8-T", "f4cf8dc9cba5", "Тоҷикӣ"],
        ["IBM1125", "93aae0a0f9ade1ecaaa020acaea2a020fafb", "Українська мова ÷±"],
        ["IBM737", "84a2a29ea4a0a1e3209ba6a1a0a3e3", "Ελληνική δοκιμή"],
        ["IBM720", "9fa6a2a09fa920e3a9a0ef", "اختبار عربي"],
        ["mac-cyrillic", "8ff0eee2e5f0eae020a2b6ff", "Проверка Ґґ¤"],
        ["VISCII", "5469aa6e67205669ae74", "Tiếng Việt"],
        ["TCVN", "5469d56e67205669d674", "Tiếng Việt"],
        ["PT154", "8de0e7e09d20f2b3ebb3", "Қазақ тілі"],
        ["RK1048", "8de0e7e09d20f2b3ebb3", "Қазақ тілі"],
        ["GEORGIAN-PS", "d8c0d2c8d6cbc9", "ქართული"],
        ["HP-ROMAN8", "4772cfde6520617573204bce6c6e", "Grüße aus Köln"]
      ]) {
        const { scope, job, checks } = await importCheck(encoding, Buffer.from(hex, "hex"), {
          percentEncoded: encoding === "mac-cyrillic"
        });
        assert.equal(job.status, "completed", encoding + ": " + JSON.stringify(job.diagnostics));
        assert.equal(checks.length, 1);
        assert.equal(checks[0].displayLabel, label);
        assert.equal(checks[0].questions[0].prompt, label);
        retainedChecks.push({ scope, saved: checks });
      }
      for (const byte of ["80", "81", "84", "86", "8d", "8e", "8f", "90"]) {
        const { job, checks } = await importCheck("IBM720", Buffer.from(byte, "hex"));
        assert.equal(job.status, "failed");
        assert.ok(job.diagnostics.some(diagnostic => diagnostic.code === "source_document_xml_encoding_invalid_bytes"), byte);
        assert.deepEqual(checks, []);
      }
      await t.test("TCVN combines the same base letters and tones as Original Testcenter", async () => {
        const label = Buffer.from("41b02041b32001b22095b220e3b220f3b22053b0", "hex");
        const { scope, job, checks } = await importCheck("TCVN-5712", label, { mimeCharset: true });
        assert.equal(job.status, "completed", JSON.stringify(job.diagnostics));
        assert.equal(checks[0].displayLabel, "À Á Ṹ Ṍ ṍ ṹ S\u0300");
        assert.equal(checks[0].questions[0].prompt, "À Á Ṹ Ṍ ṍ ṹ S\u0300");
        retainedChecks.push({ scope, saved: checks });
      });
      for (const [encoding, undefinedByte] of [["STRK1048-2002", 0x98], ["csHPRoman8", 0xff]]) {
        const { job, checks } = await importCheck(encoding, Buffer.from([undefinedByte]));
        assert.equal(job.status, "failed");
        assert.ok(job.diagnostics.some(diagnostic => diagnostic.code === "source_document_xml_encoding_invalid_bytes"), encoding);
        assert.deepEqual(checks, []);
      }
      await t.test("Original Windows CJK and Latin-9 XML aliases retain their byte mappings", async () => {
        for (const [encoding, hex, label] of [
          ["CP932", "93fa967b8cea20fbfcfab1", "日本語 髙﨑"],
          ["CP936", "bcf2cce5d6d0cec420a140a8bcff", "简体中文 \uE4C6\uE7C7\uF8F5"],
          ["CP950", "c163c5e9a4a4a4e520c77b", "繁體中文 ァ"],
          ["LATIN9", "43bd7572206574203520a4", "Cœur et 5 €"]
        ]) {
          const { scope, job, checks } = await importCheck(encoding, Buffer.from(hex, "hex"));
          assert.equal(job.status, "completed", encoding + ": " + JSON.stringify(job.diagnostics));
          assert.deepEqual(job.diagnostics, []);
          assert.equal(checks.length, 1);
          assert.equal(checks[0].displayLabel, label);
          assert.equal(checks[0].questions[0].prompt, label);
          retainedChecks.push({ scope, saved: checks });
        }
        for (const [encoding, hex] of [["CP936", "8130"], ["CP950", "c879"]]) {
          const { job, checks } = await importCheck(encoding, Buffer.from(hex, "hex"));
          assert.equal(job.status, "failed", encoding);
          assert.deepEqual(job.diagnostics.map(diagnostic => diagnostic.code), ["source_document_xml_encoding_invalid_bytes"]);
          assert.deepEqual(checks, []);
        }
      });
      await t.test("IQB XML declaration aliases preserve labels, prompts and byte order", async () => {
        for (const [encoding, hex, label] of [
          ["Latin7", "52ee676120d06961756c696169", "Rīga Šiauliai"],
          ["ISO-IR-203", "536368756c6520a4", "Schule €"],
          ["MS-ANSI", "536368756c652080", "Schule €"],
          ["MacRoman", "4b9a6c6e20bd20db", "Köln Ω €"],
          ["CP949", "c7d1b1b9beee208141", "한국어 갂"],
          ["BIG-5", "a4a4a4e520bec7aed5", "中文 學校"],
          ["EUCJP", "b3d8b9bba1c18fa2b7", "学校〜～"],
          ["euc-jp", "a1c1a1c2a1dda1f1a1f2a2cc", "〜‖−¢£¬"]
        ]) {
          const { scope, job, checks } = await importCheck(encoding, Buffer.from(hex, "hex"));
          assert.equal(job.status, "completed", encoding + ": " + JSON.stringify(job.diagnostics));
          assert.equal(checks.length, 1);
          assert.equal(checks[0].displayLabel, label, encoding);
          assert.equal(checks[0].questions[0].prompt, label, encoding);
          retainedChecks.push({ scope, saved: checks });
        }
        for (const [encoding, codec, label] of [
          ["UCS-2LE", "utf16le", "Köln Ω"],
          ["UCS-2BE", "utf16be", "Köln 東京"],
          ["UCS-4BE", "utf32be", "Köln 😀"]
        ]) {
          const { scope, job, checks } = await importCheck(encoding, Buffer.from(label), {
            transform: bytes => iconv.encode(bytes.toString("utf8"), codec)
          });
          assert.equal(job.status, "completed", encoding + ": " + JSON.stringify(job.diagnostics));
          assert.equal(checks.length, 1);
          assert.equal(checks[0].displayLabel, label, encoding);
          assert.equal(checks[0].questions[0].prompt, label, encoding);
          retainedChecks.push({ scope, saved: checks });
        }
      });
      await t.test("IQB XML aliases reject unmapped, truncated and contradictory text before publication", async () => {
        for (const [encoding, hex] of [
          ["MS-ANSI", "81"], ["CP949", "81"], ["CP949", "a2e8"], ["BIG-5", "8140"], ["big5", "a3c0"],
          ["EUCJP", "8ff3a1"], ["EUC-JP", "8fa2"], ["EUCJP", "ada1"]
        ]) {
          const { job, checks } = await importCheck(encoding, Buffer.from(hex, "hex"));
          assert.equal(job.status, "failed", encoding + " " + hex);
          assert.ok(job.diagnostics.some(row => row.code === "source_document_xml_encoding_invalid_bytes"), encoding);
          assert.deepEqual(checks, []);
        }
        for (const [encoding, codec, label, problem] of [
          ["UCS-2LE", "utf16be", "Köln", "mismatch"],
          ["UCS-2BE", "utf16le", "東京", "mismatch"],
          ["UCS-2BE", "utf16be", "😀", "invalid_bytes"],
          ["UCS-2LE", "utf16le", "😀", "invalid_bytes"]
        ]) {
          const { job, checks } = await importCheck(encoding, Buffer.from(label), {
            transform: bytes => iconv.encode(bytes.toString("utf8"), codec)
          });
          assert.equal(job.status, "failed", encoding + " " + codec);
          assert.ok(job.diagnostics.some(row => row.code === "source_document_xml_encoding_" + problem), encoding);
          assert.deepEqual(checks, []);
        }
      });
      await t.test("ISO-2022-KR and ISO-2022-JP-2 retain labels and prompts across designations", async () => {
        const kr = "\x0eGQ1[\x0f \x0e=CGh\x0f";
        const jp2 = "\x1b$BF|K\\8l$N;n83\x1b(B";
        for (const [encoding, labelBytes, promptBytes, label, prompt] of [
          ["ISO-2022-KR", "\x1b$)C" + kr, kr, "한글 시험", "한글 시험"],
          ["ISO-2022-JP-2", jp2, jp2, "日本語の試験", "日本語の試験"],
          ["ISO-2022-JP-2", "\x1b$BF|\r\nF|\tF| F|\x1b(B", "prompt", "日\n日\t日 日", "prompt"],
          ["ISO-2022-JP-2", "\x1b.A\x1bNi\r\n\x1bNi", "prompt", "é\né", "prompt"],
          ["csISO2022KR", 'L \x1b$)C\x0eGQ\x0f ASCII \x0e"h1[\x0f', "Q \x0e=CGh\x0f!",
            "L 한 ASCII ㉾글", "Q 시험!"],
          ["csISO2022JP2", "L \x1b$@F|\x1b$B!A\x1b$(D0!\x1b$(CGQ\x1b$AVP\x1b.A\x1bNi!$\x1b.F\x1bNa\x1b(J\\~\x1b(B Z",
            "\x1b.F\x1bNa ASCII \x1b$(D0!\x1b(B!", "L 日〜丂한中é・α¥‾ Z", "α ASCII 丂!"]
        ]) {
          const { scope, job, checks } = await importCheck(encoding, Buffer.from(labelBytes, "latin1"), {
            prompt: Buffer.from(promptBytes, "latin1"), percentEncoded: encoding === "csISO2022JP2"
          });
          assert.equal(job.status, "completed", encoding + ": " + JSON.stringify(job.diagnostics));
          assert.deepEqual(job.diagnostics, []);
          assert.equal(checks.length, 1);
          assert.equal(checks[0].displayLabel, label);
          assert.equal(checks[0].questions[0].prompt, prompt);
          retainedChecks.push({ scope, saved: checks });
        }
        const { job, checks } = await importCheck("ISO-2022-JP-2", Buffer.from(jp2, "latin1"), {
          transform: bytes => Buffer.concat([bytes.subarray(0, 6), Buffer.alloc(1024, 0x20), bytes.subarray(6)])
        });
        assert.equal(job.status, "completed", JSON.stringify(job.diagnostics));
        assert.equal(checks[0].displayLabel, "日本語の試験");
        const romanEnd = await importCheck("ISO-2022-JP-2", Buffer.from(jp2, "latin1"), {
          transform: bytes => Buffer.concat([bytes, Buffer.from("\x1b(J", "ascii")])
        });
        assert.equal(romanEnd.job.status, "completed", JSON.stringify(romanEnd.job.diagnostics));
        assert.equal(romanEnd.checks[0].displayLabel, "日本語の試験");
        const literal = '<?xml version="1.0" encoding="ISO-2022-JP-2"?> Grüß 日本';
        const literalResult = await importCheck("UTF-8", Buffer.from("label-marker"), {
          transform: bytes => Buffer.from(bytes.toString("utf8")
            .replace('<?xml version="1.0" encoding="UTF-8"?>', "")
            .replace("<Label>label-marker</Label>", "<Label><![CDATA[" + literal + "]]></Label>"))
        });
        assert.equal(literalResult.job.status, "completed", JSON.stringify(literalResult.job.diagnostics));
        assert.equal(literalResult.checks[0].displayLabel, literal);
      });
      await t.test("ISO-2022 rejects malformed bytes and conflicting byte-order marks", async () => {
        const assertRejected = async (encoding, label, diagnostic, options) => {
          const { job, checks } = await importCheck(encoding, Buffer.from(label, "latin1"), options);
          assert.equal(job.status, "failed", encoding + " " + JSON.stringify(label));
          assert.deepEqual(job.diagnostics.map(row => row.code), [diagnostic]);
          assert.deepEqual(checks, []);
        };
        const invalidBytes = "source_document_xml_encoding_invalid_bytes";
        for (const label of [
          "\x0eGQ\x0f", "\x1b$)D", "\x1b$)C\x0f", "\x1b$)C\x0e\x0f",
          "\x1b$)C\x1b$)C", "\x1b$)C\x0eG\x0f", "\x1b$)C\x0eGQ\x0e\x0f", "\x1b$)C\x0eI!\x0f", "\x80"
        ]) {
          await assertRejected("ISO-2022-KR", label, invalidBytes, { prompt: Buffer.from("plain") });
        }
        for (const label of [
          "\x0e", "\x1b$(Q", "\x1b$BF\x1b(B", "\x1b$B-!\x1b(B", '\x1b$A"!\x1b(B',
          "\x1bNi", "\x1b.F\x1bN.", "\x1b.A\x1bN\x1f", "\x80"
        ]) {
          await assertRejected("ISO-2022-JP-2", label, invalidBytes);
        }
        for (const encoding of ["ISO-2022-KR", "ISO-2022-JP-2"]) {
          await assertRejected(encoding, "plain", invalidBytes, {
            transform: bytes => Buffer.concat([bytes, Buffer.from("\x1b$", "ascii")])
          });
          await assertRejected(encoding, "plain", "source_document_xml_encoding_unsupported", { mimeCharset: true });
          for (const transform of [
            bytes => Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), bytes]),
            bytes => Buffer.concat([Buffer.from([0xfe, 0xff]), Buffer.from(bytes.toString(), "utf16le").swap16()])
          ]) {
            await assertRejected(encoding, "plain", "source_document_xml_encoding_mismatch", { transform });
          }
        }
        await assertRejected("ISO-2022-KR", "plain", invalidBytes, {
          transform: bytes => Buffer.concat([bytes, Buffer.from("\x1b$)C\x0eGQ", "ascii")])
        });
      });
    });
    await t.test("durable reopen retains exact authored characters and all release data", async () => {
      await storage.shutdown();
      await open();
      for (const { source, saved } of retained) assert.deepEqual(await releases(source), saved);
      for (const { scope, saved } of retainedChecks) assert.deepEqual(await services().systemCheck.listSystemChecks(scope), saved);
    });
    await t.test("ISO_6937 preserves the Original Booklet and rejects invalid sequences in both strict import paths", async () => {
      const validate = await prepareOriginalXmlSchemaValidator(resolve(process.env.FIRST_SLICE_XML_SCHEMA_CACHE || ".data/original-xml-schemas"), false);
      const strict = createFirstSliceServices({
        repository: storage.repository, xmlSchemaProfile: "original-19", originalXmlSchemaValidator: validate
      });
      const xsd = version => 'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="https://w3id.org/iqb/spec/' + version + '"';
      const prefix = Buffer.from('<?xml version="1.0" encoding="ISO_6937"?><Booklet ' + xsd("testcenter-booklet-xml/18.0")
        + '><Metadata><Id>OWNED.BOOKLET</Id><Label>');
      const suffix = Buffer.from('</Label></Metadata><Units><Unit id="OWNED.UNIT" label="Owned unit"/></Units></Booklet>');
      const labelBytes = Buffer.from("c2456cc165766520c161205061726973", "hex");
      const booklet = Buffer.concat([prefix, labelBytes, suffix]);
      const unit = '<Unit ' + xsd("unit-xml/17.6")
        + '><Metadata><Id>OWNED.UNIT</Id><Label>Owned unit</Label></Metadata><Definition player="owned-player@1.0.0">Prompt</Definition></Unit>';
      const player = '<html><script type="application/ld+json">' + JSON.stringify({
        $schema: "https://raw.githubusercontent.com/verona-interfaces/metadata/master/verona-module-metadata.json",
        id: "owned-player", version: "1.0.0", metadataVersion: "2.0", specVersion: "6.0",
        type: "player", name: [{ lang: "en", value: "Owned player" }]
      }) + '</script></html>';
      const packageInput = (scope, fileName, bytes) => ({
        ...scope, fileName, mediaType: "application/xml",
        sourceDocument: "data:application/xml;base64," + Buffer.from(bytes).toString("base64")
      });
      const invalidBytes = "source_document_xml_encoding_invalid_bytes";
      const malformedBooklets = [
        Buffer.concat([booklet, Buffer.from([0xc2])]), // Incomplete accent at EOF.
        Buffer.concat([prefix, Buffer.from([0xc3, 0xa9]), suffix]), // Valid UTF-8, unassigned accent trail.
        Buffer.concat([prefix, Buffer.from([0xa4]), suffix]) // Undefined single byte.
      ];
      for (const mode of ["dependency", "native"]) {
        const scope = { tenantKey: "owned", workspaceKey: "iso6937-" + mode };
        const workspace = await strict.platform.createWorkspace({ ...scope, displayName: "ISO_6937" });
        const playerInput = { ...scope, fileName: "player.html", mediaType: "text/html", sourceDocument: player };
        const unitInput = packageInput(scope, "unit.xml", unit);
        const bookletInput = packageInput(scope, "booklet.xml", booklet);
        if (mode === "dependency") {
          await strict.contentIntake.createSourcePackage(playerInput);
          await strict.contentIntake.createSourcePackage(unitInput);
          const source = await strict.contentIntake.createSourcePackage(bookletInput);
          const job = await strict.contentIntake.createImportJob({ ...scope, sourcePackageId: source.sourcePackageId });
          assert.equal(job.status, "completed", JSON.stringify(job.diagnostics));
          assert.deepEqual(job.diagnostics, []);
        } else {
          await strict.contentIntake.uploadWorkspaceFile(playerInput);
          await strict.contentIntake.uploadWorkspaceFile(unitInput);
          const result = await strict.contentIntake.uploadWorkspaceFile(bookletInput);
          assert.equal(result.importJob.status, "completed", JSON.stringify(result.importJob.diagnostics));
          assert.equal(result.stagedContentRelease.runtimeSnapshot.bookletEntries[0].displayLabel, "Élève à Paris");
        }
        const storedReleases = () => storage.repository.listContentReleasesByWorkspace(workspace.tenantId, workspace.workspaceId);
        const before = await storedReleases();
        assert.ok(before.length > 0);
        assert.ok(before.every(release => release.runtimeSnapshot.bookletEntries[0].displayLabel === "Élève à Paris"));
        for (const [index, bytes] of malformedBooklets.entries()) {
          const document = Buffer.from(bytes.toString("latin1").replace("OWNED.BOOKLET", "BAD.BOOKLET-" + index), "latin1");
          const input = packageInput(scope, "bad-" + index + ".xml", document);
          if (mode === "dependency") {
            const source = await strict.contentIntake.createSourcePackage(input);
            const job = await strict.contentIntake.createImportJob({ ...scope, sourcePackageId: source.sourcePackageId });
            assert.equal(job.status, "failed");
            assert.deepEqual(job.diagnostics.map(row => row.code), [invalidBytes]);
          } else {
            await assert.rejects(strict.contentIntake.uploadWorkspaceFile(input), error => {
              assert.equal(error.errorCode, "workspace_file_validation_failed");
              assert.ok(error.details.diagnostics.some(row => row.code === invalidBytes));
              return true;
            });
          }
        }
        assert.deepEqual(await storedReleases(), before);
      }
    });
  } finally {
    await storage?.shutdown();
    if (schemaCreated) await root.query(`DROP SCHEMA "${schema}" CASCADE`);
    await root?.end();
    await rm(directory, { recursive: true, force: true });
  }
});
