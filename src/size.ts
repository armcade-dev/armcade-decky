const UNITS = ["B", "KB", "MB", "GB", "TB"];

// n in units[unit] as shown: whole below a GB, one decimal from there.
const shown = (n: number, unit: number) => (unit >= 3 ? n.toFixed(1) : String(Math.round(n)));

// A size in bytes for people, as Steam writes sizes: binary units under the usual names, whole below a GB ("734 MB"),
// one decimal from there ("7.0 GB"). The unit follows the rounded value, so 1023.6 KB is "1 MB", never "1024 KB".
export function sizeText(bytes: number): string {
  let n = bytes;
  let unit = 0;
  while (unit < UNITS.length - 1 && Number(shown(n, unit)) >= 1024) {
    n /= 1024;
    unit++;
  }
  return `${shown(n, unit)} ${UNITS[unit]}`;
}
