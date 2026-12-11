// Travel pay helpers for staff screens. Rules live in supabase/functions/_shared/travelPay.ts (shared with the server).
export * from "../../supabase/functions/_shared/travelPay";

type PaidTrip = { id: string; payable_minutes: number | null; pay: { rate: number; amount: number } | { rate: number; amount: number }[] | null };
/** One "Travel time" bill line for a person's approved, not yet exported trips: hours, rate and amount. Null when nothing is payable. */
export function travelBillLine(trips: PaidTrip[]): { ids: string[]; hours: number; rate: number; amount: number } | null {
  const paid = trips.map((t) => ({ id: t.id, minutes: t.payable_minutes ?? 0, pay: Array.isArray(t.pay) ? t.pay[0] : t.pay })).filter((t) => t.pay && Number(t.pay.amount) > 0 && t.minutes > 0);
  if (!paid.length) return null;
  const amount = Math.round(paid.reduce((n, t) => n + Number(t.pay!.amount), 0) * 100) / 100;
  const hours = Math.round((paid.reduce((n, t) => n + t.minutes, 0) / 60) * 100) / 100;
  return { ids: paid.map((t) => t.id), hours, rate: Math.round((amount / hours) * 100) / 100, amount };
}
