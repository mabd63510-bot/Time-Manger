import { Button } from "@time-manger/ui";
import { type FormEvent, type ReactNode, type Ref } from "react";
import { useTranslation } from "react-i18next";
import { InlineError } from "../../components/common";

/** One wizard step: focusable h1, optional form body, Back/Continue buttons. */
export function StepFrame({
  title,
  lead,
  headingRef,
  children,
  onBack,
  onNext,
  nextLabel,
  busy = false,
  error,
}: {
  title: string;
  lead?: string;
  headingRef: Ref<HTMLHeadingElement>;
  children?: ReactNode;
  onBack?: (() => void) | undefined;
  onNext: () => void | Promise<void>;
  nextLabel?: string;
  busy?: boolean;
  error?: string | null;
}) {
  const { t } = useTranslation();
  function submit(e: FormEvent) {
    e.preventDefault();
    void onNext();
  }
  return (
    <form noValidate onSubmit={submit} className="space-y-5">
      <div className="space-y-1">
        <h1 ref={headingRef} tabIndex={-1} className="text-2xl font-semibold text-ink outline-none">
          {title}
        </h1>
        {lead ? <p className="text-sm">{lead}</p> : null}
      </div>
      {children}
      {error ? <InlineError>{error}</InlineError> : null}
      <div className="flex flex-wrap items-center gap-3">
        {onBack ? (
          <Button type="button" variant="secondary" onClick={onBack} disabled={busy}>
            {t("onboarding.back")}
          </Button>
        ) : null}
        <Button type="submit" disabled={busy}>
          {busy ? t("onboarding.saving") : (nextLabel ?? t("onboarding.next"))}
        </Button>
      </div>
    </form>
  );
}
