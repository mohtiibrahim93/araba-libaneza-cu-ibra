import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import ContactMessagesAdmin, {
  type ContactMessage,
} from "@/components/admin/ContactMessagesAdmin";

const api = vi.hoisted(() => ({ invoke: vi.fn(), toast: vi.fn() }));
vi.mock("@/lib/adminAuth", () => ({ invokeAdmin: api.invoke }));
vi.mock("@/hooks/use-toast", () => ({ toast: api.toast }));

const message = (id: string, handled_at: string | null): ContactMessage => ({
  id,
  name: id,
  email: `${id}@example.test`,
  phone: null,
  message: `Body ${id}`,
  created_at: "2026-12-03T06:00:00Z",
  language: "ro",
  handled_at,
  notify_status: "failed",
  notify_error: null,
  confirm_status: "sent",
  confirm_error: null,
});

function resolveFirstMessage() {
  const button = screen.getAllByRole("button", { name: /^Rezolvat$/ })[0];
  if (!button) throw new Error("Expected an unresolved message action");
  fireEvent.click(button);
}

describe("contact message resolution filters", () => {
  let rows: ContactMessage[];
  beforeEach(() => {
    vi.clearAllMocks();
    rows = [
      message("newest", null),
      message("older", null),
      message("resolved", "2026-12-02T06:00:00Z"),
    ];
    api.invoke.mockImplementation(async ({ action, id, handled }) => {
      if (action === "set_contact_handled") {
        rows = rows.map((row) =>
          row.id === id
            ? { ...row, handled_at: handled ? "2026-12-03T06:03:00Z" : null }
            : row,
        );
        return { data: { success: true }, error: null };
      }
      return {
        data: {
          data: rows,
          unhandled: rows.filter((row) => !row.handled_at).length,
        },
        error: null,
      };
    });
  });
  afterEach(cleanup);

  it("defaults to unresolved messages and keeps the badge count independent of the selected filter", async () => {
    const badge = vi.fn();
    render(<ContactMessagesAdmin onUnhandledChange={badge} />);
    await screen.findByText("Body newest");
    expect(screen.queryByText("Body resolved")).not.toBeInTheDocument();
    expect(badge).toHaveBeenLastCalledWith(2);
    fireEvent.click(screen.getByRole("button", { name: "Rezolvate (1)" }));
    expect(screen.getByText("Body resolved")).toBeInTheDocument();
    expect(screen.queryByText("Body newest")).not.toBeInTheDocument();
    expect(badge).toHaveBeenLastCalledWith(2);
    fireEvent.click(screen.getByRole("button", { name: "Toate (3)" }));
    expect(
      screen.getAllByText(/^Body /).map((node) => node.textContent),
    ).toEqual(["Body newest", "Body older", "Body resolved"]);
    expect(badge).toHaveBeenLastCalledWith(2);
  });

  it("removes a successfully resolved message immediately even while refresh is pending, without deleting it", async () => {
    const badge = vi.fn();
    render(<ContactMessagesAdmin onUnhandledChange={badge} />);
    await screen.findByText("Body newest");
    api.invoke.mockImplementation(async ({ action }) =>
      action === "set_contact_handled"
        ? { data: { success: true }, error: null }
        : new Promise(() => {}),
    );
    resolveFirstMessage();
    await waitFor(() =>
      expect(screen.queryByText("Body newest")).not.toBeInTheDocument(),
    );
    expect(badge).toHaveBeenLastCalledWith(1);
    fireEvent.click(screen.getByRole("button", { name: "Rezolvate (2)" }));
    expect(screen.getByText("Body newest")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Toate (3)" }));
    expect(screen.getAllByText(/^Body /)).toHaveLength(3);
    expect(api.invoke.mock.calls.map(([args]) => args.action)).toEqual([
      "list_contact_messages",
      "set_contact_handled",
      "list_contact_messages",
    ]);
  });

  it("reopens a resolved message and returns it to the unresolved view", async () => {
    const badge = vi.fn();
    render(<ContactMessagesAdmin onUnhandledChange={badge} />);
    await screen.findByText("Body newest");
    fireEvent.click(screen.getByRole("button", { name: "Rezolvate (1)" }));
    fireEvent.click(screen.getByRole("button", { name: "Redeschide" }));
    await waitFor(() =>
      expect(screen.queryByText("Body resolved")).not.toBeInTheDocument(),
    );
    expect(badge).toHaveBeenLastCalledWith(3);
    fireEvent.click(screen.getByRole("button", { name: "Nerezolvate (3)" }));
    expect(screen.getByText("Body resolved")).toBeInTheDocument();
    expect(api.invoke).toHaveBeenCalledWith({
      action: "set_contact_handled",
      id: "resolved",
      handled: false,
    });
  });

  it("keeps a message unresolved when saving fails", async () => {
    render(<ContactMessagesAdmin />);
    await screen.findByText("Body newest");
    api.invoke.mockResolvedValueOnce({
      data: { error: "Save failed" },
      error: null,
    });
    resolveFirstMessage();
    await waitFor(() => expect(api.toast).toHaveBeenCalled());
    expect(screen.getByText("Body newest")).toBeInTheDocument();
    expect(screen.getAllByText(/^Body /)).toHaveLength(2);
  });
});
