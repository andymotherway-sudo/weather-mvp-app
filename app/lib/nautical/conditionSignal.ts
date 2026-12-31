export type MarineConditionLevel = 'Unknown' | 'Low' | 'Moderate' | 'High' | 'Extreme';

export type MarineConditionSignal = {
  level: MarineConditionLevel;
  text: string;
  completeness: 'none' | 'partial' | 'complete';
  /** The measurements that set the scan-level condition badge. */
  drivers: ('waves' | 'wind')[];
};

function severityForWaveHeight(waveM: number | null | undefined): MarineConditionLevel | null {
  if (waveM == null || !Number.isFinite(waveM) || waveM < 0) return null;
  const feet = Math.max(0, waveM) * 3.28084;
  if (feet < 3) return 'Low';
  if (feet < 6) return 'Moderate';
  if (feet < 10) return 'High';
  return 'Extreme';
}

function severityForWind(
  windKts: number | null | undefined,
  gustKts: number | null | undefined,
): MarineConditionLevel | null {
  const available = [windKts, gustKts].filter(
    (value): value is number => value != null && Number.isFinite(value) && value >= 0,
  );
  if (!available.length) return null;

  const strongest = Math.max(0, ...available);
  if (strongest < 15) return 'Low';
  if (strongest < 25) return 'Moderate';
  if (strongest < 35) return 'High';
  return 'Extreme';
}

const LEVEL_RANK: Record<Exclude<MarineConditionLevel, 'Unknown'>, number> = {
  Low: 1,
  Moderate: 2,
  High: 3,
  Extreme: 4,
};

/**
 * A deliberately small condition signal for scanning current wind and waves.
 * It is not a vessel-specific safety rating and never treats missing data as calm.
 */
export function getMarineConditionSignal(args: {
  waveM: number | null | undefined;
  windKts: number | null | undefined;
  gustKts?: number | null;
}): MarineConditionSignal {
  const waveLevel = severityForWaveHeight(args.waveM);
  const windLevel = severityForWind(args.windKts, args.gustKts);
  const levels = [waveLevel, windLevel].filter(
    (value): value is Exclude<MarineConditionLevel, 'Unknown'> => value != null,
  );

  if (!levels.length) {
    return {
      level: 'Unknown',
      completeness: 'none',
      drivers: [],
      text: 'Wind and wave data are unavailable. Check official marine forecasts and advisories before departure.',
    };
  }

  const level = levels.reduce((worst, current) =>
    LEVEL_RANK[current] > LEVEL_RANK[worst] ? current : worst,
  );
  const completeness = waveLevel && windLevel ? 'complete' : 'partial';
  if (completeness === 'partial' && level === 'Low') return {
    level: 'Unknown', completeness, drivers: [],
    text: 'Incomplete wind/wave data; overall exposure cannot be assessed. Check official marine guidance.',
  };
  const partialSuffix = completeness === 'partial' ? ' One of wind or wave height is unavailable.' : '';

  const drivers = [
    ...(waveLevel === level ? ['waves' as const] : []),
    ...(windLevel === level ? ['wind' as const] : []),
  ];

  const text =
    level === 'Extreme' && drivers.length === 1 && drivers[0] === 'waves'
      ? 'Very large seas are indicated; wind is a secondary factor in the available data.'
      : level === 'Extreme' && drivers.length === 1 && drivers[0] === 'wind'
        ? 'Severe winds are indicated; seas are a secondary factor in the available data.'
        : level === 'Extreme'
          ? 'Very large seas and severe winds are indicated.'
          : level === 'High' && drivers.length === 1 && drivers[0] === 'waves'
            ? 'Rough seas may challenge smaller vessels.'
            : level === 'High' && drivers.length === 1 && drivers[0] === 'wind'
              ? 'Strong winds may challenge smaller vessels.'
              : level === 'High'
                ? 'Rough winds or seas may challenge smaller vessels.'
                : level === 'Moderate'
                  ? 'Winds or seas may be uncomfortable for some trips.'
                  : 'Lower wind and wave exposure in the available data.';

  return {
    level,
    completeness,
    drivers,
    text: `${text}${partialSuffix}`,
  };
}
