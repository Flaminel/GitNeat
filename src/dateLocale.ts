let current = "system";

export const setDateLocale = (value: string): void => {
  current = value || "system";
};

export const dateLocale = (): string | undefined => (current === "system" ? undefined : current);

const safe = <T>(make: (locale: string | undefined) => T): T => {
  try {
    return make(dateLocale());
  } catch {
    return make(undefined);
  }
};

export function formatDateTime(seconds: number): string {
  const when = new Date(seconds * 1000);
  const date = safe((l) => new Intl.DateTimeFormat(l, { year: "numeric", month: "2-digit", day: "2-digit" })).format(when);
  const time = safe((l) => new Intl.DateTimeFormat(l, { hour: "numeric", minute: "2-digit" })).format(when);
  return `${date} @ ${time}`;
}

export function formatGraphDate(seconds: number): string {
  return safe((l) => new Intl.DateTimeFormat(l, { dateStyle: "short", timeStyle: "short" })).format(new Date(seconds * 1000));
}

export function formatDay(seconds: number): string {
  return safe((l) => new Intl.DateTimeFormat(l, { year: "numeric", month: "2-digit", day: "2-digit" })).format(new Date(seconds * 1000));
}
