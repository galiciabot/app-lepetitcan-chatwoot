const MADRID_TIME_ZONE = "Europe/Madrid";

function formatToPartsMadrid(date: Date): Record<string, string> {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: MADRID_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);

  return parts.reduce<Record<string, string>>((acc, p) => {
    if (p.type !== "literal") acc[p.type] = p.value;
    return acc;
  }, {});
}

export function getMadridDateString(date: Date = new Date()): string {
  const p = formatToPartsMadrid(date);
  return `${p.year}-${p.month}-${p.day}`;
}

export function getMadridTodayParts(): { year: number; month: number; day: number } {
  const p = formatToPartsMadrid(new Date());
  return { year: Number(p.year), month: Number(p.month), day: Number(p.day) };
}

export function getMadridNowHHMM(): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: MADRID_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date());
  const g = (t: string) => parts.find((p) => p.type === t)?.value || "";
  return `${g("hour")}:${g("minute")}`;
}