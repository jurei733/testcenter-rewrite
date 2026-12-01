export function formatOriginalAccessWindowMessage(
  code: string,
  details: unknown,
  timeZone: string
): string | undefined {
  const expired = code === 'participant_access_expired';
  if ((!expired && code !== 'participant_access_not_started') || !details ||
      typeof details !== 'object' || Array.isArray(details)) return undefined;

  const boundary = (details as Record<string, unknown>)[expired ? 'validUntil' : 'validFrom'];
  if (typeof boundary !== 'string' || !Number.isFinite(Date.parse(boundary))) return undefined;

  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(new Date(boundary));
  const part = (type: string) => parts.find(item => item.type === type)!.value;
  const date = `${part('day')}/${part('month')}/${part('year')} ${part('hour')}:${part('minute')}`;
  return expired
    ? `Testing Period for this login is over since ${date}`
    : `Testing Period for this login has not yet started and will begin at ${date}`;
}
