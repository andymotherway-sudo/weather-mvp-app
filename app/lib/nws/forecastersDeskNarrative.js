/**
 * Source-bound AFD/HWO narration for Forecaster's Desk. This deliberately does
 * not try to forecast; it only organizes local NWS statements into a baseline,
 * local impacts, and their stated meteorological mechanisms.
 */

const SECTION_KEY = /^(SYNOPSIS|UPDATE|SHORT TERM|LONG TERM|AVIATION|FIRE WEATHER|MARINE|HYDROLOGY|KEY MESSAGES)\b/i;
const CONTROL_LINE = /^(?:\d{3}\s+)?(?:FXUS|FLUS|AWUS|NOUS|AFD|HWO)[A-Z0-9]{2,8}\b/i;
const ISSUANCE_LINE = /^\d{3}\s+\d{3,4}\s+(?:AM|PM)\s+(?:MST|MDT|PST|PDT|CST|CDT|EST|EDT|UTC)\b/i;
const WEEKDAY = '(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)';
const TIME_PATTERN = new RegExp(
  `\\b(?:late tonight|early tonight|tonight|overnight|today|tomorrow|this (?:afternoon|evening|weekend|week)|(?:early|late) each afternoon|each afternoon|every afternoon|early next week|late next week|next week|through (?:the )?(?:weekend|period|week|${WEEKDAY})|by (?:${WEEKDAY}|the end of (?:the )?(?:week|weekend))|${WEEKDAY}(?:\\s+(?:morning|afternoon|evening|night))?)\\b`,
  'i',
);
const UNCERTAINTY = /\b(?:may|might|could|chance|possible|potential|likely|uncertain|appears?|expected)\b/i;
const LOCAL_SCOPE = /\b(?:Arizona|Phoenix|lower deserts?|high terrain|south-central|southeast|southwest|central|metro|valley|desert|mountains?|foothills?|local|area|region|across)\b/i;

function cleanText(value) {
  return value
    .replace(/\r/g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.!?;:])/g, '$1')
    // AFDs often use a leading hyphen for a wrapped bullet. It is source
    // formatting, not part of the forecast sentence shown in the timeline.
    .replace(/^(?:[-*•]+|\d+[.)])\s+/, '')
    .trim();
}

function sectionKey(value) {
  const normalized = value.trim().replace(/^&&\s*/, '').replace(/^\.+\s*/, '');
  return normalized.match(SECTION_KEY)?.[1].toUpperCase() ?? null;
}

function isControlLine(value) {
  const line = value.trim();
  return !line || line === '$$' || /^&&\s*$/.test(line) || CONTROL_LINE.test(line) || ISSUANCE_LINE.test(line) || /^Updated\s+(?:Aviation|Fire Weather|Marine)\b/i.test(line) || /^(?:National Weather Service|Area Forecast Discussion|Hazardous Weather Outlook)\b/i.test(line) || /^\.{2,}/.test(line);
}

function sourceSentences(products) {
  const records = [];
  for (const [source, product] of [['afd', products?.afd], ['hwo', products?.hwo]]) {
    if (!product?.text) continue;
    let section = null;
    const sectionText = new Map();
    for (const rawLine of product.text.split('\n')) {
      const nextSection = sectionKey(rawLine);
      if (nextSection) {
        section = nextSection;
        continue;
      }
      if (isControlLine(rawLine)) continue;
      const line = cleanText(rawLine);
      if (!line || line.includes('...')) continue;
      sectionText.set(section ?? 'GENERAL', `${sectionText.get(section ?? 'GENERAL') ?? ''} ${line}`.trim());
    }
    for (const [recordSection, text] of sectionText) {
      for (const sentence of text.split(/(?<=[.!?])\s+/).map(cleanText)) {
        if (sentence.length < 38 || !/[.!?]$/.test(sentence) || sentence.includes('...')) continue;
        records.push({ source, section: recordSection, text: sentence, issuedAt: product?.issuedAt ?? null });
      }
    }
  }
  const seen = new Set();
  return records.filter((record) => {
    const key = record.text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function hasExpiredRelativeTiming(timing, issuedAt, nowMs) {
  if (!timing || !issuedAt || !Number.isFinite(nowMs)) return false;
  const issued = Date.parse(issuedAt);
  if (!Number.isFinite(issued)) return false;
  const normalized = timing.toLowerCase();
  // These terms are tied to the discussion's issuance date. Do not keep an
  // overnight event in the future after its stated overnight window has passed.
  if (/\b(?:late tonight|early tonight|tonight|overnight)\b/.test(normalized)) {
    return nowMs > issued + 18 * 60 * 60 * 1000;
  }
  return false;
}

function impactCategories(text) {
  const categories = [];
  if (/\b(thunder|severe|tornado|hail|flash flood)\b/i.test(text)) categories.push('hazard');
  const hasWind = /\b(winds?|gust(?:y|s)?|breezy|windy|blowing dust)\b/i.test(text);
  const hasPrecipitation = /\b(rain|showers?|precipitation|snow|ice|drizzle|thunderstorms?)\b/i.test(text);
  if (hasWind && hasPrecipitation && /\b(?:as well as|breezy to windy|windy conditions)\b/i.test(text)) categories.push('wind', 'precipitation');
  else if (hasPrecipitation) categories.push('precipitation');
  if (hasWind && !categories.includes('wind')) categories.push('wind');
  if (/\b(fog|clear|cloud|dry\b|tranquil|sky|sunshine)\b/i.test(text)) categories.push('sky');
  if (/\b(temperature|temperatures|warm|warming|cool|cooling|cold|freeze|heat|highs|lows|snow levels?)\b/i.test(text)) categories.push('temperature');
  return categories;
}

function hasMechanism(text) {
  return /\b(ridge|ridging|trough|shortwave|front|frontal|high pressure|low pressure|pressure gradient|surface high|surface low|moisture transport|jet stream)\b/i.test(text);
}

function temperatureTrend(text) {
  if (/\b(cold|colder|cool|cooler|cooling|freeze|below normal)\b/i.test(text)) return 'cooler';
  if (/\b(warm|warmer|warming|above normal|heat)\b/i.test(text)) return 'warmer';
  return 'steady';
}

function timingFor(text) {
  const match = text.match(TIME_PATTERN);
  return match ? cleanText(match[0]).replace(/\bthe\s+(?=weekend)/i, 'the ') : null;
}

function hasLocalImpact(text, category) {
  if (!category || category === 'mechanism') return false;
  if (/\b(?:Pacific Northwest|West Coast|Great Basin)\b/i.test(text) && !LOCAL_SCOPE.test(text)) return false;
  if (category === 'sky' || category === 'temperature') return true;
  return LOCAL_SCOPE.test(text) || /\b(?:will result|will bring|will produce|expected|likely|possible|chance)\b/i.test(text);
}

function isSupportedImpact(text, category) {
  // Do not promote a possible mechanism into a local outcome when the only
  // concrete local condition in the sentence remains unchanged or above normal.
  if (category === 'temperature' && /\b(remains? uncertain|uncertain)\b/i.test(text) && /\b(?:front|surge)\b/i.test(text) && /\b(?:above normal|above seasonal normals?)\b/i.test(text)) return false;
  return true;
}

function scopeFor(text) {
  const match = text.match(/\b(?:mainly |especially |across |over |for )?(?:the )?(?:Arizona High Terrain|lower deserts?|Phoenix metro|Phoenix area|deserts?|mountains?|foothills?|valley|south-central Arizona|southeast California)\b/i);
  return match ? cleanText(match[0]).replace(/^(?:mainly|especially|across|over|for)\s+/i, '') : null;
}

function normalizeWords(value) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').split(' ').filter((word) => word.length > 3 && !['weather', 'conditions', 'across', 'through', 'forecast', 'expected'].includes(word));
}

function sharesMeaning(a, b) {
  const aWords = new Set(normalizeWords(a));
  const bWords = new Set(normalizeWords(b));
  let shared = 0;
  for (const word of aWords) if (bWords.has(word)) shared += 1;
  return shared >= 2 || (aWords.has('dry') && bWords.has('dry')) || (aWords.has('wind') && bWords.has('wind'));
}

function skyRegime(text) {
  if (/\bfog\b/i.test(text)) return 'fog';
  if (/\b(dry|clear|tranquil)\b/i.test(text)) return 'dry-clear';
  return 'other-sky';
}

function makeHeadline(candidate) {
  const when = candidate.timing ?? 'ahead';
  if (candidate.category === 'wind') {
    const intensity = /\bbreezy to windy\b/i.test(candidate.text) ? 'Breezy to windy' : /\bwindy\b/i.test(candidate.text) ? 'Windier' : /\bbreezy\b/i.test(candidate.text) ? 'Breezier' : /\bgusty\b/i.test(candidate.text) ? 'Gusty winds' : 'Increasing winds';
    return `${intensity} ${when}`;
  }
  if (candidate.category === 'precipitation') {
    const kind = /\bsnow\b/i.test(candidate.text) ? 'Snow chance' : /\bshower|rain\b/i.test(candidate.text) ? 'Rain chance' : 'Precipitation chance';
    return `${kind} ${when}`;
  }
  if (candidate.category === 'temperature') {
    const trend = temperatureTrend(candidate.text) === 'cooler' ? 'Cooler temperatures' : temperatureTrend(candidate.text) === 'warmer' ? 'Warmer temperatures' : 'Temperature change';
    return `${trend} ${when}`;
  }
  if (candidate.category === 'hazard') return `Storm risk ${when}`;
  if (/\bfog\b/i.test(candidate.text)) return `Fog risk ${when}`;
  return `Sky conditions ${when}`;
}

function supportingDetail(candidate) {
  const sentence = candidate.text;
  if (candidate.category === 'wind') {
    const extra = sentence.match(/\b(?:as well as|with)\s+(.+?)[.!?]$/i)?.[1];
    if (extra && extra.length >= 24) {
      const detail = `${extra[0].toUpperCase()}${extra.slice(1)}`.replace(/\bchances\s+(mainly|especially|across|over)\b/i, 'chances are $1');
      return `${detail.replace(/[.!?]+$/, '')}.`;
    }
  }
  return sentence;
}

function storyKey(candidate) {
  const period = (candidate.timing ?? 'unspecified').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const trend = candidate.category === 'temperature' ? temperatureTrend(candidate.text) : candidate.category;
  return `${candidate.category}:${trend}:${period}`;
}

function candidateRecords(records) {
  return records.flatMap((record) => {
    const categories = impactCategories(record.text);
    // One source sentence describes one forecast development. A sentence that
    // mentions rain and wind belongs to the precipitation story; it must not
    // become two visually identical timeline rows.
    const windLeads = /\b(?:breezy to windy|windy|breezy|gusty)\s+(?:conditions?|winds?)\b.*\b(?:rain|showers?|precipitation|snow)\b/i.test(record.text);
    const category = categories.includes('hazard') ? 'hazard'
      : categories.includes('precipitation') && windLeads ? 'wind'
      : categories.includes('precipitation') ? 'precipitation'
        : categories.includes('wind') ? 'wind'
          : categories.includes('temperature') ? 'temperature'
            : categories[0];
    return category && hasLocalImpact(record.text, category) && isSupportedImpact(record.text, category)
      ? [{ ...record, category, timing: timingFor(record.text), scope: scopeFor(record.text), uncertain: UNCERTAINTY.test(record.text) }]
      : [];
  });
}

function pickBaseline(candidates) {
  const preferred = candidates.filter((candidate) => (candidate.category === 'sky' && /\b(dry|clear|tranquil)\b/i.test(candidate.text)) || (candidate.category === 'temperature' && /\b(above normal|warm|warming|heat|cool|cold)\b/i.test(candidate.text)));
  return preferred.sort((a, b) => {
    const score = (candidate) => (/\b(dry|tranquil|clear|above normal|warm)\b/i.test(candidate.text) ? 3 : 0) + (candidate.timing ? 1 : 0) + (candidate.source === 'afd' ? 1 : 0);
    return score(b) - score(a);
  })[0] ?? null;
}

function changeSummary(change) {
  if (!change) return null;
  const certainty = change.sourceReference.uncertain ? 'may develop' : 'develops';
  if (change.category === 'wind') return `Breezier conditions ${change.sourceReference.uncertain ? 'may develop' : 'develop'}${change.timing ? ` ${change.timing}` : ''}`;
  if (change.category === 'precipitation') return `A precipitation chance ${certainty}${change.timing ? ` ${change.timing}` : ''}`;
  if (change.category === 'temperature') return `${change.headline} is expected`;
  return `${change.headline} is the next local change`;
}

function baselineSummary(baseline, developments) {
  if (!baseline) {
    const firstDevelopment = developments[0];
    if (!firstDevelopment) return null;
    if (firstDevelopment.category === 'sky' && /\bfog\b/i.test(firstDevelopment.localImpact)) return `Fog is the main near-term concern${firstDevelopment.timing ? ` ${firstDevelopment.timing}` : ''}.`;
    if (firstDevelopment.category === 'precipitation') return `Precipitation is the main local weather change${firstDevelopment.timing ? ` ${firstDevelopment.timing}` : ''}.`;
    if (firstDevelopment.category === 'wind') return `Wind is the main local weather change${firstDevelopment.timing ? ` ${firstDevelopment.timing}` : ''}.`;
    return `The local discussion highlights a weather change${firstDevelopment.timing ? ` ${firstDevelopment.timing}` : ''}.`;
  }
  const when = baseline.timing ? ` ${baseline.timing}` : '';
  let first = 'The local forecast is generally steady';
  if (/\b(dry|clear|tranquil)\b/i.test(baseline.text)) first = `Dry, tranquil weather holds${when}`;
  else if (temperatureTrend(baseline.text) === 'warmer') first = `Warmer than normal conditions continue${when}`;
  else if (temperatureTrend(baseline.text) === 'cooler') first = `Cooler conditions hold${when}`;
  else if (/\bclear/i.test(baseline.text)) first = `Clearing is expected${when}`;
  else first = `${makeHeadline(baseline)} is the prevailing pattern`;
  const change = developments[0];
  if (!change) return `${first}.`;
  // The overview establishes the sequence of the pattern. Event-specific
  // impacts and wording stay in the timeline below rather than being copied.
  const nextChange = change.timing && change.timing !== 'Timing in the NWS discussion'
    ? `The next shift in the pattern arrives ${change.timing}.`
    : 'The next distinct weather change is outlined below.';
  return `${first}. ${nextChange}`;
}

function mechanismLabel(text) {
  if (/\b(ridge|ridging)\b/i.test(text)) return 'Upper-air ridge';
  if (/\b(trough|shortwave)\b/i.test(text)) return 'Upper-air trough';
  if (/\b(high pressure|low pressure|pressure gradient|surface high|surface low)\b/i.test(text)) return 'Pressure pattern';
  if (/\b(front|frontal|boundary)\b/i.test(text)) return 'Frontal boundary';
  if (/\b(moisture transport|moisture)\b/i.test(text)) return 'Moisture transport';
  return 'Atmospheric pattern';
}

function mechanismRecords(records) {
  const seen = new Set();
  return records.flatMap((record) => {
    if (!hasMechanism(record.text)) return [];
    if (/\b(?:Pacific Northwest|West Coast|Great Basin)\b/i.test(record.text) && !LOCAL_SCOPE.test(record.text)) return [];
    if (/\b(?:remains? uncertain|uncertain)\b/i.test(record.text)) return [];
    // A front "will bring" weather is an impact, not an explanation. Keep it
    // in What to Expect unless the sentence states the mechanism behind it.
    if (/\b(?:front|frontal|boundary)\b/i.test(record.text)
      && impactCategories(record.text).length
      && !/\b(?:supported by|because|due to|allowing|driven by)\b/i.test(record.text)) return [];
    const label = mechanismLabel(record.text);
    const key = `${label}:${normalizeWords(record.text).slice(0, 6).join(' ')}`;
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ id: key, label, evidence: record.text, learnTopicId: label === 'Pressure pattern' ? 'pressure' : label === 'Frontal boundary' ? 'front-types' : 'area-forecast-discussion', sourceReference: record }];
  }).slice(0, 3);
}

/**
 * @param {{ afd?: { text?: string | null } | null, hwo?: { text?: string | null } | null }} products
 */
function buildForecastersDeskNarrative(products, options = {}) {
  const nowMs = Number.isFinite(options.nowMs) ? options.nowMs : Date.now();
  const records = sourceSentences(products);
  const baseline = pickBaseline(candidateRecords(records));
  const selected = [];
  const seen = new Set();
  for (const candidate of candidateRecords(records)) {
    if (hasExpiredRelativeTiming(candidate.timing, candidate.issuedAt, nowMs)) continue;
    if (baseline && (candidate === baseline || (candidate.category === 'sky' && baseline.category === 'sky' && skyRegime(candidate.text) === skyRegime(baseline.text)) || (candidate.category === baseline.category && sharesMeaning(candidate.text, baseline.text)))) continue;
    const key = storyKey(candidate);
    if (seen.has(key) || selected.some((event) => event.sourceReference.text === candidate.text || (sharesMeaning(event.sourceReference.text, candidate.text) && event.category === candidate.category) || (event.category === 'temperature' && candidate.category === 'temperature' && temperatureTrend(event.sourceReference.text) === temperatureTrend(candidate.text)))) continue;
    seen.add(key);
    selected.push({
      id: key,
      category: candidate.category,
      headline: makeHeadline(candidate),
      timing: candidate.timing ?? 'Timing in the NWS discussion',
      localImpact: supportingDetail(candidate),
      cause: hasMechanism(candidate.text) ? mechanismLabel(candidate.text) : null,
      sourceReference: candidate,
      icon: candidate.category === 'wind' ? 'navigate-outline' : candidate.category === 'precipitation' ? 'rainy-outline' : candidate.category === 'temperature' ? 'thermometer-outline' : candidate.category === 'hazard' ? 'thunderstorm-outline' : 'partly-sunny-outline',
      learnTopicId: candidate.category === 'wind' ? 'wind' : candidate.category === 'precipitation' ? 'pop' : 'forecast-confidence',
    });
    if (selected.length === 4) break;
  }
  return {
    bigPicture: baselineSummary(baseline, selected),
    developments: selected,
    mechanisms: mechanismRecords(records),
    sourceRecords: records,
  };
}

module.exports = { buildForecastersDeskNarrative };
