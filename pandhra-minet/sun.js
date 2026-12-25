// Where the sun stands: Meeus' short formulas, good to about a hundredth of a degree. t = a JavaScript time in milliseconds.
const D = Math.PI / 180, { sin, cos, tan, asin, atan2 } = Math;
export function sun(t, lat, lon) {
  const d = t / 864e5 + 2440587.5 - 2451545, T = d / 36525, g = (357.52911 + 35999.05029 * T) * D, L = 280.46646 + 36000.76983 * T, C = (1.914602 - .004817 * T) * sin(g) + .019993 * sin(2 * g) + .000289 * sin(3 * g),
    l = (L + C - .00569 - .00478 * sin((125.04 - 1934.136 * T) * D)) * D, e = (23.439291 - .0130042 * T) * D, ra = atan2(cos(e) * sin(l), cos(l)), de = asin(sin(e) * sin(l)),
    H = (280.46061837 + 360.98564736629 * d + lon) * D - ra, f = lat * D;
  return { el: asin(sin(f) * sin(de) + cos(f) * cos(de) * cos(H)) / D, az: (atan2(-sin(H), tan(de) * cos(f) - sin(f) * cos(H)) / D + 360) % 360 };
}
