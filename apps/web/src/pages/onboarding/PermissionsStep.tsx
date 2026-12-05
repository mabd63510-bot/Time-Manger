import { Button, Card, CardTitle } from "@time-manger/ui";
import { Bell, CircleCheck, CircleHelp, CircleX, Mic, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { StepFrame } from "./StepFrame";
import {
  readMicrophoneState,
  readNotificationState,
  requestMicrophone,
  requestNotifications,
  type PermState,
} from "./permissions";
import type { StepProps } from "./types";

export function PermissionsStep({ headingRef, onBack, onNext }: StepProps) {
  const { t } = useTranslation();
  const [notif, setNotif] = useState<PermState>(() => readNotificationState());
  const [mic, setMic] = useState<PermState>("unknown");
  useEffect(() => {
    let live = true;
    void readMicrophoneState().then((s) => live && setMic(s));
    return () => {
      live = false;
    };
  }, []);
  return (
    <StepFrame title={t("onboarding.permissions.title")} lead={t("onboarding.permissions.lead")} headingRef={headingRef} onBack={onBack} onNext={onNext}>
      <div className="grid gap-3 md:grid-cols-2">
        <PermissionCard id="notifications" icon={Bell} state={notif} onAsk={() => void requestNotifications().then(setNotif)} />
        <PermissionCard id="microphone" icon={Mic} state={mic} onAsk={() => void requestMicrophone().then(setMic)} />
      </div>
    </StepFrame>
  );
}

function PermissionCard({ id, icon: Icon, state, onAsk }: { id: "notifications" | "microphone"; icon: LucideIcon; state: PermState; onAsk: () => void }) {
  const { t } = useTranslation();
  const StateIcon = state === "granted" ? CircleCheck : state === "unknown" ? CircleHelp : CircleX;
  const tone = state === "granted" ? "text-status-completed" : state === "unknown" ? "text-ink" : "text-status-missed";
  const name = t(`onboarding.permissions.${id}`);
  const canAsk = state === "unknown" || state === "error";
  return (
    <Card className="space-y-2" data-testid={`ob-perm-${id}`}>
      <CardTitle className="flex items-center gap-2">
        <Icon aria-hidden="true" className="size-5" />
        {name}
      </CardTitle>
      <p className="text-sm">{t(`onboarding.permissions.${id}Text`)}</p>
      <p role="status" className={`flex items-center gap-2 text-sm font-medium ${tone}`}>
        <StateIcon aria-hidden="true" className="size-4 shrink-0" />
        {t(`onboarding.permissions.state.${state}`)}
      </p>
      {canAsk ? (
        <Button type="button" variant="secondary" onClick={onAsk}>
          {t("onboarding.permissions.allow", { what: name })}
        </Button>
      ) : null}
    </Card>
  );
}
