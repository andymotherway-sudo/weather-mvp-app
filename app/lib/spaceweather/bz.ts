export function formatBzDirection(value: unknown): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'Bz unavailable';
  if (value <= -2) return `Bz south ${value.toFixed(1)} nT`;
  if (value >= 2) return `Bz north ${value.toFixed(1)} nT`;
  return `Bz near neutral ${value.toFixed(1)} nT`;
}
