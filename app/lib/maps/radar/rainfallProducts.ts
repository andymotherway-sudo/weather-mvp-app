export const RAINFALL_WINDOWS = ['01', '03', '06', '12', '24', '48', '72'] as const;
export type RainfallProductId = `MultiSensor_QPE_${typeof RAINFALL_WINDOWS[number]}H_Pass2`;
export const RAINFALL_PRODUCTS = RAINFALL_WINDOWS.map(window => ({
  id: `MultiSensor_QPE_${window}H_Pass2` as RainfallProductId,
  hours: Number(window),
  label: 'Totals',
  title: `${Number(window)}h precipitation total (estimate)`,
  note: 'Delayed hourly multi-sensor analysis; accumulation ends at frame time.',
}));
export function getRainfallProduct(id: string) {
  return RAINFALL_PRODUCTS.find(product => product.id === id) ?? null;
}
