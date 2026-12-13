import { Button, Dialog } from "@time-manger/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";

export type LinkedPromptMode = "move" | "cancel" | "delete";
export type LinkedChoice = "move" | "keep" | "unlink" | "cancel";

const CHOICES: Record<LinkedPromptMode, { choice: LinkedChoice; label: string }[]> = {
  move: [
    { choice: "move", label: "link.moveDeadlines" },
    { choice: "keep", label: "link.keepDeadlines" },
    { choice: "unlink", label: "link.unlinkAll" },
  ],
  cancel: [
    { choice: "keep", label: "link.keepTasks" },
    { choice: "cancel", label: "link.cancelTasks" },
  ],
  delete: [
    { choice: "keep", label: "link.deleteKeep" },
    { choice: "cancel", label: "link.deleteCancel" },
  ],
};

const TEXT: Record<LinkedPromptMode, { title: string; text: string }> = {
  move: { title: "link.movedTitle", text: "link.movedText" },
  cancel: { title: "link.cancelTitle", text: "link.cancelText" },
  delete: { title: "link.deleteTitle", text: "link.deleteText" },
};

export interface LinkedTasksPromptProps {
  /** Null = closed. */
  prompt: { mode: LinkedPromptMode; title: string; count: number } | null;
  onChoose: (choice: LinkedChoice) => Promise<void> | void;
  onCancel: () => void;
}

/** Asks what happens to an event's linked tasks when it moves, is canceled or is deleted. */
export function LinkedTasksPrompt({ prompt, onChoose, onCancel }: LinkedTasksPromptProps) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const mode = prompt?.mode ?? "move";
  async function choose(c: LinkedChoice) {
    setBusy(true);
    try {
      await onChoose(c);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      open={prompt !== null}
      onClose={onCancel}
      title={t(TEXT[mode].title)}
      description={prompt ? t(TEXT[mode].text, { title: prompt.title, count: prompt.count }) : undefined}
    >
      {prompt ? (
        <div className="space-y-2" data-testid="linked-prompt">
          {CHOICES[mode].map((c, i) => (
            <Button
              key={c.choice}
              className="w-full justify-start"
              variant={i === 0 ? "primary" : "secondary"}
              disabled={busy}
              onClick={() => void choose(c.choice)}
            >
              {t(c.label)}
            </Button>
          ))}
          <div className="flex justify-end border-t border-subtle pt-3">
            <Button variant="ghost" disabled={busy} onClick={onCancel}>
              {t("link.back")}
            </Button>
          </div>
        </div>
      ) : null}
    </Dialog>
  );
}
