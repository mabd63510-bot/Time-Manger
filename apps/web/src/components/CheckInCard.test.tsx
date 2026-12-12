import { api, type CheckInItem } from "@time-manger/contracts";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "../i18n";
import { setLocale } from "../i18n";
import { CheckInCard } from "./CheckInCard";

const hourAgo = (h: number) => new Date(Date.now() - h * 3600_000).toISOString();

const items: CheckInItem[] = [
  { kind: "event", id: "e1", title: "Dentist", start_at: hourAgo(30), end_at: hourAgo(29), all_day: false, repeats: false, occurrence_start: hourAgo(30) },
  { kind: "event", id: "e2", title: "Physics lecture", start_at: hourAgo(26), end_at: hourAgo(24), all_day: false, repeats: true, occurrence_start: hourAgo(26) },
  { kind: "task", id: "t1", title: "Send report", start_at: hourAgo(20), end_at: null, all_day: false, repeats: false, occurrence_start: null },
];

let answer: ReturnType<typeof vi.fn<(b: unknown) => Promise<{ answered: number }>>>;

beforeEach(() => {
  setLocale("en", false);
  localStorage.clear();
  vi.spyOn(api.checkIn, "list").mockResolvedValue({ items });
  answer = vi.fn<(b: unknown) => Promise<{ answered: number }>>().mockResolvedValue({ answered: 1 });
  vi.spyOn(api.checkIn, "answer").mockImplementation((b) => answer(b));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function row(title: string) {
  return screen.getByText(title).closest("li") as HTMLElement;
}

describe("check-in card", () => {
  it("asks about each past event and task with the right buttons", async () => {
    render(<CheckInCard />);
    expect(await screen.findByText("Since your last visit")).toBeInTheDocument();
    expect(screen.getByText("Did these happen? 3 to answer.")).toBeInTheDocument();
    expect(within(row("Dentist")).getByRole("button", { name: /Attended/ })).toBeInTheDocument();
    expect(within(row("Dentist")).queryByRole("button", { name: /Move to today/ })).toBeNull();
    expect(within(row("Physics lecture")).getByText(/only this date/)).toBeInTheDocument();
    expect(within(row("Send report")).getByRole("button", { name: /Move to today/ })).toBeInTheDocument();
    expect(within(row("Send report")).getByText(/Task · was due/)).toBeInTheDocument();
  });

  it("sends answers after a short wait, and Undo takes one back", async () => {
    const user = userEvent.setup();
    const changed = vi.fn();
    render(<CheckInCard onChanged={changed} />);
    await screen.findByText("Dentist");
    await user.click(within(row("Dentist")).getByRole("button", { name: /Attended/ }));
    await user.click(within(row("Send report")).getByRole("button", { name: /Move to today/ }));
    expect(screen.getByText(/Answered: attended/)).toBeInTheDocument();
    await user.click(within(row("Dentist")).getByRole("button", { name: "Undo" }));
    expect(answer).not.toHaveBeenCalled();
    await waitFor(() => expect(answer).toHaveBeenCalledTimes(1), { timeout: 6000 });
    expect(answer).toHaveBeenCalledWith({ answers: [{ kind: "task", id: "t1", answer: "today" }] });
    await waitFor(() => expect(changed).toHaveBeenCalled());
  }, 10_000);

  it("'Mark all as done' answers everything; events send their date", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<CheckInCard />);
    await screen.findByText("Dentist");
    await user.click(screen.getByTestId("checkin-all"));
    expect(screen.getByText("All answered. Thank you!")).toBeInTheDocument();
    await act(async () => unmount()); // leaving Home sends what is waiting
    expect(answer).toHaveBeenCalledWith({
      answers: [
        { kind: "event", id: "e1", answer: "done", occurrence_start: items[0]!.occurrence_start },
        { kind: "event", id: "e2", answer: "done", occurrence_start: items[1]!.occurrence_start },
        { kind: "task", id: "t1", answer: "done" },
      ],
    });
  });

  it("'Later' hides the card for today, and an empty list shows nothing", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<CheckInCard />);
    await user.click(await screen.findByRole("button", { name: "Later" }));
    expect(screen.queryByTestId("checkin-card")).toBeNull();
    unmount();
    render(<CheckInCard />);
    await waitFor(() => expect(api.checkIn.list).toHaveBeenCalledTimes(2));
    expect(screen.queryByTestId("checkin-card")).toBeNull();
    localStorage.clear();
    vi.mocked(api.checkIn.list).mockResolvedValue({ items: [] });
    render(<CheckInCard />);
    await waitFor(() => expect(api.checkIn.list).toHaveBeenCalledTimes(3));
    expect(screen.queryByTestId("checkin-card")).toBeNull();
  });
});
