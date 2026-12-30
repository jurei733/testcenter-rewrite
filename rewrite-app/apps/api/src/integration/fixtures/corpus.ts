import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { brotliDecompressSync } from "node:zlib";

export const originalTestcenterCorpusRoot = resolve(
  process.cwd(),
  "test-fixtures/original-testcenter"
);

export const readBrotliBase64Fixture = (fixturePath: string): string =>
  brotliDecompressSync(
    Buffer.from(readFileSync(fixturePath, "utf8"), "base64")
  ).toString("utf8");
