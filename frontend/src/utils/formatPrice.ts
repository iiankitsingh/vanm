/** Fixed demo conversion only; this is not a live foreign-exchange quote. */
export const DEMO_EUR_TO_INR = 91;

type Price = { total: string | number; currency: string };

function readAmount(amount: string | number): number | undefined {
  if (typeof amount !== "string" && typeof amount !== "number") return undefined;
  if (typeof amount === "string" && !amount.trim()) return undefined;
  const value = Number(amount);
  return Number.isFinite(value) && value >= 0 ? value : undefined;
}

/** A comparable demo INR amount exists only for INR or the demo's EUR fixture. */
export function demoInrAmount(amount: string | number, currency: string): number | undefined {
  const value = readAmount(amount);
  if (value === undefined) return undefined;
  const inr = currency === "INR" ? value : currency === "EUR" ? value * DEMO_EUR_TO_INR : undefined;
  return inr !== undefined && Number.isFinite(inr) ? inr : undefined;
}

export function compareDemoPrices(a: Price, b: Price): number {
  const av = demoInrAmount(a.total, a.currency) ?? Infinity;
  const bv = demoInrAmount(b.total, b.currency) ?? Infinity;
  return av === bv ? 0 : av < bv ? -1 : 1;
}

export function formatPrice(amount: string | number, currency: string): string {
  const inr = demoInrAmount(amount, currency);
  if (inr !== undefined) {
    return `₹${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(Math.round(inr))}`;
  }
  const value = readAmount(amount);
  // Never relabel a different currency as rupees or a malformed amount as zero.
  if (value === undefined || !/^[A-Z]{3}$/.test(currency) || currency==="INR" || currency==="EUR") {
    return "Price unavailable";
  }
  return new Intl.NumberFormat("en-US", { style: "currency", currency, currencyDisplay: "code" }).format(value);
}
