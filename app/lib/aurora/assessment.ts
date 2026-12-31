export type AuroraFactors = {
  latitude?: number | null;
  kp?: number | null;
  geomagneticTime?: string | null;
  isDark?: boolean | null;
  cloudPct?: number | null;
  weatherTime?: string | null;
  ovationTime?: string | null;
  now?: number;
};

/** Match offset-free provider hours in the observing site's zone, never the
 * phone's zone. Ambiguous/unknown zones withhold the factor. */
export function currentAuroraHour<T extends { time: string }>(hours: T[], timeZone: string | null | undefined, now = Date.now()): T | null {
  let wallHour: string | null = null;
  try {
    if (timeZone) {
      const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(now);
      const part = (type: string) => parts.find(p => p.type === type)?.value;
      wallHour = `${part('year')}-${part('month')}-${part('day')}T${part('hour')}`;
    }
  } catch { return null; }
  return hours.find(hour => {
    if (/(?:Z|[+-]\d{2}:\d{2})$/.test(hour.time)) {
      const stamp = Date.parse(hour.time);
      return Number.isFinite(stamp) && stamp <= now && now - stamp < 3600_000;
    }
    return wallHour != null && hour.time.slice(0, 13) === wallHour;
  }) ?? null;
}

/** Separate dated factors, never a calibrated local viewing probability. */
export function auroraFactors(input: AuroraFactors) {
  const now = input.now ?? Date.now();
  const fresh = (time: string | null | undefined, age: number) => {
    const ms = Date.parse(time ?? '');
    return Number.isFinite(ms) && ms <= now + 5 * 60_000 && now - ms <= age;
  };
  const weatherFresh = fresh(input.weatherTime, 90 * 60_000);
  const cloud = input.cloudPct;
  const cloudKnown = weatherFresh && typeof cloud === 'number' && Number.isFinite(cloud) && cloud >= 0 && cloud <= 100;
  const darkness = !weatherFresh || input.isDark == null ? 'Darkness unavailable' : input.isDark ? 'Locally dark' : 'Daylight or twilight';
  const clouds = cloudKnown ? `${Math.round(cloud!)}% modeled cloud cover` : 'Cloud forecast unavailable or stale';
  const kp = typeof input.kp === 'number' && Number.isFinite(input.kp) && input.kp >= 0 && input.kp <= 9 && fresh(input.geomagneticTime, 4 * 3600_000)
    ? `Planetary Kp ${input.kp.toFixed(1)}` : 'Geomagnetic data unavailable or stale';
  const location = typeof input.latitude === 'number' && Number.isFinite(input.latitude) && Math.abs(input.latitude) <= 90
    ? `${Math.abs(input.latitude).toFixed(1)}°${input.latitude < 0 ? 'S' : 'N'}` : 'Location unavailable';
  const ovation = fresh(input.ovationTime, 90 * 60_000) ? 'Dated NOAA OVATION context available' : 'Current OVATION context unavailable';
  return { darkness, clouds, kp, location, ovation,
    summary: [location, darkness, clouds, kp, ovation].join(' · '),
    limitation: 'Geomagnetic activity is not a local viewing probability. Clouds, darkness and the auroral oval must be considered separately.' };
}
