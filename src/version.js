// App version and release date shown in the footer of every page (and Settings). Bump both with
// each release, together with "version" in package.json.
export const APP_VERSION = '1.16.2';
export const APP_UPDATED = '2026-12-20';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** '2026-12-19' -> '19 Dec 2026' (fixed format, no locale or time-zone shifts). */
export function updatedLabel(iso = APP_UPDATED) {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}
