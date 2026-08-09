/**
 * Date helpers. All "day" granularity is computed in UTC to keep
 * records deterministic regardless of server timezone.
 */

export function startOfDayUtc(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

export function addDays(d: Date, days: number): Date {
  const copy = new Date(d.getTime());
  copy.setUTCDate(copy.getUTCDate() + days);
  return copy;
}

/** YYYY-MM-DD (UTC). */
export function dateKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Inclusive [start, end] range, both normalized to UTC midnight. */
export function rangeFromDays(days: number): { start: Date; end: Date } {
  const end = startOfDayUtc(new Date());
  return { start: addDays(end, -(days - 1)), end };
}

export function formatMoney(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}
