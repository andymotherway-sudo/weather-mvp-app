import type { MarineForecastContract, MarineForecastHour } from '../nautical/marineForecastContract';

export type MarineForecastLayerId = 'wind' | 'totalWave' | 'primarySwell' | 'oceanCurrent';

export type MarineSpatialForecastSource = {
  id: string;
  verified: boolean;
  frameIsos: string[];
  layerIds: MarineForecastLayerId[];
};

export const MARINE_TIMELINE_PREFETCH_RADIUS = 1;

export function usableMarineTimelineHours(contract: MarineForecastContract): MarineForecastHour[] {
  return contract.hours.filter((hour) => Number.isFinite(Date.parse(hour.validAt)));
}

export function clampMarineTimelineFrame(index: number, frameCount: number) {
  if (frameCount <= 0) return 0;
  return Math.max(0, Math.min(frameCount - 1, Math.floor(index)));
}

export function nextMarineTimelineFrame(index: number, frameCount: number) {
  if (frameCount <= 0) return 0;
  return (clampMarineTimelineFrame(index, frameCount) + 1) % frameCount;
}

/** Limits a future spatial provider to the adjacent frames needed for smooth playback. */
export function nearbyMarineTimelineFrames(index: number, frameCount: number, radius = MARINE_TIMELINE_PREFETCH_RADIUS) {
  if (frameCount <= 1 || radius <= 0) return [] as number[];

  const current = clampMarineTimelineFrame(index, frameCount);
  const boundedRadius = Math.min(2, Math.floor(radius));
  const frames = new Set<number>();
  for (let offset = 1; offset <= boundedRadius; offset += 1) {
    frames.add((current + offset) % frameCount);
    frames.add((current - offset + frameCount) % frameCount);
  }
  return [...frames];
}

/**
 * Point forecasts are not spatial map products. This stays false until a
 * licensed raster/vector source verifies coverage and valid-time semantics.
 */
export function supportsMarineSpatialLayer(
  source: MarineSpatialForecastSource | null,
  layerId: MarineForecastLayerId,
  validAt: string,
) {
  return !!source?.verified && source.layerIds.includes(layerId) && source.frameIsos.includes(validAt);
}

export function marineSpatialLayersAvailable(contract: MarineForecastContract, source: MarineSpatialForecastSource | null = null) {
  const hour = activeMarineTimelineHour(contract, 0);
  return !!hour && source != null && source.layerIds.some((layerId) => supportsMarineSpatialLayer(source, layerId, hour.validAt));
}

export function activeMarineTimelineHour(contract: MarineForecastContract, frameIndex: number) {
  const hours = usableMarineTimelineHours(contract);
  return hours[clampMarineTimelineFrame(frameIndex, hours.length)] ?? null;
}
