const QUALIFIER = /\b(?:may|might|could|chance|possible|potential|likely|uncertain|appears?)\b/i;

function clean(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function timing(value) {
  const normalized = clean(value);
  return normalized && normalized !== 'Timing in the NWS discussion' ? normalized : null;
}

function temperatureTrend(value) {
  if (/\b(cold|colder|cool|cooler|cooling|freeze|below normal)\b/i.test(value)) return 'cooler';
  if (/\b(warm|warmer|warming|above normal|heat)\b/i.test(value)) return 'warmer';
  return 'steady';
}

function developmentKey(development) {
  if (development.category === 'temperature') return `temperature:${temperatureTrend(`${development.headline} ${development.localImpact}`)}`;
  return development.category;
}

function qualifierSummary(development) {
  const source = clean(development?.sourceReference?.text);
  const match = source.match(QUALIFIER);
  return match ? match[0].toLowerCase() : null;
}

function developmentLabel(development) {
  return clean(development?.headline).replace(/\s+(?:today|tonight|tomorrow|overnight|early|late|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday).*$/i, '').replace(/\s+$/, '') || 'This development';
}

/**
 * Compares structured, source-bound forecast developments. This intentionally
 * avoids raw-product diffs: an AFD rewrite alone is not a forecast revision.
 */
function buildForecastDiscussionRevision(current, previous) {
  if (!current?.developments?.length || !previous?.developments?.length) return [];
  const priorByKey = new Map(previous.developments.map((development) => [developmentKey(development), development]));
  const currentByKey = new Map(current.developments.map((development) => [developmentKey(development), development]));
  const changes = [];

  for (const development of current.developments) {
    const prior = priorByKey.get(developmentKey(development));
    if (!prior) {
      changes.push({
        id: `new:${development.id}`,
        kind: 'added',
        headline: `New ${developmentLabel(development).toLowerCase()} focus`,
        detail: `The latest discussion now highlights ${developmentLabel(development).toLowerCase()}${timing(development.timing) ? ` ${timing(development.timing)}` : ''}.`,
        sourceReferences: [development.sourceReference],
      });
      continue;
    }

    const currentTiming = timing(development.timing);
    const priorTiming = timing(prior.timing);
    if (currentTiming && priorTiming && currentTiming.toLowerCase() !== priorTiming.toLowerCase()) {
      changes.push({
        id: `timing:${development.id}`,
        kind: 'timing',
        headline: `${developmentLabel(development)} timing updated`,
        detail: `The latest discussion places it ${currentTiming}, rather than ${priorTiming}.`,
        sourceReferences: [development.sourceReference, prior.sourceReference],
      });
      continue;
    }

    const currentQualifier = qualifierSummary(development);
    const priorQualifier = qualifierSummary(prior);
    if (currentQualifier && !priorQualifier) {
      changes.push({
        id: `uncertainty:${development.id}`,
        kind: 'uncertainty',
        headline: `More uncertainty around ${developmentLabel(development).toLowerCase()}`,
        detail: `The latest discussion describes this development as ${currentQualifier}.`,
        sourceReferences: [development.sourceReference, prior.sourceReference],
      });
    }
  }

  for (const development of previous.developments) {
    if (currentByKey.has(developmentKey(development))) continue;
    changes.push({
      id: `removed:${development.id}`,
      kind: 'removed',
      headline: `${developmentLabel(development)} no longer highlighted`,
      detail: `This development appeared in the previous discussion but is not emphasized in the latest one.`,
      sourceReferences: [development.sourceReference],
    });
  }

  return changes.slice(0, 3);
}

function forecastUncertainty(narrative) {
  const entries = (narrative?.developments ?? [])
    .map((development) => ({ development, qualifier: qualifierSummary(development) }))
    .filter((entry) => entry.qualifier);
  if (!entries.length) return null;
  const first = entries[0];
  return {
    headline: `${developmentLabel(first.development)} remains conditional`,
    detail: `The local forecaster uses ${first.qualifier} language for this part of the forecast.`,
    sourceReference: first.development.sourceReference,
  };
}

module.exports = { buildForecastDiscussionRevision, forecastUncertainty };
