export const readTimeZoneParts = (
  timestampMs: number,
  timeZone: string
): [number, number, number, number, number, number] => {
  const parts = new Intl.DateTimeFormat("en-US-u-ca-gregory-nu-latn", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23"
  }).formatToParts(new Date(timestampMs));
  const valueByType = new Map(parts.map(part => [part.type, part.value]));
  return [
    Number(valueByType.get("year")),
    Number(valueByType.get("month")),
    Number(valueByType.get("day")),
    Number(valueByType.get("hour")),
    Number(valueByType.get("minute")),
    Number(valueByType.get("second"))
  ];
};

export const localDateTimeToIso = (
  parts: [number, number, number, number, number, number],
  timeZone: string
): string | null => {
  const targetWallClockMs = Date.UTC(
    parts[0],
    parts[1] - 1,
    parts[2],
    parts[3],
    parts[4],
    parts[5]
  );
  let timestampMs = targetWallClockMs;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const currentParts = readTimeZoneParts(timestampMs, timeZone);
    const currentWallClockMs = Date.UTC(
      currentParts[0],
      currentParts[1] - 1,
      currentParts[2],
      currentParts[3],
      currentParts[4],
      currentParts[5]
    );
    timestampMs += targetWallClockMs - currentWallClockMs;
  }
  return readTimeZoneParts(timestampMs, timeZone).every(
    (value, index) => value === parts[index]
  )
    ? new Date(timestampMs).toISOString()
    : null;
};
