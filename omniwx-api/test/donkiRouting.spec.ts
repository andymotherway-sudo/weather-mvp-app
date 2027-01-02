import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { describe, expect, it, vi } from "vitest";

import worker from "../src/index";

describe("DONKI provider routing", () => {
  it("uses the CCMC public API without forwarding NASA_API_KEY", async () => {
    const upstream = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify([{ activityID: "CME_TEST", startTime: "2026-12-31T00:00:00Z" }]), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    try {
      const ctx = createExecutionContext();
      const response = await worker.fetch(
        new Request("https://example.test/api/nasa/donki/CME?startDate=2026-12-31&endDate=2026-12-31&probe=ccmc-routing-test"),
        { NASA_API_KEY: "must-not-be-forwarded" } as any,
        ctx,
      );
      await waitOnExecutionContext(ctx);

      expect(response.status).toBe(200);
      const call = upstream.mock.calls.find(([request]) => String(request instanceof Request ? request.url : request).includes("DONKI-API/get/CME"));
      expect(call).toBeDefined();
      const requestUrl = new URL(String(call?.[0] instanceof Request ? (call?.[0] as Request).url : call?.[0]));
      expect(requestUrl.searchParams.has("api_key")).toBe(false);
      await expect(response.json()).resolves.toMatchObject([{ activityID: "CME_TEST" }]);
    } finally {
      upstream.mockRestore();
    }
  });
});
