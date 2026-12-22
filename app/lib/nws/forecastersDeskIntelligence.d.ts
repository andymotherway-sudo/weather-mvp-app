import type { ForecastersDeskNarrative } from './forecastersDeskNarrative';

export type ForecastDiscussionChange = {
  id: string;
  kind: 'added' | 'removed' | 'timing' | 'uncertainty';
  headline: string;
  detail: string;
  sourceReferences: Array<{ source: 'afd' | 'hwo'; section: string; text: string }>;
};

export function buildForecastDiscussionRevision(
  current: ForecastersDeskNarrative,
  previous: ForecastersDeskNarrative,
): ForecastDiscussionChange[];

export function forecastUncertainty(narrative: ForecastersDeskNarrative): {
  headline: string;
  detail: string;
  sourceReference: { source: 'afd' | 'hwo'; section: string; text: string };
} | null;
