import { describe, expect, it, vi } from "vitest";

import { probeWeatherPowerSounding } from "../src/services/weatherPower";

describe("WeatherPower sounding probe", () => {
  it("does not make an upstream request without a configured key", async () => {
    const fetchSpy = vi.fn();
    const result = await probeWeatherPowerSounding({}, { lat: 35.22, lon: -97.44 }, fetchSpy as typeof fetch);

    expect(result).toMatchObject({ ok: false, error: "not-configured", status: null });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("uses the Worker-only API-key header and returns a redacted response shape", async () => {
    const fetchSpy = vi.fn(async () => new Response(JSON.stringify({ profile: [], source: "test" }), {
      status: 200,
      headers: { "content-type": "application/json" },
    }));

    const result = await probeWeatherPowerSounding(
      { WEATHERPOWER_API_KEY: "not-a-real-key" },
      { lat: 35.22, lon: -97.44, model: "hrrr" },
      fetchSpy as typeof fetch,
    );

    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining("https://weatherpower.app/wpcc-api/v1/sounding?"),
      expect.objectContaining({ headers: expect.objectContaining({ "X-API-Key": "not-a-real-key" }) }),
    );
    expect(result).toMatchObject({ ok: true, status: 200, error: null });
    expect(result.responseShape).toEqual({ kind: "object", topLevelKeys: ["profile", "source"] });
    expect(JSON.stringify(result)).not.toContain("not-a-real-key");
  });

  it("classifies provider authentication, access, and rate-limit failures without returning the body", async () => {
    for (const [status, error] of [[401, "authentication"], [402, "payment-required"], [429, "rate-limited"]] as const) {
      const result = await probeWeatherPowerSounding(
        { WEATHERPOWER_API_KEY: "not-a-real-key" },
        { lat: 35.22, lon: -97.44 },
        (async () => new Response("provider detail must not escape", { status })) as typeof fetch,
      );
      expect(result).toMatchObject({ ok: false, status, error });
      expect(JSON.stringify(result)).not.toContain("provider detail");
    }
  });
});
