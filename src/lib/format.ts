const time = new Intl.DateTimeFormat("fr", {
  hour: "2-digit",
  minute: "2-digit",
});
const day = new Intl.DateTimeFormat("fr", { day: "numeric", month: "short" });
const full = new Intl.DateTimeFormat("fr", {
  day: "numeric",
  month: "long",
  hour: "2-digit",
  minute: "2-digit",
});

export function formatDate(ms: number, now = new Date()): string {
  const date = new Date(ms);
  const sameDay = date.toDateString() === now.toDateString();
  return (sameDay ? time : day).format(date);
}

export const formatFull = (ms: number) => full.format(new Date(ms));
