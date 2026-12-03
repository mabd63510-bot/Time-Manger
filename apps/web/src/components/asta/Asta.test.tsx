import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "../../i18n";
import { Asta } from "./Asta";

describe("ASTA panel", () => {
  it("opens, shows Not connected, closes with Escape and returns focus", async () => {
    const user = userEvent.setup();
    render(<Asta />);
    const button = screen.getByRole("button", { name: "Open ASTA assistant" });
    expect(screen.queryByRole("dialog")).toBeNull();

    await user.click(button);
    const dialog = screen.getByRole("dialog");
    expect(dialog).toBeInTheDocument();
    expect(dialog).toHaveTextContent("Not connected");
    expect(screen.getByText("Voice not available — not connected")).toBeInTheDocument();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(button).toHaveFocus();
  });

  it("answers a user message with a labeled system notice, never a fake AI reply", async () => {
    const user = userEvent.setup();
    render(<Asta />);
    await user.click(screen.getByRole("button", { name: "Open ASTA assistant" }));
    await user.type(screen.getByLabelText("Message ASTA"), "What is due tomorrow?");
    await user.click(screen.getByRole("button", { name: "Send" }));

    const log = screen.getByRole("log");
    expect(log).toHaveTextContent("What is due tomorrow?");
    expect(log).toHaveTextContent("ASTA is not connected to a local AI model yet");
    expect(log).toHaveTextContent("System notice");
    // intro + user message + notice only
    expect(log.children).toHaveLength(3);
  });
});
