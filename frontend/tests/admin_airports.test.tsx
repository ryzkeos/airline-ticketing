import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/app";
import { ANA, fail, mock_api, ok } from "./helpers/mock_api";

const ADMIN = { ...ANA, role: "admin", first_name: "Boss" };
const MNL = { id: 1, code: "MNL", name: "Ninoy Aquino International", city: "Manila", country: "Philippines", timezone: "Asia/Manila", flight_count: 2 };
const CEB = { id: 2, code: "CEB", name: "Mactan Cebu International", city: "Cebu", country: "Philippines", timezone: "Asia/Manila", flight_count: 0 };

beforeEach(() => {
  document.documentElement.setAttribute("data-theme", "dark");
  window.history.pushState({}, "", "/admin/airports");
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("admin access", () => {
  it("shows an admins only message to a normal user and never calls the admin api", async () => {
    const { calls } = mock_api({ "GET /auth/me": () => ok(ANA) });
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Admins Only" })).toBeInTheDocument();
    expect(calls.some((call) => call.path.startsWith("/admin"))).toBe(false);
    expect(screen.queryByRole("link", { name: "Admin" })).not.toBeInTheDocument();
  });

  it("sends a visitor to the login page", async () => {
    mock_api({ "GET /auth/me": () => fail(401, "unauthenticated", "login required") });
    render(<App />);
    expect(await screen.findByRole("dialog", { name: "Airline Ticketing" })).toBeInTheDocument();
  });

  it("shows the admin link to admins", async () => {
    mock_api({ "GET /auth/me": () => ok(ADMIN), "GET /admin/airports": () => ok([]) });
    render(<App />);
    await userEvent.click(await screen.findByRole("button", { name: /boss/i }));
    expect(await screen.findByRole("menuitem", { name: "Admin" })).toBeInTheDocument();
  });
});

describe("airports page", () => {
  const base = { "GET /auth/me": () => ok(ADMIN) };

  it("shows a loading state, then the table", async () => {
    // the list call answers only when the test says so, so the loading state can be seen
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    mock_api({
      ...base,
      "GET /admin/airports": async () => {
        await gate;
        return ok([MNL, CEB]);
      },
    });
    render(<App />);
    expect(await screen.findByText("Loading Airports")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Airports" })).not.toBeInTheDocument();
    release();
    const table = await screen.findByRole("region", { name: "Airports" });
    expect(within(table).getByText("MNL")).toBeInTheDocument();
    expect(within(table).getByText("Mactan Cebu International")).toBeInTheDocument();
  });

  it("shows an empty state, not an empty table", async () => {
    mock_api({ ...base, "GET /admin/airports": () => ok([]) });
    render(<App />);
    expect(await screen.findByRole("heading", { name: "No Airports Yet" })).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("shows an error state and retries", async () => {
    const user = userEvent.setup();
    let attempts = 0;
    mock_api({
      ...base,
      "GET /admin/airports": () => {
        attempts += 1;
        return attempts === 1 ? fail(500, "internal_error", "x") : ok([MNL]);
      },
    });
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Try Again" }));
    expect(await screen.findByRole("region", { name: "Airports" })).toBeInTheDocument();
  });

  it("adds an airport through the dialog and reloads the list", async () => {
    const user = userEvent.setup();
    let list = [MNL];
    const { calls } = mock_api({
      ...base,
      "GET /admin/airports": () => ok(list),
      "POST /admin/airports": (body) => {
        list = [...list, { ...CEB, ...(body as object) } as typeof CEB];
        return ok(CEB, 201);
      },
    });
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Add Airport" }));
    const dialog = screen.getByRole("dialog", { name: "Add Airport" });
    for (const [label, value] of [
      ["Code", "CEB"],
      ["Name", "Mactan Cebu International"],
      ["City", "Cebu"],
      ["Country", "Philippines"],
      ["Time Zone", "Asia/Manila"],
    ] as const) {
      await user.type(within(dialog).getByLabelText(label), value);
    }
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Airport Added")).toBeInTheDocument();
    expect(calls.find((call) => call.method === "POST")?.body).toMatchObject({ code: "CEB", timezone: "Asia/Manila" });
    expect(await screen.findByText("Mactan Cebu International")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("checks empty fields inline and keeps the dialog open on a server error", async () => {
    const user = userEvent.setup();
    mock_api({
      ...base,
      "GET /admin/airports": () => ok([MNL]),
      "POST /admin/airports": () => fail(409, "conflict", "airport MNL already exists"),
    });
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Add Airport" }));
    const dialog = screen.getByRole("dialog", { name: "Add Airport" });
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(within(dialog).getByText("Code Is Required")).toBeInTheDocument();

    for (const [label, value] of [
      ["Code", "MNL"],
      ["Name", "Dup"],
      ["City", "Manila"],
      ["Country", "Philippines"],
      ["Time Zone", "Asia/Manila"],
    ] as const) {
      await user.type(within(dialog).getByLabelText(label), value);
    }
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("airport MNL already exists");
    expect(within(dialog).getByLabelText("Name")).toHaveValue("Dup");
  });

  it("edits an airport with its current values filled in", async () => {
    const user = userEvent.setup();
    const { calls } = mock_api({
      ...base,
      "GET /admin/airports": () => ok([MNL]),
      "PUT /admin/airports/1": (body) => ok({ ...MNL, ...(body as object) }),
    });
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Edit MNL" }));
    const dialog = screen.getByRole("dialog", { name: "Edit MNL" });
    expect(within(dialog).getByLabelText("City")).toHaveValue("Manila");
    await user.clear(within(dialog).getByLabelText("City"));
    await user.type(within(dialog).getByLabelText("City"), "Pasay");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Airport Saved")).toBeInTheDocument();
    expect(calls.find((call) => call.method === "PUT")?.body).toMatchObject({ city: "Pasay", code: "MNL" });
  });

  it("asks before deleting, and shows the server reason when it is refused", async () => {
    const user = userEvent.setup();
    const { calls } = mock_api({
      ...base,
      "GET /admin/airports": () => ok([MNL]),
      "DELETE /admin/airports/1": () => fail(409, "conflict", "airport MNL is used by 2 flight(s) and cannot be deleted"),
    });
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Delete MNL" }));
    expect(screen.getByRole("dialog", { name: "Delete MNL?" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(calls.some((call) => call.method === "DELETE")).toBe(false);

    await user.click(screen.getByRole("button", { name: "Delete MNL" }));
    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("used by 2 flight(s)");
    expect(screen.getByText("Ninoy Aquino International")).toBeInTheDocument();
  });
});
