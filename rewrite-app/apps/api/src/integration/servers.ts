import { mkdtempSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createProductionApiServer } from "../index.js";

const isolatedFileDirectories = new WeakMap<Awaited<ReturnType<typeof createProductionApiServer>>, string>();

export const closeServer = async (
  targetServer: Awaited<ReturnType<typeof createProductionApiServer>>
): Promise<void> => {
  await new Promise<void>((resolve, reject) => {
    targetServer.close(error => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });
  const directory = isolatedFileDirectories.get(targetServer);
  if (directory) {
    rmSync(directory, { recursive: true, force: true });
    isolatedFileDirectories.delete(targetServer);
  }
};

export const createIsolatedServer = async (
  environment: Record<string, string>,
  options?: Parameters<typeof createProductionApiServer>[0]
): Promise<{
  server: Awaited<ReturnType<typeof createProductionApiServer>>;
  baseUrl: string;
}> => {
  environment = { FIRST_SLICE_XML_SCHEMA_PROFILE: "legacy-compatibility", ...environment };
  let ownedFileDirectory: string | undefined;
  if ((environment.FIRST_SLICE_STORE ?? process.env.FIRST_SLICE_STORE) === "file" &&
    !Object.hasOwn(environment, "FIRST_SLICE_FILE")) {
    ownedFileDirectory = mkdtempSync(join(tmpdir(), "testcenter-api-isolated-file-"));
    environment = { ...environment, FIRST_SLICE_FILE: join(ownedFileDirectory, "owned.json") };
  }
  const previousEnvironment = new Map(
    Object.keys(environment).map(key => [key, process.env[key]])
  );

  try {
    for (const [key, value] of Object.entries(environment)) {
      process.env[key] = value;
    }
    const isolatedServer = await createProductionApiServer(options);
    await new Promise<void>(resolve => {
      isolatedServer.listen(0, "127.0.0.1", () => resolve());
    });
    const address = isolatedServer.address() as AddressInfo;
    if (ownedFileDirectory) isolatedFileDirectories.set(isolatedServer, ownedFileDirectory);
    return {
      server: isolatedServer,
      baseUrl: `http://127.0.0.1:${address.port}`
    };
  } catch (error) {
    if (ownedFileDirectory) rmSync(ownedFileDirectory, { recursive: true, force: true });
    throw error;
  } finally {
    for (const [key, value] of previousEnvironment) {
      if (value == null) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  }
};
