// Builds the backend sidecar (PyInstaller one-dir) into apps/desktop/sidecar/dist/time-manger-api.
// PyInstaller is NOT a project dependency: it is injected for this one run with `uv run --with`
// (build-time only, license review in docs/DEPENDENCIES.md section 4d). backend/ is not modified.
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PYINSTALLER = "6.22.3";
const here = path.dirname(fileURLToPath(import.meta.url));
const desktop = path.resolve(here, "..");
const backend = path.resolve(desktop, "..", "..", "backend");

const args = [
  "run", "--directory", backend, "--with", `pyinstaller==${PYINSTALLER}`,
  "pyinstaller", "--noconfirm", "--clean",
  "--distpath", path.join(desktop, "sidecar", "dist"),
  "--workpath", path.join(desktop, "sidecar", "build"),
  path.join(desktop, "sidecar", "time-manger-api.spec"),
];
const r = spawnSync("uv", args, { stdio: "inherit" });
process.exit(r.status ?? 1);
