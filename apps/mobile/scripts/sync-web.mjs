// Verifies that apps/web/dist exists (run `pnpm build:web` first) before `cap sync android`.
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const index = fileURLToPath(new URL("../../web/dist/index.html", import.meta.url));
if (!existsSync(index)) {
  console.error("apps/web/dist is missing. Run: pnpm --filter @time-manger/mobile build:web");
  process.exit(1);
}
console.log("web dist found:", index);
