import { api, type AddIn, type FinderOut } from "@time-manger/contracts";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "../i18n";
import { setLocale } from "../i18n";
import { EventFinderDialog } from "./EventFinderDialog";

const found: FinderOut = {
  ai: "not_needed",
  source_item_id: "doc-1",
  events: [
    { id: 1, title: "Calculus", repeat: "weekly", weekday: "SU", date: null, start: "08:00", end: "10:00", evidence: "08:00-09:00 | Calculus", source: "table", count: 2, exists: false },
    { id: 2, title: "Final exam", repeat: "once", weekday: null, date: "2027-01-12", start: "09:00", end: "11:00", evidence: "Exam 12/01/2027 09:00-11:00", source: "text", count: 1, exists: false },
    { id: 3, title: "Statistics", repeat: "weekly", weekday: "WE", date: null, start: "12:00", end: "13:00", evidence: "12:00 | Statistics", source: "table", count: 1, exists: true },
  ],
};

let add: ReturnType<typeof vi.fn<(b: AddIn) => Promise<{ created: number; ids: string[] }>>>;
beforeEach(() => {
  setLocale("en", false);
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) { this.removeAttribute("open"); };
  add = vi.fn<(b: AddIn) => Promise<{ created: number; ids: string[] }>>().mockResolvedValue({ created: 2, ids: ["a", "b"] });
  vi.spyOn(api.eventFinder, "add").mockImplementation((b) => add(b));
});
afterEach(() => vi.restoreAllMocks());

const row = (title: string) => screen.getByText(title).closest("li") as HTMLElement;

describe("event finder review screen", () => {
  it("lists the suggestions; ones already in the calendar start unticked", () => {
    render(<EventFinderDialog found={found} source="timetable.xlsx" onClose={() => {}} onAdded={() => {}} />);
    expect(screen.getByText("Events found in timetable.xlsx")).toBeInTheDocument();
    expect(screen.getAllByTestId("finder-row")).toHaveLength(3);
    expect(within(row("Statistics")).getByText("Already in your calendar")).toBeInTheDocument();
    expect(within(row("Statistics")).getByRole("checkbox")).not.toBeChecked();
    expect(within(row("Calculus")).getByText(/Sunday · 08:00 – 10:00/)).toBeInTheDocument();
    expect(screen.getByTestId("finder-count")).toHaveTextContent("2 of 3 selected");
    expect(screen.getByTestId("finder-add")).toHaveTextContent("Add 2 events");
  });

  it("adds only the ticked ones, with the user's changes", async () => {
    const user = userEvent.setup();
    const onAdded = vi.fn();
    render(<EventFinderDialog found={found} source="timetable.xlsx" onClose={() => {}} onAdded={onAdded} />);
    await user.click(within(row("Calculus")).getByRole("button", { name: /Change Calculus/ }));
    const title = screen.getByLabelText("Title");
    await user.clear(title);
    await user.type(title, "Calculus 1");
    await user.selectOptions(screen.getByLabelText("Day"), "MO");
    await user.click(screen.getByTestId("finder-add"));
    expect(add).toHaveBeenCalledTimes(1);
    const body = add.mock.calls[0]![0];
    expect(body.items).toEqual([
      { title: "Calculus 1", repeat: "weekly", weekday: "MO", start: "08:00", end: "10:00" },
      { title: "Final exam", repeat: "once", date: "2027-01-12", start: "09:00", end: "11:00" },
    ]);
    expect(body.source_item_id).toBe("doc-1");
    expect(String(body.until) > String(body.starts_on)).toBe(true);
    expect(onAdded).toHaveBeenCalledWith(2);
  });

  it("stops a bad time before sending", async () => {
    const user = userEvent.setup();
    render(<EventFinderDialog found={found} source="x" onClose={() => {}} onAdded={() => {}} />);
    await user.click(within(row("Final exam")).getByRole("button", { name: /Change Final exam/ }));
    const end = screen.getByLabelText("Ends");
    await user.clear(end);
    await user.type(end, "08:00");
    await user.click(screen.getByTestId("finder-add"));
    expect(add).not.toHaveBeenCalled();
    expect(screen.getByText(/Check the times of/)).toBeInTheDocument();
  });

  it("says so when nothing was found", () => {
    render(<EventFinderDialog found={{ ai: "off", source_item_id: null, events: [] }} source="notes" onClose={() => {}} onAdded={() => {}} />);
    expect(screen.getByTestId("finder-none")).toHaveTextContent("Turn on ASTA");
    expect(screen.getByTestId("finder-add")).toBeDisabled();
  });
});
