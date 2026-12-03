import { statusMeta, type StatusKey } from "@time-manger/design-tokens";
import { render, screen } from "@testing-library/react";
import { StatusBadge } from "./status-badge";

const keys = Object.keys(statusMeta) as StatusKey[];

describe("StatusBadge", () => {
  it("covers all 6 status keys", () => {
    expect(keys).toHaveLength(6);
  });

  it.each(keys)("renders icon and text label for %s (never color alone)", (key) => {
    const { container } = render(<StatusBadge status={key} label={`Label ${key}`} />);
    expect(screen.getByText(`Label ${key}`)).toBeInTheDocument();
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg).toHaveAttribute("aria-hidden", "true");
    expect(container.firstElementChild).toHaveAttribute("data-status", key);
  });
});
