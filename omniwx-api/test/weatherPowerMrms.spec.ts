import { describe, expect, it, vi } from "vitest";
import { validWeatherPowerMrmsFrame, fetchWeatherPowerMrmsHistory, fetchWeatherPowerMrmsTile, probeWeatherPowerMrmsHistory, probeWeatherPowerMrmsProducts } from "../src/services/weatherPowerMrms";

it('bounds public MRMS identities by product, calendar validity and retained time', () => {
  const now=Date.parse('2026-12-30T12:00:00Z');
  expect(validWeatherPowerMrmsFrame('EchoTop_18_00.50__20261230-115000','EchoTop_18',now)).toBe(true);
  expect(validWeatherPowerMrmsFrame('RotationTrack30min_00.50__20261230-115000','rotation',now)).toBe(true);
  expect(validWeatherPowerMrmsFrame('RotationTrackML30min_00.50__20261230-115000','rotation_mid',now)).toBe(true);
  expect(validWeatherPowerMrmsFrame('RotationTrackML30min_00.50__20261230-115000','rotation',now)).toBe(false);
  expect(validWeatherPowerMrmsFrame('EchoTop_18_00.50__20261230-115000','PrecipRate',now)).toBe(false);
  expect(validWeatherPowerMrmsFrame('EchoTop_18_00.50__20260230-115000','EchoTop_18',now)).toBe(false);
  expect(validWeatherPowerMrmsFrame('EchoTop_18_00.50__20261230-125000','EchoTop_18',now)).toBe(false);
  expect(validWeatherPowerMrmsFrame('EchoTop_18_00.50__20261228-115000','EchoTop_18',now)).toBe(false);
});

describe("WeatherPower MRMS service", () => {
  it.each(['01', '03', '06', '12', '24', '48', '72'])("requests explicit %s-hour accumulation without inventing radar cadence", async (window) => {
    const frames = ['00', '01'].map(hour => ({ key: `MultiSensor_QPE_${window}H_Pass2_00.00__20261230-${hour}0000`, valid: `2026-12-30T${hour}:00:00Z` }));
    const fetchSpy = vi.fn(async () => new Response(JSON.stringify({ frames })));
    const result = await fetchWeatherPowerMrmsHistory({ WEATHERPOWER_API_KEY: 'test-only' }, 'rain', fetchSpy as typeof fetch, 180, window);
    const url = new URL(String(fetchSpy.mock.calls[0][0]));
    expect(url.searchParams.get('window')).toBe(window);
    expect(url.searchParams.get('minutes')).toBe('180');
    expect(result).toMatchObject({ ok: true, frames: frames.map(frame => ({ key: frame.key, validTime: frame.valid.replace('Z', '.000Z') })) });
  });

  it('isolates concurrent accumulation windows and rejects mislabeled frames', async () => {
    const fetchSpy = vi.fn(async () => new Response(JSON.stringify({ frames: [{ key: 'MultiSensor_QPE_24H_Pass2_00.00__20261230-010000', valid: '2026-12-30T01:00:00Z' }] })));
    const env = { WEATHERPOWER_API_KEY: 'test-only' };
    const [day, hour] = await Promise.all([
      fetchWeatherPowerMrmsHistory(env, 'rain', fetchSpy as typeof fetch, 180, '24'),
      fetchWeatherPowerMrmsHistory(env, 'rain', fetchSpy as typeof fetch, 180, '01'),
    ]);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(day.ok).toBe(true);
    expect(hour).toMatchObject({ ok: false, error: 'invalid-response' });
    await expect(fetchWeatherPowerMrmsHistory(env, 'rain', fetchSpy as typeof fetch, 180, '05')).resolves.toMatchObject({ ok: false, status: 400 });
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it.each([60, 120, 180])("pins hail to a 30-minute maximum for %i-minute playback history", async (minutes) => {
    const fetchSpy = vi.fn(async () => new Response(JSON.stringify({ frames: [{ key: "MESH_Max_30min_00.50__20261230-021000", valid: "2026-12-30T02:10:00Z" }] })));
    const result = await fetchWeatherPowerMrmsHistory({ WEATHERPOWER_API_KEY: "test-only" }, "hail", fetchSpy as typeof fetch, minutes);
    const url = new URL(String(fetchSpy.mock.calls[0][0]));
    expect(url.searchParams.get("product")).toBe("hail");
    expect(url.searchParams.get("window")).toBe("30");
    expect(url.searchParams.get("minutes")).toBe(String(minutes));
    expect(result.ok).toBe(true);
  });

  it.each([
    ['rotation', 'RotationTrack30min_00.50__20261230-021000'],
    ['rotation_mid', 'RotationTrackML30min_00.50__20261230-021000'],
  ])('accepts corrected %s frame identities', async (product, frame) => {
    const fetchSpy = vi.fn(async () => new Response(JSON.stringify({ frames: [{ key: frame, valid: '2026-12-30T02:10:00Z' }] })));
    const result = await fetchWeatherPowerMrmsHistory({ WEATHERPOWER_API_KEY: 'test-only' }, product, fetchSpy as typeof fetch, 60);
    expect(new URL(String(fetchSpy.mock.calls[0][0])).searchParams.get('window')).toBe('30');
    expect(result).toMatchObject({ ok: true, frames: [{ key: frame }] });
  });

  it("rejects a default 24-hour hail frame rather than relabeling it", async () => {
    const fetchSpy = vi.fn(async () => new Response(JSON.stringify({ frames: [{ key: "MESH_Max_1440min_00.50__20261230-020000", valid: "2026-12-30T02:00:00Z" }] })));
    await expect(fetchWeatherPowerMrmsHistory({ WEATHERPOWER_API_KEY: "test-only" }, "hail", fetchSpy as typeof fetch)).resolves.toMatchObject({ ok: false, error: "invalid-response" });
  });

  it.each([60, 120, 180])("requests %i minutes and bounds chronological immutable frames", async (minutes) => {
    const newest = Date.parse("2026-12-29T12:00:00Z");
    const source = Array.from({ length: 100 }, (_, i) => ({ key: `frame-${i}`, validTime: new Date(newest - i * 4 * 60_000).toISOString() }));
    const fetchSpy = vi.fn(async () => new Response(JSON.stringify({ frames: [...source, source[0], { key: "bad/key", validTime: source[0].validTime }] })));
    const result = await fetchWeatherPowerMrmsHistory({ WEATHERPOWER_API_KEY: "test-only" }, "rainrate", fetchSpy as typeof fetch, minutes);
    expect(new URL(String(fetchSpy.mock.calls[0][0])).searchParams.get("minutes")).toBe(String(minutes));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.frames).toHaveLength(minutes / 4);
    expect(result.frames.at(-1)?.validTime).toBe(new Date(newest).toISOString());
    expect(result.frames.every((frame, i) => i === 0 || frame.validTime > result.frames[i - 1].validTime)).toBe(true);
  });

  it("coalesces concurrent history requests and releases failures for retry", async () => {
    let release!: () => void;
    const wait = new Promise<void>((resolve) => { release = resolve; });
    const fetchSpy = vi.fn(async () => { await wait; return new Response("", { status: 503 }); });
    const env = { WEATHERPOWER_API_KEY: "test-only" };
    const first = fetchWeatherPowerMrmsHistory(env, "echotop", fetchSpy as typeof fetch, 180);
    const second = fetchWeatherPowerMrmsHistory(env, "echotop", fetchSpy as typeof fetch, 180);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    release();
    expect(await first).toMatchObject({ ok: false, status: 503 });
    expect(await second).toMatchObject({ ok: false, status: 503 });
    await fetchWeatherPowerMrmsHistory(env, "echotop", fetchSpy as typeof fetch, 180);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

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
