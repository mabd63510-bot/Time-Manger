import { ApiError, api, type ConnectorOut, type FeedOut } from "@time-manger/contracts";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "../i18n";
import { setLocale } from "../i18n";
import { IntegrationsPage } from "./IntegrationsPage";

const connector = (o: Partial<ConnectorOut> & { id: string }): ConnectorOut => ({
  adapter: null, auth_type: "none", capabilities: [], detail: "", display_name: o.id, fallback: "", implemented: true,
  kind: "file", required_permissions: ["Read the file you choose"], scopes: [], status: "ready", ...o,
});

const connectors: ConnectorOut[] = [
  connector({ id: "ics_feed", display_name: "Calendar feed" }),
  connector({ id: "audio_wav", status: "not_available" }),
  connector({ id: "ocr", status: "not_available", implemented: false }),
  connector({ id: "google_calendar", auth_type: "oauth2_pkce", status: "needs_credentials", implemented: false, scopes: ["https://www.googleapis.com/auth/calendar.readonly"] }),
];

const feed = (o: Partial<FeedOut> = {}): FeedOut => ({
  id: "f1", label: "Course calendar", host: "cal.example.org", status: "active", interval_minutes: 360, last_fetched_at: "2026-03-01T10:00:00Z",
  last_success_at: "2026-03-01T10:00:00Z", next_fetch_at: "2026-03-01T16:00:00Z", consecutive_failures: 0, error_code: null,
  items_imported: 4, created_at: "2026-02-01T10:00:00Z", ...o,
});

function mount() {
  return render(
    <MemoryRouter>
      <IntegrationsPage />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  setLocale("en", false);
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) { this.removeAttribute("open"); };
  vi.spyOn(api.integrations, "list").mockResolvedValue({ items: connectors, secret_store: "os_keychain" });
  vi.spyOn(api.integrations.feeds, "list").mockResolvedValue({ items: [feed()] });
});
afterEach(() => vi.restoreAllMocks());

describe("integrations page", () => {
  it("shows status as text, disables connect for login sources and lists permissions", async () => {
    mount();
    const cards = await screen.findAllByTestId("source-card");
    expect(cards).toHaveLength(4);
    const google = cards.find((c) => c.dataset.id === "google_calendar")!;
    expect(within(google).getByText("Requires your login")).toBeInTheDocument();
    expect(within(google).getByText(/Requires your login — not connected yet/)).toBeInTheDocument();
    expect(within(google).getByRole("button", { name: "Connect" })).toBeDisabled();
    expect(within(google).getByText("https://www.googleapis.com/auth/calendar.readonly")).toBeInTheDocument();
    const ocr = cards.find((c) => c.dataset.id === "ocr")!;
    expect(within(ocr).getByText("Not available")).toBeInTheDocument();
    const ics = cards.find((c) => c.dataset.id === "ics_feed")!;
    expect(within(ics).getByText("Ready")).toBeInTheDocument();
    expect(within(ics).queryByRole("button", { name: "Connect" })).toBeNull();
  });

  it("lists feeds by host and label only, with the AI Inbox note", async () => {
    mount();
    const card = await screen.findByTestId("feed-card");
    expect(within(card).getByText("Course calendar")).toBeInTheDocument();
    expect(within(card).getByText("cal.example.org")).toBeInTheDocument();
    expect(within(card).getByText(/New events wait in the AI Inbox/)).toBeInTheDocument();
  });

  it("validates the subscribe form locally and maps a refused address to friendly text", async () => {
    const add = vi.spyOn(api.integrations.feeds, "add").mockRejectedValue(new ApiError(422, "url_blocked", "blocked"));
    const user = userEvent.setup();
    mount();
    await screen.findByTestId("feed-card");
    await user.click(screen.getByRole("button", { name: "Subscribe" }));
    expect(await screen.findByText("Enter an address that starts with https:// or webcal://.")).toBeInTheDocument();
    expect(add).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText("Feed address"), "https://10.0.0.1/cal.ics");
    await user.click(screen.getByRole("button", { name: "Subscribe" }));
    expect(await screen.findByText(/Only public https:\/\/ addresses can be fetched/)).toBeInTheDocument();
    expect(add).toHaveBeenCalledWith({ url: "https://10.0.0.1/cal.ics", label: null, interval_minutes: 360 });
  });

  it("refresh shows the result; failed feeds show a mapped error", async () => {
    vi.spyOn(api.integrations.feeds, "list").mockResolvedValue({ items: [feed({ status: "error", error_code: "fetch_timeout", consecutive_failures: 2 })] });
    vi.spyOn(api.integrations.feeds, "refresh").mockResolvedValue({ feed_id: "f1", job_id: "j", not_modified: false, unchanged: false, items_created: 3, items_duplicate: 1, items_failed: 0, error_code: null });
    const user = userEvent.setup();
    mount();
    const card = await screen.findByTestId("feed-card");
    expect(within(card).getByTestId("feed-error")).toHaveTextContent("The address took too long to answer.");
    await user.click(within(card).getByRole("button", { name: "Refresh now" }));
    expect(await within(card).findByTestId("feed-result")).toHaveTextContent("3 new proposals sent to the AI Inbox, 1 already known");
  });

  it("unsubscribe asks explicitly: keep by default, delete only after choosing it", async () => {
    const remove = vi.spyOn(api.integrations.feeds, "remove").mockResolvedValue({ source_items: 2, inbox_items: 5, kept_referenced: 1, secret_removed: true });
    const user = userEvent.setup();
    mount();
    await user.click(await screen.findByRole("button", { name: "Unsubscribe" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("radio", { name: /Keep imported items/ })).toBeChecked();
    await user.click(within(dialog).getByRole("radio", { name: /Delete everything imported/ }));
    await user.click(within(dialog).getByRole("button", { name: "Unsubscribe and delete imported items" }));
    await waitFor(() => expect(remove).toHaveBeenCalledWith("f1", true));
    expect(await screen.findByTestId("feed-notice")).toHaveTextContent("Removed 2 imported documents and 5 proposals; kept 1");
  });

  it("imports a web page and links to the AI Inbox; a refused address shows friendly text", async () => {
    const importUrl = vi.spyOn(api.imports, "url");
    importUrl.mockRejectedValueOnce(new ApiError(422, "url_blocked", "blocked"));
    importUrl.mockResolvedValueOnce({ id: "j", label: "Example page", items_created: 1, items_duplicate: 0, items_failed: 0 } as never);
    const user = userEvent.setup();
    mount();
    await screen.findByTestId("feed-card");
    const input = screen.getByLabelText("Page address");
    await user.type(input, "http://example.com");
    await user.click(screen.getByRole("button", { name: "Import page" }));
    expect(await screen.findByText("Enter an address that starts with https://.")).toBeInTheDocument();
    await user.clear(input);
    await user.type(input, "https://localhost/x");
    await user.click(screen.getByRole("button", { name: "Import page" }));
    expect(await screen.findByText(/Only public https:\/\/ addresses/)).toBeInTheDocument();
    await user.clear(input);
    await user.type(input, "https://example.com/page");
    await user.click(screen.getByRole("button", { name: "Import page" }));
    const done = await screen.findByTestId("web-import-result");
    expect(done).toHaveTextContent("Imported “Example page”: 1 items created");
    expect(within(done).getByRole("link", { name: "Review proposals in the AI Inbox" })).toHaveAttribute("href", "/inbox");
  });

  it("explains chat exports and audio, and says voice input is needed when it is off", async () => {
    mount();
    await screen.findAllByTestId("source-card");
    expect(screen.getAllByText(/WhatsApp chat export \(\.txt\)/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Telegram export \(\.json\)/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Needs voice input enabled/).length).toBeGreaterThan(0);
  });
});
