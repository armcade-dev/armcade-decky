const UNITS = ["B", "KiB", "MiB", "GiB", "TiB"];

// n in units[unit] as shown: whole below a GiB, one decimal from there.
const shown = (n: number, unit: number) => (unit >= 3 ? n.toFixed(1) : String(Math.round(n)));

// A size in bytes for people: binary units, whole below a GiB ("734 MiB"), one decimal from there ("7.0 GiB"). The
// unit follows the rounded value, so 1023.6 KiB is "1 MiB", never "1024 KiB".
export function sizeText(bytes: number): string {
  let n = bytes;
  let unit = 0;
  while (unit < UNITS.length - 1 && Number(shown(n, unit)) >= 1024) {
    n /= 1024;
    unit++;
  }
  return `${shown(n, unit)} ${UNITS[unit]}`;
}
