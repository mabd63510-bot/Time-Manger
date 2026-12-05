import type { Ref } from "react";
import type { AiChoice } from "../../lib/onboarding";

export interface StepProps {
  headingRef: Ref<HTMLHeadingElement>;
  onBack?: (() => void) | undefined;
  onNext: () => void;
}

export interface AiStepProps extends StepProps {
  choice: AiChoice;
  onChoice: (c: AiChoice) => void;
}
