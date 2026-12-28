// IBM037 is the EBCDIC code page identified by XML's 4C 6F A7 94 leading
// byte signature. WHATWG TextDecoder deliberately does not provide EBCDIC,
// so keep the complete single-byte mapping local to the import boundary.
const IBM037_TO_LATIN1 = Buffer.from(
  "AAECA5wJhn+XjY4LDA0ODxAREhOdhQiHGBmSjxwdHh+AgYKDhAoXG4iJiouMBQYHkJEWk5SVlgSYmZqbFBWeGiCg4uTg4ePl5/GiLjwoK3wm6err6O3u7+zfISQqKTusLS/CxMDBw8XH0aYsJV8+P/jJysvIzc7PzGA6I0AnPSLYYWJjZGVmZ2hpq7vw/f6xsGprbG1ub3Bxcqq65rjGpLV+c3R1dnd4eXqhv9Dd3q5eo6W3qae2vL2+W12vqLTXe0FCQ0RFRkdISa309vLz9X1KS0xNTk9QUVK5+/z5+v9c91NUVVZXWFlastTW0tPVMDEyMzQ1Njc4ObPb3Nnanw==",
  "base64"
);

export const IBM037_TO_UNICODE = Buffer.from(
  IBM037_TO_LATIN1.toString("latin1"),
  "utf16le"
);

export const IBM273_TO_UNICODE = Buffer.from(
  "AAABAAIAAwCcAAkAhgB/AJcAjQCOAAsADAANAA4ADwAQABEAEgATAJ0AhQAIAIcAGAAZAJIAjwAcAB0AHgAfAIAAgQCCAIMAhAAKABcAGwCIAIkAigCLAIwABQAGAAcAkACRABYAkwCUAJUAlgAEAJgAmQCaAJsAFAAVAJ4AGgAgAKAA4gB7AOAA4QDjAOUA5wDxAMQALgA8ACgAKwAhACYA6QDqAOsA6ADtAO4A7wDsAH4A3AAkACoAKQA7AF4ALQAvAMIAWwDAAMEAwwDFAMcA0QD2ACwAJQBfAD4APwD4AMkAygDLAMgAzQDOAM8AzABgADoAIwCnACcAPQAiANgAYQBiAGMAZABlAGYAZwBoAGkAqwC7APAA/QD+ALEAsABqAGsAbABtAG4AbwBwAHEAcgCqALoA5gC4AMYApAC1AN8AcwB0AHUAdgB3AHgAeQB6AKEAvwDQAN0A3gCuAKIAowClALcAqQBAALYAvAC9AL4ArAB8AD4gqAC0ANcA5ABBAEIAQwBEAEUARgBHAEgASQCtAPQApgDyAPMA9QD8AEoASwBMAE0ATgBPAFAAUQBSALkA+wB9APkA+gD/ANYA9wBTAFQAVQBWAFcAWABZAFoAsgDUAFwA0gDTANUAMAAxADIAMwA0ADUANgA3ADgAOQCzANsAXQDZANoAnwA=",
  "base64"
);

export const IBM500_TO_UNICODE = Buffer.from(
  "AAABAAIAAwCcAAkAhgB/AJcAjQCOAAsADAANAA4ADwAQABEAEgATAJ0AhQAIAIcAGAAZAJIAjwAcAB0AHgAfAIAAgQCCAIMAhAAKABcAGwCIAIkAigCLAIwABQAGAAcAkACRABYAkwCUAJUAlgAEAJgAmQCaAJsAFAAVAJ4AGgAgAKAA4gDkAOAA4QDjAOUA5wDxAFsALgA8ACgAKwAhACYA6QDqAOsA6ADtAO4A7wDsAN8AXQAkACoAKQA7AF4ALQAvAMIAxADAAMEAwwDFAMcA0QCmACwAJQBfAD4APwD4AMkAygDLAMgAzQDOAM8AzABgADoAIwBAACcAPQAiANgAYQBiAGMAZABlAGYAZwBoAGkAqwC7APAA/QD+ALEAsABqAGsAbABtAG4AbwBwAHEAcgCqALoA5gC4AMYApAC1AH4AcwB0AHUAdgB3AHgAeQB6AKEAvwDQAN0A3gCuAKIAowClALcAqQCnALYAvAC9AL4ArAB8AK8AqAC0ANcAewBBAEIAQwBEAEUARgBHAEgASQCtAPQA9gDyAPMA9QB9AEoASwBMAE0ATgBPAFAAUQBSALkA+wD8APkA+gD/AFwA9wBTAFQAVQBWAFcAWABZAFoAsgDUANYA0gDTANUAMAAxADIAMwA0ADUANgA3ADgAOQCzANsA3ADZANoAnwA=",
  "base64"
);

export const decodeEbcdicBytes = (
  bytes: Buffer,
  mapping: Buffer,
  replacesCurrencyWithEuro = false
): string => {
  const decodedBytes = Buffer.allocUnsafe(bytes.length * 2);
  for (let index = 0; index < bytes.length; index += 1) {
    const encodedByte = bytes[index]!;
    decodedBytes.writeUInt16LE(
      replacesCurrencyWithEuro && encodedByte === 0x9f
        ? 0x20ac
        : mapping.readUInt16LE(encodedByte * 2),
      index * 2
    );
  }
  return decodedBytes.toString("utf16le");
};

export const IBM037_ENCODING_NAMES = [
  "037",
  "cp037",
  "csibm037",
  "ebcdic-cp-ca",
  "ebcdic-cp-nl",
  "ebcdic-cp-us",
  "ebcdic-cp-wt",
  "ibm037",
  "ibm039"
];

export const IBM273_ENCODING_NAMES = ["273", "cp273", "csibm273", "ibm273"];

export const IBM500_ENCODING_NAMES = [
  "500",
  "cp500",
  "csibm500",
  "ebcdic-cp-be",
  "ebcdic-cp-ch",
  "ibm500"
];

export const IBM1140_ENCODING_NAMES = [
  "cp1140",
  "ibm01140",
  "ibm1140",
  "ccsid01140"
];

export const IBM1141_ENCODING_NAMES = [
  "cp1141",
  "ibm01141",
  "ibm1141",
  "ccsid01141"
];
