import type { AstroHourRow } from './locationAstro';
import { assessDewRisk, selectPracticalWindow } from './observingConditions';

export type ObservingInterest = 'general' | 'deep-sky' | 'planetary-lunar' | 'deep-sky-imaging' | 'milky-way' | 'meteor-shower';
export type EquipmentProfile = 'none' | 'naked-eye' | 'binoculars' | 'camera-tripod' | 'dobsonian' | 'refractor' | 'sct-mak' | 'tracked-imaging';
export const OBSERVING_INTERESTS: Array<{ id: ObservingInterest; label: string }> = [
  { id: 'general', label: 'General astronomy' }, { id: 'deep-sky', label: 'Visual deep sky' }, { id: 'planetary-lunar', label: 'Planetary / lunar' },
  { id: 'deep-sky-imaging', label: 'Deep-sky imaging' }, { id: 'milky-way', label: 'Milky Way photography' }, { id: 'meteor-shower', label: 'Meteor showers' },
];
export const EQUIPMENT_PROFILES: Array<{ id: EquipmentProfile; label: string }> = [
  { id: 'none', label: 'No equipment' }, { id: 'naked-eye', label: 'Naked eye' }, { id: 'binoculars', label: 'Binoculars' }, { id: 'camera-tripod', label: 'Camera + tripod' },
  { id: 'dobsonian', label: 'Dobsonian telescope' }, { id: 'refractor', label: 'Refractor telescope' }, { id: 'sct-mak', label: 'SCT / Maksutov' }, { id: 'tracked-imaging', label: 'Tracked imaging' },
];
export type ProfileAssessment = { label: string; suitability: 'favorable' | 'usable' | 'limited' | 'insufficient'; score: number | null; window: { start: string; end: string; durationHours: number } | null; reasons: string[] };
type Factors = { darkness: number; moon: number; transparency: number; stability: number; cloud: number; duration: number; daylight: boolean };
function profileFactors(profile: ObservingInterest): Factors {
  if (profile === 'planetary-lunar') return { darkness: 0, moon: 0, transparency: .25, stability: .45, cloud: .30, duration: 1, daylight: true };
  if (profile === 'deep-sky-imaging') return { darkness: .20, moon: .20, transparency: .20, stability: .15, cloud: .25, duration: 2, daylight: false };
  if (profile === 'milky-way') return { darkness: .25, moon: .25, transparency: .20, stability: .05, cloud: .25, duration: 2, daylight: false };
  if (profile === 'meteor-shower') return { darkness: .25, moon: .25, transparency: .10, stability: .05, cloud: .35, duration: 2, daylight: false };
  if (profile === 'deep-sky') return { darkness: .20, moon: .20, transparency: .25, stability: .10, cloud: .25, duration: 1, daylight: false };
  return { darkness: .20, moon: .15, transparency: .20, stability: .15, cloud: .30, duration: 1, daylight: false };
}
const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
function profileLabel(profile: ObservingInterest) { return OBSERVING_INTERESTS.find((item) => item.id === profile)?.label ?? 'General astronomy'; }
function equipmentLimits(equipment: EquipmentProfile) {
  if (equipment === 'tracked-imaging') return { sustained: 5, gust: 8, dew: true };
  if (equipment === 'camera-tripod') return { sustained: 7, gust: 10, dew: true };
  if (equipment === 'dobsonian' || equipment === 'refractor' || equipment === 'sct-mak') return { sustained: 8, gust: 12, dew: true };
  if (equipment === 'binoculars') return { sustained: 10, gust: 15, dew: false };
  return { sustained: 12, gust: 15, dew: false };
}
function shortTime(iso: string, timeZone?: string) {
  const wall = iso.match(/^[0-9]{4}-[0-9]{2}-[0-9]{2}[T\s]([0-9]{2}):([0-9]{2})/);
  if (wall && !/(?:Z|[+-]\d{2}:\d{2})$/i.test(iso)) {
    const hour = Number(wall[1]);
    return `${hour % 12 || 12}:${wall[2]} ${hour >= 12 ? 'PM' : 'AM'}`;
  }
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(11, 16);
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', timeZone });
}
function hourScore(hour: AstroHourRow, f: Factors, profile: ObservingInterest): number | null {
  if (!finite(hour.score) || !finite(hour.cloudTotal) || !finite(hour.windMps) || !finite(hour.gustMps) || hour.precipitationMm == null || hour.precipitationMm > 0) return null;
  const darkness = profile === 'planetary-lunar' ? 100 : (hour.isTrueDark ? 100 : hour.isNight ? 65 : 0);
  const moon = profile === 'planetary-lunar' ? 100 : (hour.moonIsUp ? 35 : 100);
  // Visibility is optional context; absent visibility does not claim perfect
  // transparency, so use a neutral component rather than a favorable default.
  const transparency = finite(hour.visibilityM) ? Math.max(0, Math.min(100, (hour.visibilityM / 30000) * 100)) : 50;
  const cloud = Math.max(0, 100 - hour.cloudTotal);
  const stability = Math.max(0, 100 - Math.max(hour.windMps / 12, hour.gustMps / 15) * 100);
  const baseWeight = 1 - f.darkness - f.moon - f.transparency - f.stability - f.cloud;
  return Math.round(darkness * f.darkness + moon * f.moon + transparency * f.transparency + stability * f.stability + cloud * f.cloud + hour.score * baseWeight);
}
export function assessObservingProfile(args: { profile: ObservingInterest; equipment: EquipmentProfile; hours: AstroHourRow[]; generalScore: number | null; timeZone?: string }): ProfileAssessment {
  const f = profileFactors(args.profile);
  const limits = equipmentLimits(args.equipment);
  const usable = args.hours.filter((hour) => hourScore(hour, f, args.profile) != null);
  if (!usable.length || args.generalScore == null) return { label: profileLabel(args.profile), suitability: 'insufficient', score: null, window: null, reasons: ['This profile needs complete hourly cloud, visibility, wind, gust and precipitation data.'] };
  const scored = usable.map((hour) => ({ hour, score: hourScore(hour, f, args.profile)! }));
  const profileHours = args.hours.map((hour) => ({ ...hour, score: hourScore(hour, f, args.profile) }));
  const practical = selectPracticalWindow(profileHours, { minimumHours: f.duration, maxSustainedMps: limits.sustained, maxGustMps: limits.gust, allowDaylight: f.daylight });
  const windowRows = practical ? scored.filter(({ hour }) => Date.parse(hour.time) >= Date.parse(practical.start) && Date.parse(hour.time) < Date.parse(practical.end)) : [];
  const score = windowRows.length ? Math.round(windowRows.reduce((sum, row) => sum + row.score, 0) / windowRows.length) : null;
  const reasons: string[] = [];
  if (args.profile === 'planetary-lunar') reasons.push('Planetary and lunar suitability emphasizes cloud, transparency and steadiness; darkness and light pollution are not penalties.');
  if (args.profile === 'meteor-shower') reasons.push('Meteor shower target visibility is not claimed without event radiant and altitude data; this assessment covers sky conditions only.');
  // Reasons are scoped to the selected session. Conditions after the session
  // are reported separately so a late-night deterioration cannot disqualify an
  // otherwise suitable evening setup.
  if (practical) {
    const sessionEnd = Date.parse(practical.end);
    const sessionRows = usable.filter((hour) => Date.parse(hour.time) >= Date.parse(practical.start) && Date.parse(hour.time) < sessionEnd);
    const laterRows = args.hours.filter((hour) => Date.parse(hour.time) >= sessionEnd);
    const sessionDew = sessionRows.map(assessDewRisk);
    const sessionGust = sessionRows.reduce<number | null>((max, hour) => finite(hour.gustMps) ? Math.max(max ?? hour.gustMps, hour.gustMps) : max, null);
    if (args.profile === 'deep-sky-imaging' && (sessionDew.some((d) => d.level === 'high' || d.level === 'very-high') || (sessionGust != null && sessionGust >= 10))) {
      reasons.push(`During your session, gusts reach ${sessionGust == null ? 'unavailable' : `${Math.round(sessionGust * 2.23694)} mph`} or dew risk is elevated for long exposures.`);
    }
    if (limits.dew && sessionDew.some((d) => ['high', 'very-high'].includes(d.level))) reasons.push('Dew protection is relevant during this session for the selected equipment.');
    const laterGust = laterRows.reduce<number | null>((max, hour) => finite(hour.gustMps) ? Math.max(max ?? hour.gustMps, hour.gustMps) : max, null);
    if (laterGust != null && (sessionGust == null || laterGust > sessionGust) && laterRows.length) reasons.push(`Later overnight gusts reach ${Math.round(laterGust * 2.23694)} mph after ${shortTime(laterRows[0].time, args.timeZone)}.`);
  } else {
    reasons.push(`No continuous ${f.duration}-hour period meets this profile and equipment’s wind, dew, darkness and precipitation requirements.`);
    const peakGust = args.hours.reduce<number | null>((max, hour) => finite(hour.gustMps) ? Math.max(max ?? hour.gustMps, hour.gustMps) : max, null);
    const elevatedDew = args.hours.some((hour) => ['high', 'very-high'].includes(assessDewRisk(hour).level));
    if (args.profile === 'deep-sky-imaging' && (peakGust != null || elevatedDew)) reasons.push(`${peakGust != null ? `Gusts reach ${Math.round(peakGust * 2.23694)} mph` : 'Dew risk is elevated'} during the available forecast.`);
  }
  const normalizedScore = score == null ? null : (!usable.some((hour) => finite(hour.visibilityM)) && (args.profile === 'general' || args.profile === 'planetary-lunar') ? args.generalScore : score);
  const suitability = normalizedScore == null ? 'limited' : normalizedScore >= 75 ? 'favorable' : normalizedScore >= 50 ? 'usable' : 'limited';
  return { label: profileLabel(args.profile), suitability, score: normalizedScore, window: practical, reasons: reasons.slice(0, 3) };
}
