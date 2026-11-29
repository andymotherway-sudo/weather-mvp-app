import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const target = String(process.argv[2] || 'production').trim().toLowerCase();

const targetConfig = {
  development: {
    apiEnvironment: 'development',
    apiBase: 'https://omniwx-api.omniwx.workers.dev',
    mrmsRadarPreview: '1',
  },
  production: {
    apiEnvironment: 'production',
    apiBase: 'https://omniwx-api-production.omniwx.workers.dev',
    mrmsRadarPreview: '1',
  },
};

if (!(target in targetConfig)) {
  console.error(`Unsupported build target "${target}". Use "development" or "production".`);
  process.exit(1);
}

const selected = targetConfig[target];
const androidDir = path.join(process.cwd(), 'android');
const bundlePath = path.join(androidDir, 'app', 'build', 'outputs', 'bundle', 'release', 'app-release.aab');
const gradleCmd = process.platform === 'win32' ? 'gradlew.bat' : './gradlew';
const gradleInvocation = process.platform === 'win32'
  // `cmd /c` does not wait for a batch file unless it is invoked via `call`.
  // Without this, Node can exit while Gradle is still packaging the AAB.
  ? { command: 'cmd.exe', args: ['/d', '/s', '/c', `call ${gradleCmd} bundleRelease --console=plain`] }
  : { command: gradleCmd, args: ['bundleRelease', '--console=plain'] };
const javaToolOptions = process.env.JAVA_TOOL_OPTIONS || '';
// Windows desktop app hosts can break Java's Unix-domain selector pipe.
// NUL cannot hold socket files, so Java falls back to local TCP for this build.
const windowsJavaEnv = process.platform === 'win32'
  && !javaToolOptions.includes('-Djdk.net.unixdomain.tmpdir=')
  ? { JAVA_TOOL_OPTIONS: `${javaToolOptions} -Djdk.net.unixdomain.tmpdir=NUL`.trim() }
  : {};

const buildStartedAt = Date.now();
const result = spawnSync(gradleInvocation.command, gradleInvocation.args, {
  cwd: androidDir,
  stdio: 'inherit',
  env: {
    ...process.env,
    ...windowsJavaEnv,
    NODE_ENV: process.env.NODE_ENV || 'production',
    OMNIWX_API_ENV: selected.apiEnvironment,
    EXPO_PUBLIC_API_BASE: selected.apiBase,
    EXPO_PUBLIC_OMNIWX_API_BASE: selected.apiBase,
    EXPO_PUBLIC_MRMS_RADAR_PREVIEW: selected.mrmsRadarPreview,
  },
});

if (result.error) {
  console.error(result.error);
  process.exit(1);
}

if (result.status !== 0) process.exit(result.status ?? 1);

// A failed or up-to-date Gradle invocation can leave an older AAB at the
// standard path. Refuse to present that stale artifact as this release.
if (!fs.existsSync(bundlePath) || fs.statSync(bundlePath).mtimeMs < buildStartedAt) {
  console.error(`Release AAB was not freshly written: ${bundlePath}`);
  process.exit(1);
}

console.log(`Fresh release AAB: ${bundlePath}`);
