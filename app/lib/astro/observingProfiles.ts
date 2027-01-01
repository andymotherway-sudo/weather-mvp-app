import type { AstroHourRow } from './locationAstro';
import { assessDewRisk, assessWindStability, selectPracticalWindow } from './observingConditions';

export type ObservingInterest = 'general' | 'deep-sky' | 'planetary-lunar' | 'deep-sky-imaging' | 'milky-way' | 'meteor-shower';
export type EquipmentProfile = 'none' | 'naked-eye' | 'binoculars' | 'camera-tripod' | 'dobsonian' | 'refractor' | 'sct-mak' | 'tracked-imaging';

export const OBSERVING_INTERESTS: Array<{ id: ObservingInterest; label: string }> = [
  { id: 'general', label: 'General astronomy' }, { id: 'deep-sky', label: 'Visual deep sky' },
  { id: 'planetary-lunar', label: 'Planetary / lunar' }, { id: 'deep-sky-imaging', label: 'Deep-sky imaging' },
  { id: 'milky-way', label: 'Milky Way photography' }, { id: 'meteor-shower', label: 'Meteor showers' },
];
export const EQUIPMENT_PROFILES: Array<{ id: EquipmentProfile; label: string }> = [
  { id: 'none', label: 'No equipment' }, { id: 'naked-eye', label: 'Naked eye' }, { id: 'binoculars', label: 'Binoculars' },
  { id: 'camera-tripod', label: 'Camera + tripod' }, { id: 'dobsonian', label: 'Dobsonian telescope' },
  { id: 'refractor', label: 'Refractor telescope' }, { id: 'sct-mak', label: 'SCT / Maksutov' }, { id: 'tracked-imaging', label: 'Tracked imaging' },
];

export type ProfileAssessment = { label: string; suitability: 'favorable' | 'usable' | 'limited' | 'insufficient'; score: number | null; window: { start: string; end: string; durationHours: number } | null; reasons: string[] };

function profileFactors(profile: ObservingInterest) {
  if (profile === 'planetary-lunar') return { darkness: 0.05, moon: 0.05, transparency: 0.2, stability: 0.45, cloud: 0.25, duration: 1 };
  if (profile === 'deep-sky-imaging') return { darkness: 0.2, moon: 0.2, transparency: 0.2, stability: 0.15, cloud: 0.25, duration: 2 };
  if (profile === 'milky-way') return { darkness: 0.25, moon: 0.25, transparency: 0.2, stability: 0.05, cloud: 0.25, duration: 2 };
  if (profile === 'meteor-shower') return { darkness: 0.25, moon: 0.25, transparency: 0.1, stability: 0.05, cloud: 0.35, duration: 2 };
  if (profile === 'deep-sky') return { darkness: 0.2, moon: 0.2, transparency: 0.25, stability: 0.1, cloud: 0.25, duration: 1 };
  return { darkness: 0.2, moon: 0.15, transparency: 0.2, stability: 0.15, cloud: 0.3, duration: 1 };
}

function profileLabel(profile: ObservingInterest) { return OBSERVING_INTERESTS.find((item) => item.id === profile)?.label ?? 'General astronomy'; }

export function assessObservingProfile(args: { profile: ObservingInterest; equipment: EquipmentProfile; hours: AstroHourRow[]; generalScore: number | null }): ProfileAssessment {
  const usable = args.hours.filter((hour) => hour.score != null);
  if (!usable.length || args.generalScore == null) return { label: profileLabel(args.profile), suitability: 'insufficient', score: null, window: null, reasons: ['General Sky Score or essential weather inputs are unavailable.'] };
  const f = profileFactors(args.profile);
  const best = usable.reduce((winner, hour) => (hour.score ?? -1) > (winner.score ?? -1) ? hour : winner, usable[0]);
  const practical = selectPracticalWindow(args.hours);
  let score = args.generalScore;
  const reasons: string[] = [];
  if (args.profile === 'planetary-lunar') reasons.push('Moonlight and urban light pollution are less restrictive for lunar and planetary targets.');
  if ((args.profile === 'deep-sky' || args.profile === 'deep-sky-imaging' || args.profile === 'milky-way') && best.moonIsUp) { score -= Math.round(18 * f.moon); reasons.push('Moonlight may wash out faint targets.'); }
  if ((args.profile === 'deep-sky-imaging' || args.profile === 'milky-way') && (assessWindStability(usable).condition === 'increasing-risk' || assessWindStability(usable).condition === 'significant-concern')) { score -= 15; reasons.push('Gusts may introduce vibration during imaging.'); }
  if (args.equipment !== 'none' && args.equipment !== 'naked-eye') {
    const dew = assessDewRisk(best);
    if (dew.level === 'high' || dew.level === 'very-high') reasons.push('Dew protection may be useful during the selected period.');
  }
  const duration = practical?.durationHours ?? 0;
  if (duration < f.duration) reasons.push(`A continuous period of at least ${f.duration} hours was not identified.`);
  if (args.profile === 'meteor-shower') reasons.push('Target visibility is not claimed without event radiant and altitude data.');
  score = Math.max(0, Math.min(100, score));
  const suitability = duration < f.duration ? 'limited' : score >= 75 ? 'favorable' : score >= 50 ? 'usable' : 'limited';
  return { label: profileLabel(args.profile), suitability, score, window: practical, reasons: reasons.slice(0, 3) };
}
