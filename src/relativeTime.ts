export function relativeTime(seconds: number, now: number = Date.now() / 1000): string | null {
  const hours = Math.floor((now - seconds) / 3600);
  if (hours < 1) {
    return null;
  }
  if (hours < 24) {
    return hours === 1 ? "1 hour ago" : `${hours} hours ago`;
  }
  const days = Math.floor(hours / 24);
  if (days === 1) {
    return "yesterday";
  }
  const unit = (n: number, name: string) => (n === 1 ? `a ${name} ago` : `${n} ${name}s ago`);
  if (days < 7) {
    return unit(days, "day");
  }
  if (days < 30) {
    return unit(Math.floor(days / 7), "week");
  }
  if (days < 365) {
    return unit(Math.floor(days / 30), "month");
  }
  return unit(Math.floor(days / 365), "year");
}
