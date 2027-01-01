export type AuroraPresentationFactors = {
  darkness: string;
  clouds: string;
  ovation: string;
};

/** Short, evidence-bound label for compact cards. Long factor narratives stay in detail sections. */
export function auroraHeadline(factors: AuroraPresentationFactors): string {
  if (factors.darkness === 'Daylight or twilight') return 'Daylight';
  if (factors.clouds === 'Cloud forecast unavailable or stale') return 'Cloud data unavailable';
  const cloudMatch = factors.clouds.match(/^(\d+)%/);
  if (cloudMatch && Number(cloudMatch[1]) >= 80) return 'Cloud limited';
  if (factors.ovation === 'Current OVATION context unavailable') return 'Aurora data unavailable';
  return 'Viewing conditions';
}
