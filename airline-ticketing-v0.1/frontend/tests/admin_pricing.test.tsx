import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/app";
import { ANA, fail, mock_api, ok } from "./helpers/mock_api";

const ADMIN = { ...ANA, role: "admin", first_name: "Boss" };
const VAT = { id: 1, name: "VAT", category: "tax", type: "percent", value: 12, applies_to: "fare" };
const TERMINAL = { id: 2, name: "terminal fee", category: "fee", type: "fixed", value: 75000, applies_to: "per_passenger" };
const PROMO = { id: 1, code: "WELCOME10", discount_type: "percent", value: 10, valid_from: "2099-01-01", valid_to: "2099-12-31", max_uses: 100, used_count: 4 };

beforeEach(() => {
  document.documentElement.setAttribute("data-theme", "dark");
  window.history.pushState({}, "", "/admin/pricing");
});
afterEach(() => vi.unstubAllGlobals());

const base = { "GET /auth/me": () => ok(ADMIN), "GET /admin/tax_fees": () => ok([VAT, TERMINAL]), "GET /admin/promo_codes": () => ok([PROMO]) };

describe("taxes and promos page", () => {
  it("shows percent as percent and fixed amounts as money", async () => {
    mock_api(base);
    render(<App />);
    expect(await screen.findByText("12%")).toBeInTheDocument();
    expect(screen.getByText(/750\.00/i)).toBeInTheDocument();
    expect(screen.getByText("4 / 100")).toBeInTheDocument();
  });

  it("shows an empty state and an error state for each section", async () => {
    mock_api({ ...base, "GET /admin/tax_fees": () => ok([]), "GET /admin/promo_codes": () => fail(500, "internal_error", "x") });
    render(<App />);
    expect(await screen.findByRole("heading", { name: "No Taxes or Fees Yet" })).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Try Again" })).toBeInTheDocument();
  });

  it("sends a fixed fee in cents", async () => {
    const { calls } = mock_api({ ...base, "POST /admin/tax_fees": () => ok(TERMINAL, 201) });
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Add Tax or Fee" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.type(within(dialog).getByLabelText("Name"), "security fee");
    await userEvent.selectOptions(within(dialog).getByLabelText("Type"), "fixed");
    await userEvent.type(within(dialog).getByLabelText("Amount (PHP)"), "125.50");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await vi.waitFor(() => expect(calls.some((call) => call.method === "POST" && call.path === "/admin/tax_fees")).toBe(true));
    expect(calls.find((call) => call.method === "POST")!.body).toMatchObject({ name: "security fee", type: "fixed", value: 12550 });
  });

  it("checks promo fields before calling the server", async () => {
    const { calls } = mock_api(base);
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Add Promo Code" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await within(dialog).findByText("Enter a Whole Number, 1 or More")).toBeInTheDocument();
    expect(calls.some((call) => call.method === "POST")).toBe(false);
  });

  it("shows the server message when a used code cannot be deleted", async () => {
    mock_api({ ...base, "DELETE /admin/promo_codes/1": () => fail(409, "conflict", "code WELCOME10 was used 4 time(s) and cannot be deleted") });
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: "Delete WELCOME10" }));
    await userEvent.click(await screen.findByRole("button", { name: "Delete" }));
    expect(await screen.findByText(/cannot be deleted/i)).toBeInTheDocument();
  });
});
