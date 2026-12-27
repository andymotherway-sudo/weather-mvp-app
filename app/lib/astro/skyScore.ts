import type { AstroInputs } from './openMeteoAstro';

function clamp(n: number, a: number, b: number) {
  return Math.max(a, Math.min(b, n));
}

function pct01(p: number | null | undefined) {
  if (p == null) return null;
  return clamp(p / 100, 0, 1);
}

export type SkyScoreParts = {
  transparency: number;
  /** @deprecated Compatibility alias. This is a surface-stability proxy, not astronomical seeing. */
  seeing: number;
  surfaceStability: number;
  darkness: number;
  moon: number;
  aerosols: number;
  site: number;
  weather: number;
  observer: number;
};

export type SkyScoreDataQuality = {
  status: 'complete' | 'partial' | 'insufficient';
  coverage: number;
  missing: string[];
  seeingBasis: 'surface-stability-proxy';
};

export type SkyScorePoint = {
  lat: number;
  lon: number;
  score: number;
  parts: SkyScoreParts;
};

/**
 * Select the cloud profile that accompanies a displayed observing window.
 * Scores can tie after integer rounding, so score alone is not a valid time
 * selector when a canonical best-window start is available.
 */
export function selectSkyScoreCloudHour<T extends { time: string; score: number }>(args: {
  hours: T[];
  bestStartTime?: string | null;
  peakScore: number;
}): T | null {
  const { hours, bestStartTime, peakScore } = args;
  if (bestStartTime) {
    const canonicalHour = hours.find((hour) => hour.time === bestStartTime);
    if (canonicalHour) return canonicalHour;
  }
  return hours.find((hour) => hour.score === peakScore) ?? hours[0] ?? null;
}

export type SkyScoreSingleResult = {
  score: number;
  parts: SkyScoreParts;
  quality: SkyScoreDataQuality;
};

export function assessSkyScoreDataQuality(input: AstroInputs): SkyScoreDataQuality {
  const hasCloud =
    input.cloudTotal != null ||
    input.cloudLow != null ||
    input.cloudMid != null ||
    input.cloudHigh != null;
  const checks = [
    { label: 'cloud forecast', available: hasCloud },
    { label: 'visibility', available: input.visibilityM != null },
    { label: 'humidity', available: input.humidityPct != null },
    { label: 'surface wind', available: input.windMps != null || input.gustMps != null },
  ];
  const availableCount = checks.filter((check) => check.available).length;
  const missing = checks.filter((check) => !check.available).map((check) => check.label);
  const coverage = availableCount / checks.length;

  return {
    status: !hasCloud ? 'insufficient' : availableCount === checks.length ? 'complete' : 'partial',
    coverage,
    missing,
    seeingBasis: 'surface-stability-proxy',
  };
}

export function hasPrecipitationSignal(input: Pick<AstroInputs, 'precipitationMm' | 'weatherCode'>) {
  // WMO 51+ covers drizzle, rain, snow, showers, and thunderstorms. Fog (45/48)
  // remains a visibility concern rather than a precipitation assertion.
  return (input.precipitationMm ?? 0) > 0.05 || (input.weatherCode != null && input.weatherCode >= 51);
}

function computeCloudPenalty(input: AstroInputs) {
  const hasCloudInput =
    input.cloudTotal != null ||
    input.cloudLow != null ||
    input.cloudMid != null ||
    input.cloudHigh != null;
  if (!hasCloudInput) return { cloudPenalty: 0.5 };

  const low = pct01(input.cloudLow) ?? 0;
  const mid = pct01(input.cloudMid) ?? 0;
  const high = pct01(input.cloudHigh) ?? 0;
  const total = pct01(input.cloudTotal);

  const cloudPenaltyFromLayers = clamp(0.36 * low + 0.62 * mid + 0.96 * high, 0, 1);

  return {
    cloudPenalty: Math.max(total ?? 0, cloudPenaltyFromLayers),
  };
}

function computeTransparency01(input: AstroInputs) {
  const { cloudPenalty } = computeCloudPenalty(input);

  const visKm = input.visibilityM != null ? input.visibilityM / 1000 : null;
  const visibilityPenalty =
    visKm == null
      ? 0.12
      : clamp((22 - clamp(visKm, 0, 22)) / 22, 0, 1) * 0.4;

  const humidity = input.humidityPct ?? null;
  const humidityPenalty =
    humidity == null
      ? 0.05
      : clamp((humidity - 68) / 32, 0, 1) * 0.24;

  let transparency01 = clamp(1 - (cloudPenalty * 1.02 + visibilityPenalty + humidityPenalty), 0, 1);

  const cloudTotalPct = input.cloudTotal ?? null;

  if (cloudTotalPct != null) {
    if (cloudTotalPct >= 100) {
      transparency01 = Math.min(transparency01, 0.02);
    } else if (cloudTotalPct >= 98) {
      transparency01 = Math.min(transparency01, 0.04);
    } else if (cloudTotalPct >= 95) {
      transparency01 = Math.min(transparency01, 0.07);
    } else if (cloudTotalPct >= 90) {
      transparency01 = Math.min(transparency01, 0.12);
    } else if (cloudTotalPct >= 85) {
      transparency01 = Math.min(transparency01, 0.18);
    }
  }

  if (cloudPenalty >= 0.95) {
    transparency01 = Math.min(transparency01, 0.06);
  } else if (cloudPenalty >= 0.9) {
    transparency01 = Math.min(transparency01, 0.12);
  } else if (cloudPenalty >= 0.85) {
    transparency01 = Math.min(transparency01, 0.18);
  }

  return transparency01;
}

function computeSurfaceStability01(input: AstroInputs) {
  const penalties: number[] = [];

  if (input.windMps != null) {
    penalties.push(clamp((input.windMps - 4) / 10, 0, 1) * 0.42);
  }
  if (input.gustMps != null) {
    penalties.push(clamp((input.gustMps - 6) / 14, 0, 1) * 0.5);
  }
  if (input.humidityPct != null) {
    penalties.push(clamp((input.humidityPct - 85) / 15, 0, 1) * 0.08);
  }

  if (!penalties.length) return 0.5;
  const observedScore = clamp(1 - penalties.reduce((sum, value) => sum + value, 0), 0, 1);
  const coverage = penalties.length / 3;
  return clamp(0.5 + (observedScore - 0.5) * coverage, 0, 1);
}

function computeMoonScore01(args: {
  moonIsUp?: boolean;
  moonIlluminationPct?: number | null;
  darknessScore?: number;
}) {
  const { moonIsUp, moonIlluminationPct, darknessScore } = args;
  if (moonIsUp == null) return 0.5;
  if (!moonIsUp) return 1;

  const illum01 = clamp((moonIlluminationPct ?? 0) / 100, 0, 1);
  const dark01 = clamp(darknessScore ?? 1, 0, 1);

  // Moon matters more when it is actually dark.
  const maxPenalty = 0.82 * dark01;
  return clamp(1 - illum01 * maxPenalty, 0, 1);
}

function computeAerosolScore01(input: AstroInputs) {
  const aerosolIndex = input.aerosolIndex ?? null;
  if (aerosolIndex == null) return 0.5;

  // Expect 0..1, where higher = dirtier sky.
  return clamp(1 - clamp(aerosolIndex, 0, 1), 0, 1);
}

function bortleToScore01(bortle: number | null | undefined) {
  if (bortle == null) return 0.5;
  const b = clamp(bortle, 1, 9);

  // Slightly harsher than linear for bright urban skies.
  const map: Record<number, number> = {
    1: 1.00,
    2: 0.96,
    3: 0.89,
    4: 0.80,
    5: 0.67,
    6: 0.54,
    7: 0.40,
    8: 0.26,
    9: 0.14,
  };

  return map[Math.round(b)] ?? 0.5;
}

function elevationBonus01(elevationM: number | null | undefined) {
  if (elevationM == null || !Number.isFinite(elevationM)) return 0;
  return clamp((elevationM / 2500) * 0.08, 0, 0.08);
}

function computeSiteScore01(input: AstroInputs) {
  const bortle01 = bortleToScore01(input.bortleClass ?? null);
  const elevationBonus = elevationBonus01(input.elevationM ?? null);

  return clamp(bortle01 + elevationBonus, 0, 1);
}

// Keep the app and Worker aligned. The continuous cap reaches 8/100 at 95% cover.
function limitSkyWeather(weather: number, cover: number, wet: boolean) {
  const fraction = Math.max(0, Math.min(1, (cover - 0.75) / 0.20));
  const cap = 0.08 + 0.92 * (1 - fraction) ** 2;
  return Math.min(weather, wet ? 0.08 : cap);
}

export function computeSkyScorePoint(args: {
  input: AstroInputs;
  darknessScore?: number;
  moonIsUp?: boolean;
  moonIlluminationPct?: number | null;
}): SkyScoreSingleResult {
  const { input } = args;
  const darkness01 = clamp(args.darknessScore ?? 1, 0, 1);

  const transparency01 = computeTransparency01(input);
  const surfaceStability01 = computeSurfaceStability01(input);
  const quality = assessSkyScoreDataQuality(input);
  const moon01 = computeMoonScore01({
    moonIsUp: args.moonIsUp,
    moonIlluminationPct: args.moonIlluminationPct,
    darknessScore: darkness01,
  });
  const aerosols01 = computeAerosolScore01(input);
  const site01 = computeSiteScore01(input);

  let weather01 = clamp(
    transparency01 * 0.4 +
      surfaceStability01 * 0.16 +
      darkness01 * 0.20 +
      moon01 * 0.12 +
      aerosols01 * 0.12,
    0,
    1
  );

  // Zero is only a numeric placeholder for charts. Never rank insufficient hours.
  weather01 = quality.status === 'insufficient' ? 0 : limitSkyWeather(
    weather01, computeCloudPenalty(input).cloudPenalty, hasPrecipitationSignal(input),
  );

  const observer01 = clamp(weather01 * (0.35 + 0.65 * site01), 0, 1);
  const score = Math.round(observer01 * 100);

  return {
    score,
    parts: {
      transparency: transparency01,
      seeing: surfaceStability01,
      surfaceStability: surfaceStability01,
      darkness: darkness01,
      moon: moon01,
      aerosols: aerosols01,
      site: site01,
      weather: weather01,
      observer: observer01,
    },
    quality,
  };
}

export function computeSkyScoreGrid(args: {
  inputs: AstroInputs[];
  darknessScoreAt?: (lat: number, lon: number) => number;
}): SkyScorePoint[] {
  const darknessScoreAt = args.darknessScoreAt ?? (() => 1);

  return args.inputs.map((p) => {
    const result = computeSkyScorePoint({
      input: p,
      darknessScore: darknessScoreAt(p.lat, p.lon),
      moonIsUp: undefined,
      moonIlluminationPct: null,
    });

    return {
      lat: p.lat,
      lon: p.lon,
      score: result.score,
      parts: result.parts,
    };
  });
}

export function skyScoreLabel(score: number) {
  if (score >= 85) return 'Excellent';
  if (score >= 70) return 'Very Good';
  if (score >= 55) return 'Good';
  if (score >= 35) return 'Fair';
  return 'Poor';
}

export function bortleLabel(bortle: number | null | undefined) {
  if (bortle == null) return 'Unknown site';
  if (bortle <= 2) return 'Dark site';
  if (bortle <= 4) return 'Rural sky';
  if (bortle <= 6) return 'Suburban sky';
  return 'Urban sky';
}

export function skyScoreSummary(args: {
  score: number;
  cloudTotal?: number | null;
  cloudHigh?: number | null;
  visibilityM?: number | null;
  gustMps?: number | null;
  humidityPct?: number | null;
  elevationM?: number | null;
  moonIsUp?: boolean;
  moonIlluminationPct?: number | null;
  bortleClass?: number | null;
  aerosolIndex?: number | null;
  precipitationMm?: number | null;
  weatherCode?: number | null;
  dataQuality?: SkyScoreDataQuality;
}) {
  const {
    score,
    cloudTotal,
    cloudHigh,
    visibilityM,
    gustMps,
    humidityPct,
    elevationM,
    moonIsUp,
    moonIlluminationPct,
    bortleClass,
    aerosolIndex,
    precipitationMm,
    weatherCode,
    dataQuality,
  } = args;

  if (dataQuality?.status === 'insufficient') {
    return 'Cloud forecast unavailable. Score withheld.';
  }

  if (hasPrecipitationSignal({ precipitationMm, weatherCode })) return 'Rain or other precipitation limits observing';
  if ((cloudTotal ?? 0) >= 95) return 'Overcast skies block observing';
  if ((cloudTotal ?? 0) >= 85) return 'Mostly cloudy skies limit observing';
  if ((bortleClass ?? 0) >= 8) return 'City skyglow strongly limits faint-object contrast';
  if ((bortleClass ?? 0) >= 6) return 'Bright suburban sky cuts into deep-sky detail';
  if ((cloudHigh ?? 0) >= 80) return 'High clouds reduce visibility';
  if (moonIsUp && (moonIlluminationPct ?? 0) >= 60) {
    return 'Moonlight reduces contrast';
  }
  if (aerosolIndex != null && aerosolIndex >= 0.65) {
    return 'Smoke or aerosols reduce transparency';
  }
  if ((visibilityM ?? 20000) < 8000) return 'Hazy sky limits transparency';
  if ((humidityPct ?? 0) >= 88) return 'High humidity softens the sky';
  if ((gustMps ?? 0) >= 10) return 'Wind may reduce stability';
  if ((elevationM ?? 0) >= 1500 && score >= 70) {
    return 'Higher terrain contributes to this score';
  }
  if (score >= 85) return 'Excellent observing conditions';
  if (score >= 70) return 'Very favorable observing';
  if (score >= 55) return 'Decent observing conditions';
  return 'Limited observing conditions';
}
