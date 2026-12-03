/** Input masks and conversions. Pure functions so they're easy to test. */

const onlyDigits = (s: string) => s.replace(/\D/g, "");

export function formatSSN(input: string): string {
  const d = onlyDigits(input).slice(0, 9);
  if (d.length <= 3) return d;
  if (d.length <= 5) return `${d.slice(0, 3)}-${d.slice(3)}`;
  return `${d.slice(0, 3)}-${d.slice(3, 5)}-${d.slice(5)}`;
}

export function formatTaxId(input: string): string {
  const d = onlyDigits(input).slice(0, 9);
  return d.length <= 2 ? d : `${d.slice(0, 2)}-${d.slice(2)}`;
}

export function formatPhone(input: string): string {
  let d = onlyDigits(input);
  if (d.length === 11 && d.startsWith("1")) d = d.slice(1);
  d = d.slice(0, 10);
  if (d.length === 0) return "";
  if (d.length <= 3) return `(${d}`;
  if (d.length <= 6) return `(${d.slice(0, 3)}) ${d.slice(3)}`;
  return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
}

/** Progressive MM/DD/YYYY mask. */
export function formatDate(input: string): string {
  const d = onlyDigits(input).slice(0, 8);
  if (d.length <= 2) return d;
  if (d.length <= 4) return `${d.slice(0, 2)}/${d.slice(2)}`;
  return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
}

/** "04/12/1968" -> "1968-04-12", or undefined if incomplete or not a real date. */
export function toIsoDate(display: string): string | undefined {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(display);
  if (!m) return undefined;
  const [, mm, dd, yyyy] = m as unknown as [string, string, string, string];
  const date = new Date(Date.UTC(+yyyy, +mm - 1, +dd));
  if (date.getUTCFullYear() !== +yyyy || date.getUTCMonth() !== +mm - 1 || date.getUTCDate() !== +dd) return undefined;
  if (+yyyy < 1900 || +yyyy > 2100) return undefined;
  return `${yyyy}-${mm}-${dd}`;
}

export function fromIsoDate(iso: string | undefined): string {
  if (!iso) return "";
  const [y, m, d] = iso.split("-");
  return `${m}/${d}/${y}`;
}

export function formatMoney(input: string): string {
  const d = onlyDigits(input).replace(/^0+(?=\d)/, "").slice(0, 13);
  return d.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

export function parseMoney(display: string): number | undefined {
  const d = onlyDigits(display);
  return d === "" ? undefined : Number(d);
}

export function moneyFromNumber(n: number | undefined): string {
  return n === undefined ? "" : formatMoney(String(Math.round(n)));
}

export function firstName(name: string | undefined, fallback = "you"): string {
  return name?.trim() || fallback;
}
