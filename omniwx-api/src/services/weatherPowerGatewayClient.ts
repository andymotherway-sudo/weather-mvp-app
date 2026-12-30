// All production WeatherPower fetches pass through one named Durable Object.
// Missing binding fails closed; never fall back to an unprotected provider call.
export type WeatherPowerGatewayEnv = {
  WEATHERPOWER_API_KEY?: string;
  WEATHERPOWER_GATEWAY?: DurableObjectNamespace;
  WEATHERPOWER_DUALPOL_ENABLED?: string;
  WEATHERPOWER_MAX_CONCURRENT?: string;
  WEATHERPOWER_REQUESTS_PER_SECOND?: string;
};
export function protectedWeatherPowerFetch(env: WeatherPowerGatewayEnv): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    if (!env.WEATHERPOWER_GATEWAY) return new Response(null, { status: 503, headers: { 'Retry-After': '60' } });
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const stub = env.WEATHERPOWER_GATEWAY.get(env.WEATHERPOWER_GATEWAY.idFromName('provider-budget-v1'));
    // Never forward caller headers or credentials into the internal request body.
    return stub.fetch('https://weatherpower-gateway.internal/fetch', {
      method: 'POST', body: JSON.stringify({ url }), signal: init?.signal,
    });
  }) as typeof fetch;
}
export function retryAfterSeconds(value: string | null, now: number, fallback: number): number {
  if (!value) return fallback;
  const seconds = /^\d+$/.test(value.trim()) ? Number(value.trim()) : (Date.parse(value) - now) / 1000;
  return Number.isFinite(seconds) && seconds > 0 ? Math.max(fallback, Math.ceil(seconds)) : fallback;
}
