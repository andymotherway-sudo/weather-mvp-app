import { cloudflareTest } from '@cloudflare/vitest-pool-workers';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	test: {
		// Bound workerd/SQLite runtime creation on ARM64 WSL and CI. Every file
		// still runs, with normal isolation, assertions and timeout reporting.
		maxWorkers: 1,
		fileParallelism: false,
	},
	resolve: {
		alias: {
			'./bortleLookup': fileURLToPath(new URL('./test/fixtures/bortleLookup.stub.ts', import.meta.url)),
		},
	},
	plugins: [
		cloudflareTest({
			wrangler: { configPath: './wrangler.jsonc' },
			miniflare: { bindings: { OPEN_METEO_MODE: 'commercial', OPEN_METEO_API_KEY: 'fixture-test-only', OPEN_METEO_PLAN: 'professional', OPEN_METEO_CACHE_NAMESPACE: 'phase2d2-dev', MARINE_FORECAST_PROVIDER: '' } },
		}),
	],
});
