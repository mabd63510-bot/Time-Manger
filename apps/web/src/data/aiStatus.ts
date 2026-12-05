import { api, type AiStatus } from "@time-manger/contracts";
import { useEffect, useState } from "react";
import { availabilityOf, type AiAvailability } from "../lib/astaChat";

/** AI availability from the authenticated /ai/status (never guessed from /health). */
export function useAiAvailability(): { availability: AiAvailability; status: AiStatus | null; reload: () => void } {
  const [status, setStatus] = useState<AiStatus | null>(null);
  const [failed, setFailed] = useState(false);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    api.ai
      .status()
      .then((s) => {
        if (live) {
          setStatus(s);
          setFailed(false);
        }
      })
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [tick]);
  return { availability: availabilityOf(status, failed), status, reload: () => setTick((n) => n + 1) };
}
