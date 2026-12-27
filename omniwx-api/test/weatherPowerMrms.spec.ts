import { describe, expect, it, vi } from "vitest";
import { fetchWeatherPowerMrmsHistory, fetchWeatherPowerMrmsTile, probeWeatherPowerMrmsHistory, probeWeatherPowerMrmsProducts } from "../src/services/weatherPowerMrms";

describe("WeatherPower MRMS service", () => {
  it("uses the Worker-only key and maps immutable frame keys", async () => {
    const fetchSpy = vi.fn(async () => new Response(JSON.stringify({ frames: [{ key: "20261223T120000Z", validTime: "2026-12-23T12:00:00Z" }] }), { status: 200 }));
    const result = await fetchWeatherPowerMrmsHistory({ WEATHERPOWER_API_KEY: "not-a-real-key" }, "composite", fetchSpy as typeof fetch);
    expect(result).toEqual({ ok: true, frames: [{ key: "20261223T120000Z", validTime: "2026-12-23T12:00:00.000Z" }] });
    expect(fetchSpy).toHaveBeenCalledWith("https://weatherpower.app/wpcc-render/v1/mrms/history?product=composite&minutes=60&step=4", expect.objectContaining({ headers: expect.objectContaining({ "X-API-Key": "not-a-real-key" }) }));
  });
  it("does not call WeatherPower without a configured key", async () => {
    const fetchSpy = vi.fn();
    await expect(fetchWeatherPowerMrmsHistory({}, "composite", fetchSpy as typeof fetch)).resolves.toMatchObject({ ok: false, error: "not-configured" });
    await expect(fetchWeatherPowerMrmsTile({}, { key: "frame", z: "1", x: "1", y: "1" }, fetchSpy as typeof fetch)).resolves.toMatchObject({ status: 503 });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("reports public MRMS product identifiers without exposing credentials", async () => {
    const result = await probeWeatherPowerMrmsProducts(
      { WEATHERPOWER_API_KEY: "not-a-real-key" },
      (async () => new Response(JSON.stringify({ products: [{ code: "reflectivity", label: "Composite reflectivity", units: "dBZ", windows: [60] }] }), { status: 200 })) as typeof fetch,
    );
    expect(result).toEqual(expect.objectContaining({
      ok: true,
      productCount: 1,
      productFields: ["code", "label", "units", "windows"],
      productIdentifiers: ["reflectivity"],
      products: [{ code: "reflectivity", label: "Composite reflectivity", units: "dBZ", windows: ["60"] }],
      error: null,
    }));
    expect(JSON.stringify(result)).not.toContain("not-a-real-key");
  });
  it("redacts MRMS payload content in the schema probe", async () => {
    const result = await probeWeatherPowerMrmsHistory({ WEATHERPOWER_API_KEY: "not-a-real-key" }, (async () => new Response(JSON.stringify({ frames: [{ key: "secret-frame", valid: "2026-12-23T12:00:00Z", value: 123 }] }), { status: 200 })) as typeof fetch);
    expect(result).toMatchObject({ ok: true, topLevelKeys: ["frames"], firstItemKeys: { frames: ["key", "valid", "value"] } });
    expect(JSON.stringify(result)).not.toContain("secret-frame");
  });
});
