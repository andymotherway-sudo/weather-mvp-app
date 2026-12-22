/**
 * The seven-day Marine Outlook data is a design fixture, not a live forecast.
 * Keep it available while developing, but never expose it in a release build.
 */
export function isMarineForecastPreviewEnabled(isDevelopment: boolean) {
  return isDevelopment;
}
