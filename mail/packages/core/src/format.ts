export function formatWhen(iso: string) {
  const date = new Date(iso);
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function formatShortWhen(iso: string) {
  const date = new Date(iso);
  const now = new Date();
  const sameDay = date.toDateString() === now.toDateString();
  if (sameDay) {
    return date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  }
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

const relativeTime = new Intl.RelativeTimeFormat("en-US", {
  numeric: "always",
});

export function formatRelativeWhen(iso: string, now = new Date()) {
  const target = new Date(iso);
  if (Number.isNaN(target.getTime())) return "";

  const difference = target.getTime() - now.getTime();
  const absoluteDifference = Math.abs(difference);
  if (absoluteDifference < 30_000) return "now";

  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (absoluteDifference < hour) {
    return relativeTime.format(Math.round(difference / minute), "minute");
  }
  if (absoluteDifference < day) {
    return relativeTime.format(Math.round(difference / hour), "hour");
  }
  return relativeTime.format(Math.round(difference / day), "day");
}

/** Day heading for the separators between messages in a thread. */
export function formatDay(iso: string) {
  const date = new Date(iso);
  const midnight = (value: Date) =>
    new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
  const days = Math.round((midnight(new Date()) - midnight(date)) / 86_400_000);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  return date.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    ...(date.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }),
  });
}

export function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
}

export function bytes(size: number) {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${Math.round(size / 1024)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}
