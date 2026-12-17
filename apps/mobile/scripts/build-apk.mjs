// Builds the debug APK. Usage: node scripts/build-apk.mjs [--abis x86_64] [--core probe|full] [--variant debug|qa] [gradle args...]
// Needs JAVA_HOME (Temurin 21), the Android SDK (ANDROID_HOME or %LOCALAPPDATA%\Android\Sdk) and a
// Python 3.13 for Chaquopy's build-time pip (TM_BUILD_PYTHON, default: `uv python find 3.13`).
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const args = process.argv.slice(2);
const take = (flag, dflt) => {
  const i = args.indexOf(flag);
  if (i < 0) return dflt;
  return args.splice(i, 2)[1];
};
const abis = take("--abis", "arm64-v8a,x86_64");
const core = take("--core", "probe");
// --variant qa builds the release-like test APK (assembleQa); default debug.
const variant = take("--variant", "debug");
const sdk = process.env.ANDROID_HOME ?? path.join(process.env.LOCALAPPDATA ?? "", "Android", "Sdk");
if (!existsSync(sdk)) throw new Error(`Android SDK not found at ${sdk}; set ANDROID_HOME`);
let py = process.env.TM_BUILD_PYTHON;
if (!py) {
  const r = spawnSync("uv", ["python", "find", "3.13"], { encoding: "utf8", shell: true });
  py = r.stdout.trim();
}
if (!py) throw new Error("No Python 3.13 found; set TM_BUILD_PYTHON");
const androidDir = fileURLToPath(new URL("../android", import.meta.url));
const gradlew = path.join(androidDir, process.platform === "win32" ? "gradlew.bat" : "gradlew");
const gradleArgs = [variant === "qa" ? "assembleQa" : "assembleDebug", `-PtmAbis=${abis}`, `-PtmCore=${core}`, `-PtmBuildPython=${py}`, ...args];
const r = spawnSync(`"${gradlew}"`, gradleArgs.map((a) => (a.includes(" ") ? `"${a}"` : a)), {
  cwd: androidDir,
  stdio: "inherit",
  shell: true,
  env: { ...process.env, ANDROID_HOME: sdk },
});
process.exit(r.status ?? 1);
