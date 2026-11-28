// TCVN combines a base and the following tone mark for these pairs. Other
// sequences keep their decoded order and must not be normalized as a group.
const toneBases = new Map([
  ["\u0300", "AEINOUWYaeinouwyĂÂÊÔƠƯăâêôơư"],
  ["\u0309", "AEIOUYaeiouyĂÂÊÔƠƯăâêôơư"],
  ["\u0303", "ÚAEINOUVYaeinouvyÓĂÂÊÔƠƯăâêôơưóú"],
  ["\u0301", "ACEGIKLMNOPRSUWYZacegiklmnoprsuwyzÕŨĂÂÊÔƠƯăâêôơưõũ"],
  ["\u0323", "ABDEHIKLMNORSTUVWYZabdehiklmnorstuvwyzĂÂÊÔƠƯăâêôơư"]
]);

const originalTildeCombinations = new Map([
  ["Ú\u0303", "Ṹ"],
  ["Ó\u0303", "Ṍ"],
  ["ó\u0303", "ṍ"],
  ["ú\u0303", "ṹ"]
]);

export function composeTcvnXmlText(text: string): string {
  return text.replace(
    /(\S)([\u0300\u0301\u0303\u0309\u0323])/gu,
    (pair, base: string, tone: string) => toneBases.get(tone)?.includes(base)
      ? originalTildeCombinations.get(pair) ?? pair.normalize("NFC")
      : pair
  );
}
