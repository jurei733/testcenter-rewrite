export const parseTestcenterXmlBoolean = (value: string | null): boolean | null => {
  switch (value?.trim()) {
    case "true":
    case "1":
      return true;
    case "false":
    case "0":
      return false;
    default:
      return null;
  }
};

const isTestcenterXmlNumber = (value: string): boolean =>
  /^[+-]?(?:(?:\d+(?:\.\d*)?)|(?:\.\d+))(?:[eE][+-]?\d+)?$/.test(
    value.trim()
  );

// XML Schema float/double add these exact spellings to the decimal and
// scientific lexical forms. A leading plus is deliberately not permitted.
export const isTestcenterXmlFloat = (value: string): boolean =>
  isTestcenterXmlNumber(value) ||
  ["INF", "-INF", "NaN"].includes(value.trim());

export const isPositiveTestcenterXmlNumber = (value: string): boolean =>
  isTestcenterXmlNumber(value) && Number(value) > 0;

export const isTestcenterXmlInteger = (value: string): boolean =>
  /^[+-]?\d+$/.test(value.trim());

export const isTestcenterXmlDateTime = (value: string): boolean => {
  const match = value.trim().match(
    /^(-?\d{4,})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2}(?:\.\d+)?)(?:(Z)|([+-])(\d{2}):(\d{2}))?$/
  );
  if (!match) {
    return false;
  }
  const yearDigits = match[1]!.startsWith("-")
    ? match[1]!.slice(1)
    : match[1]!;
  if (
    /^0+$/.test(yearDigits) ||
    (yearDigits.length > 4 && yearDigits.startsWith("0"))
  ) {
    return false;
  }
  const yearModulo = (divisor: number): number => {
    let remainder = 0;
    for (const digit of yearDigits) {
      remainder = (remainder * 10 + Number(digit)) % divisor;
    }
    return remainder;
  };
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  const timezoneHour = Number(match[9] ?? 0);
  const timezoneMinute = Number(match[10] ?? 0);
  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    hour > 24 ||
    minute > 59 ||
    second >= 60 ||
    timezoneHour > 14 ||
    timezoneMinute > 59 ||
    (timezoneHour === 14 && timezoneMinute !== 0) ||
    (hour === 24 && (minute !== 0 || second !== 0))
  ) {
    return false;
  }
  const leapYear =
    yearModulo(4) === 0 &&
    (yearModulo(100) !== 0 || yearModulo(400) === 0);
  const daysInMonth = [
    31,
    leapYear ? 29 : 28,
    31,
    30,
    31,
    30,
    31,
    31,
    30,
    31,
    30,
    31
  ];
  return day <= daysInMonth[month - 1]!;
};

const testcenterXmlIdPattern =
  /^[_A-Za-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u02FF\u0370-\u037D\u037F-\u1FFF\u200C-\u200D\u2070-\u218F\u2C00-\u2FEF\u3001-\uD7FF\uF900-\uFDCF\uFDF0-\uFFFD\u{10000}-\u{EFFFF}][-._A-Za-z0-9\u00B7\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u037D\u037F-\u1FFF\u200C-\u200D\u203F-\u2040\u2070-\u218F\u2C00-\u2FEF\u3001-\uD7FF\uF900-\uFDCF\uFDF0-\uFFFD\u0300-\u036F\u{10000}-\u{EFFFF}]*$/u;

export const isTestcenterXmlId = (value: string): boolean =>
  testcenterXmlIdPattern.test(value);

// XML Schema regular expressions define \d as the complete Unicode decimal
// digit category, unlike JavaScript's ASCII-only \d escape.
export const testcenterXmlSchemaStateIdPattern = /^[a-z\p{Nd}-]+$/u;
export const testcenterXmlSchemaVariableFormatPattern = /^[a-z\p{Nd}-]*$/u;
export const testcenterXmlSchemaStatePresetPattern =
  /^[a-z\p{Nd}-]+:[a-z\p{Nd}-]+(?:\s*[,;]\s*[a-z\p{Nd}-]+:[a-z\p{Nd}-]+)*$/u;
