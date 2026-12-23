export const walkLimit = 505;

// Leave room for a step in any direction, including in aerial view.
const inset = walkLimit - 5;

export function streetStops(roads) {
  const stops = new Map();
  for (const [points, , name] of roads) {
    if (!name) continue;
    for (let i = 1; i < points.length; i++) {
      const [a, b] = points[i - 1];
      const dx = points[i][0] - a;
      const dz = points[i][1] - b;
      const size = Math.hypot(dx, dz);
      if (!size) continue;
      // Intersect the segment's parameter interval with each map axis.
      let start = 0;
      let end = 1;
      for (const [origin, delta] of [[a, dx], [b, dz]]) {
        if (!delta) {
          if (Math.abs(origin) > inset) end = 0;
          continue;
        }
        const low = (-inset - origin) / delta;
        const high = (inset - origin) / delta;
        start = Math.max(start, Math.min(low, high));
        end = Math.min(end, Math.max(low, high));
      }
      const length = (end - start) * size;
      if (length <= (stops.get(name)?.length ?? 0)) continue;
      const mid = (start + end) / 2;
      stops.set(name, { x: a + dx * mid, z: b + dz * mid, dx: dx / size, dz: dz / size, length });
    }
  }
  return stops;
}
