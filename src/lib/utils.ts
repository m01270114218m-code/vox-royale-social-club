import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}


export function formatCompactNumber(value: number | string | null | undefined): string {
  const n = Number(value ?? 0);
  if (!Number.isFinite(n)) return "0";
  const abs = Math.abs(n);
  const units: Array<[number, string]> = [[1e12, "T"], [1e9, "B"], [1e6, "M"], [1e3, "K"]];
  const unit = units.find(([threshold]) => abs >= threshold);
  if (!unit) return new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(n);
  const scaled = n / unit[0];
  const digits = Math.abs(scaled) >= 100 ? 0 : 1;
  const formatted = new Intl.NumberFormat("en-US", { maximumFractionDigits: digits }).format(scaled);
  return formatted.replace(/\.0$/, "") + unit[1];
}
