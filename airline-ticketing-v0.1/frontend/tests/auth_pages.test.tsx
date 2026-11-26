import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/app";
import { ANA, fail, mock_api, ok } from "./helpers/mock_api";

const LOGGED_OUT = { "GET /auth/me": () => fail(401, "unauthenticated", "login required") };
const LOGGED_IN = { "GET /auth/me": () => ok(ANA) };

function go_to(path: string) {
  window.history.pushState({}, "", path);
}

beforeEach(() => {
  document.documentElement.setAttribute("data-theme", "dark");
  go_to("/");
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("routing and session", () => {
  it("shows the landing page with a get started button and no footer", async () => {
    mock_api(LOGGED_OUT);
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Airline Ticketing", level: 1 })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Get Started" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByRole("contentinfo")).not.toBeInTheDocument();
    expect(screen.queryByRole("banner")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Create an Account" })).toHaveAttribute("href", "/signup");
  });

  it("opens the login dialog over a blurred page and closes it with escape", async () => {
    const user = userEvent.setup();
    mock_api(LOGGED_OUT);
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Get Started" }));
    const dialog = await screen.findByRole("dialog", { name: "Airline Ticketing" });
    expect(dialog).toHaveClass("modal_dialog_centered");
    expect(dialog.parentElement).toHaveClass("modal_backdrop_blur");
    expect(within(dialog).getByLabelText("Email")).toBeInTheDocument();
    expect(within(dialog).getByText("Login To Your Account")).toBeInTheDocument();
    expect(within(dialog).getByText("Don't Have an Account?")).toBeInTheDocument();
    expect(within(dialog).getByRole("link", { name: "Sign Up" })).toHaveAttribute("href", "/signup");
    expect(within(dialog).queryByRole("link", { name: /reset|create an account/i })).not.toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("opens the dialog right away on the login address and goes home when it is closed", async () => {
    const user = userEvent.setup();
    mock_api(LOGGED_OUT);
    go_to("/login");
    render(<App />);
    expect(await screen.findByRole("dialog", { name: "Airline Ticketing" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(await screen.findByRole("button", { name: "Get Started" })).toBeInTheDocument();
    expect(window.location.pathname).toBe("/");
  });

  it("sends a logged out visitor from a protected page to the login page", async () => {
    mock_api(LOGGED_OUT);
    go_to("/profile");
    render(<App />);
    expect(await screen.findByRole("dialog", { name: "Airline Ticketing" })).toBeInTheDocument();
  });

  it("shows the logged in user in the header", async () => {
    mock_api(LOGGED_IN);
    render(<App />);
    const profile = await screen.findByRole("button", { name: "Ana Cruz" });
    // the menu stays closed until the profile div is clicked
    expect(screen.queryByRole("menuitem", { name: "Log Out" })).not.toBeInTheDocument();
    expect(profile).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(profile);
    expect(profile).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("menuitem", { name: "Home" })).toHaveAttribute("href", "/");
    expect(screen.getByRole("menuitem", { name: "Profile" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Log Out" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Admin" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Search Flights" })).not.toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("menuitem", { name: "Log Out" })).not.toBeInTheDocument();
    expect(profile).toHaveFocus();
  });

  it("shows an error state with retry when the server cannot be reached", async () => {
    const user = userEvent.setup();
    let attempts = 0;
    mock_api({
      "GET /auth/me": () => {
        attempts += 1;
        return attempts === 1 ? fail(503, "internal_error", "down") : ok(ANA);
      },
    });
    go_to("/profile");
    render(<App />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Could Not Check Your Session");
    await user.click(screen.getByRole("button", { name: "Try Again" }));
    expect(await screen.findByRole("heading", { name: "Profile" })).toBeInTheDocument();
  });

  it("shows a page not found state", async () => {
    mock_api(LOGGED_OUT);
    go_to("/nowhere");
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Page Not Found" })).toBeInTheDocument();
  });

  it("logs out and returns to the landing page", async () => {
    const user = userEvent.setup();
    const { calls } = mock_api({ ...LOGGED_IN, "POST /auth/logout": () => ok({ logged_out: true }) });
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Ana Cruz" }));
    await user.click(screen.getByRole("menuitem", { name: "Log Out" }));
    expect(await screen.findByRole("button", { name: "Get Started" })).toBeInTheDocument();
    expect(calls.some((call) => call.method === "POST" && call.path === "/auth/logout")).toBe(true);
  });
});

describe("login page", () => {
  it("checks empty fields without calling the server", async () => {
    const user = userEvent.setup();
    const { calls } = mock_api(LOGGED_OUT);
    go_to("/login");
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Log In" }));
    expect(screen.getByText("Email Is Required")).toBeInTheDocument();
    expect(screen.getByText("Password Is Required")).toBeInTheDocument();
    expect(calls.some((call) => call.path === "/auth/login")).toBe(false);
  });

  it("shows the server message and keeps what was typed when the login fails", async () => {
    const user = userEvent.setup();
    mock_api({ ...LOGGED_OUT, "POST /auth/login": () => fail(401, "unauthenticated", "email or password is wrong") });
    go_to("/login");
    render(<App />);
    await user.type(await screen.findByLabelText("Email"), "ana@example.com");
    await user.type(screen.getByLabelText("Password"), "wrongpass1");
    expect(screen.getByLabelText("Password")).toHaveAttribute("type", "password");
    await user.click(screen.getByRole("button", { name: "Log In" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("email or password is wrong");
    expect(screen.getByLabelText("Email")).toHaveValue("ana@example.com");
    expect(screen.getByLabelText("Password")).toHaveValue("wrongpass1");
  });

  it("logs in, greets the user with a toast and leaves the login page", async () => {
    const user = userEvent.setup();
    const { calls } = mock_api({ ...LOGGED_OUT, "POST /auth/login": () => ok(ANA) });
    go_to("/login");
    render(<App />);
    await user.type(await screen.findByLabelText("Email"), "ana@example.com");
    await user.type(screen.getByLabelText("Password"), "secret123");
    await user.click(screen.getByRole("button", { name: "Log In" }));
    expect(await screen.findByText("Welcome Back, Ana")).toBeInTheDocument();
    expect(await screen.findByRole("searchbox", { name: "Search Flights" })).toBeInTheDocument();
    expect(calls.find((call) => call.path === "/auth/login")?.body).toEqual({ email: "ana@example.com", password: "secret123" });
  });

  it("returns to the page that asked for a login", async () => {
    const user = userEvent.setup();
    let logged_in = false;
    mock_api({
      "GET /auth/me": () => (logged_in ? ok(ANA) : fail(401, "unauthenticated", "login required")),
      "POST /auth/login": () => {
        logged_in = true;
        return ok(ANA);
      },
    });
    go_to("/profile");
    render(<App />);
    await user.type(await screen.findByLabelText("Email"), "ana@example.com");
    await user.type(screen.getByLabelText("Password"), "secret123");
    await user.click(screen.getByRole("button", { name: "Log In" }));
    expect(await screen.findByRole("heading", { name: "Profile" })).toBeInTheDocument();
  });
});

describe("signup page", () => {
  it("shows the field errors that the server returns", async () => {
    const user = userEvent.setup();
    mock_api({
      ...LOGGED_OUT,
      "POST /auth/signup": () =>
        fail(400, "validation_failed", "some fields are missing or invalid", [
          { field: "password", message: "must contain a letter and a number" },
          { field: "phone", message: "must be a valid phone number" },
        ]),
    });
    go_to("/signup");
    render(<App />);
    await screen.findByRole("dialog", { name: "Airline Ticketing" });
    for (const [label, value] of [
      ["First Name", "Ana"],
      ["Last Name", "Cruz"],
      ["Email", "ana@example.com"],
      ["Phone", "x"],
      ["Address", "12 Rizal St"],
      ["Password", "onlyletters"],
      ["Re-Enter Password", "onlyletters"],
    ] as const) {
      await user.type(screen.getByLabelText(label), value);
    }
    await user.click(screen.getByRole("button", { name: "Sign Up" }));
    expect(await screen.findByText("must contain a letter and a number")).toBeInTheDocument();
    expect(screen.getByText("must be a valid phone number")).toBeInTheDocument();
    expect(screen.getByLabelText("Phone")).toHaveAttribute("aria-invalid", "true");
  });

  it("creates the account and greets the user", async () => {
    const user = userEvent.setup();
    const { calls } = mock_api({ ...LOGGED_OUT, "POST /auth/signup": () => ok(ANA, 201) });
    go_to("/signup");
    render(<App />);
    await screen.findByRole("dialog", { name: "Airline Ticketing" });
    for (const [label, value] of [
      ["First Name", "Ana"],
      ["Last Name", "Cruz"],
      ["Email", "ana@example.com"],
      ["Phone", "+63 917 123 4567"],
      ["Address", "12 Rizal St"],
      ["Password", "secret123"],
      ["Re-Enter Password", "secret123"],
    ] as const) {
      await user.type(screen.getByLabelText(label, { selector: "input" }), value);
    }
    await user.click(screen.getByRole("button", { name: "Sign Up" }));
    expect(await screen.findByText(/welcome, Ana/i)).toBeInTheDocument();
    expect(calls.find((call) => call.path === "/auth/signup")?.body).toMatchObject({ email: "ana@example.com", password: "secret123" });
  });
});

describe("sign up dialog", () => {
  it("has a subtext, no hints under the fields and a help button left of the eye button", async () => {
    const user = userEvent.setup();
    mock_api(LOGGED_OUT);
    go_to("/signup");
    render(<App />);
    const dialog = await screen.findByRole("dialog", { name: "Airline Ticketing" });
    expect(within(dialog).getByText("Create Your Account")).toBeInTheDocument();
    expect(dialog).toHaveClass("modal_dialog_centered");
    expect(within(dialog).queryByText(/at least 8 characters/i)).not.toBeInTheDocument();
    const helps = within(dialog).getAllByRole("button", { name: "Password Help" });
    const eyes = within(dialog).getAllByRole("button", { name: "Show Password" });
    expect(helps).toHaveLength(2);
    expect(eyes).toHaveLength(2);
    const help = helps[1]!;
    expect(help.compareDocumentPosition(eyes[1]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // each help button comes before its eye button, so it sits on the left of it
    expect(helps[0]!.compareDocumentPosition(eyes[0]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await user.click(help);
    const help_dialog = await screen.findByRole("dialog", { name: "Password Help" });
    expect(within(help_dialog).getByText("Use at Least 8 Characters")).toBeInTheDocument();
    await user.click(within(help_dialog).getByRole("button", { name: "Got It" }));
    expect(screen.queryByRole("dialog", { name: "Password Help" })).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Airline Ticketing" })).toBeInTheDocument();
  });

  it("refuses passwords that do not match and does not call the server", async () => {
    const user = userEvent.setup();
    const { calls } = mock_api(LOGGED_OUT);
    go_to("/signup");
    render(<App />);
    await screen.findByRole("dialog", { name: "Airline Ticketing" });
    for (const [label, value] of [
      ["First Name", "Ana"], ["Last Name", "Cruz"], ["Email", "ana@example.com"], ["Phone", "+63 917 123 4567"], ["Address", "12 Rizal St"],
      ["Password", "secret123"], ["Re-Enter Password", "secret124"],
    ] as const) {
      await user.type(screen.getByLabelText(label, { selector: "input" }), value);
    }
    await user.click(screen.getByRole("button", { name: "Sign Up" }));
    expect(await screen.findByText("Passwords Do Not Match")).toBeInTheDocument();
    expect(calls.some((call) => call.path === "/auth/signup")).toBe(false);
  });
});


describe("profile page", () => {
  it("saves changes and shows a toast", async () => {
    const user = userEvent.setup();
    const { calls } = mock_api({
      ...LOGGED_IN,
      "PATCH /auth/profile": (body) => ok({ ...ANA, ...body }),
    });
    go_to("/profile");
    render(<App />);
    const phone = await screen.findByLabelText("Phone");
    await user.clear(phone);
    await user.type(phone, "09171112222");
    await user.click(screen.getByRole("button", { name: "Save Changes" }));
    expect(await screen.findByText("Profile Saved")).toBeInTheDocument();
    expect(calls.find((call) => call.method === "PATCH")?.body).toMatchObject({ phone: "09171112222", first_name: "Ana" });
  });

  it("shows the server error for a wrong current password", async () => {
    const user = userEvent.setup();
    mock_api({
      ...LOGGED_IN,
      "POST /auth/change_password": () =>
        fail(400, "validation_failed", "current password is wrong", [{ field: "current_password", message: "is wrong" }]),
    });
    go_to("/profile");
    render(<App />);
    await user.type(await screen.findByLabelText("Current Password"), "nope");
    await user.type(screen.getByLabelText("New Password"), "newpass456");
    await user.click(screen.getByRole("button", { name: "Change Password" }));
    expect(await screen.findByText("is wrong")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("current password is wrong");
  });
});

describe("profile picture", () => {
  it("uploads a photo, shows it in the header, and removes it", async () => {
    const user = userEvent.setup();
    const { calls } = mock_api({
      ...LOGGED_IN,
      "PUT /auth/avatar": () => ok({ ...ANA, avatar_version: "2099-01-01T00:00:00.000Z" }),
      "DELETE /auth/avatar": () => ok({ ...ANA, avatar_version: null }),
    });
    go_to("/profile");
    render(<App />);
    await screen.findByRole("heading", { name: "Profile" });
    expect(screen.queryByRole("button", { name: "Remove Photo" })).not.toBeInTheDocument();
    const file = new File([new Uint8Array([1, 2, 3])], "me.png", { type: "image/png" });
    await user.upload(screen.getByLabelText("Photo File"), file);
    expect(await screen.findByText("Profile Photo Updated")).toBeInTheDocument();
    expect(calls.find((call) => call.method === "PUT")?.body).toEqual({ file_type: "image/png" });
    expect(document.querySelector(".profile_summary img")?.getAttribute("src")).toContain("/api/auth/avatar?v=");
    expect(document.querySelector(".profile_trigger img")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Change Photo" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Remove Photo" }));
    expect(await screen.findByText("Profile Photo Removed")).toBeInTheDocument();
    expect(document.querySelector(".profile_summary img")).toBeNull();
  });

  it("refuses a wrong type or a big file before sending", async () => {
    const user = userEvent.setup({ applyAccept: false });
    const { calls } = mock_api({ ...LOGGED_IN });
    go_to("/profile");
    render(<App />);
    await screen.findByRole("heading", { name: "Profile" });
    await user.upload(screen.getByLabelText("Photo File"), new File(["x"], "a.gif", { type: "image/gif" }));
    expect(await screen.findByText("Choose a Png, Jpeg or Webp Image")).toBeInTheDocument();
    const big = new File([new Uint8Array(2 * 1024 * 1024 + 1)], "big.png", { type: "image/png" });
    await user.upload(screen.getByLabelText("Photo File"), big);
    expect(await screen.findByText("The Image Is Too Large, the Limit Is 2 MB")).toBeInTheDocument();
    expect(calls.some((call) => call.method === "PUT")).toBe(false);
  });

  it("shows the server message when the upload fails", async () => {
    const user = userEvent.setup();
    mock_api({ ...LOGGED_IN, "PUT /auth/avatar": () => fail(400, "validation_failed", "The File Is Not a Real Image") });
    go_to("/profile");
    render(<App />);
    await screen.findByRole("heading", { name: "Profile" });
    await user.upload(screen.getByLabelText("Photo File"), new File(["x"], "a.png", { type: "image/png" }));
    expect(await screen.findByText("The File Is Not a Real Image")).toBeInTheDocument();
  });
});

describe("profile password help", () => {
  it("opens the password rules from the help icon and has no help text under the field", async () => {
    const user = userEvent.setup();
    mock_api({ ...LOGGED_IN });
    go_to("/profile");
    render(<App />);
    await screen.findByLabelText("New Password");
    expect(screen.queryByText(/at least 8 characters, with a letter/i)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Password Help" }));
    expect(await screen.findByRole("dialog", { name: "Password Help" })).toBeInTheDocument();
    expect(screen.getByText("Use at Least 8 Characters")).toBeInTheDocument();
  });
});

describe("password reset draft", () => {
  it("shows that the feature is off when the backend flag is off", async () => {
    mock_api({ ...LOGGED_OUT, "GET /auth/features": () => ok({ password_reset: false }) });
    go_to("/password_reset");
    render(<App />);
    expect(await screen.findByRole("heading", { name: "Password Reset Is Not Available" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Reset Token")).not.toBeInTheDocument();
  });

  it("warns clearly that it is not secure when the flag is on", async () => {
    mock_api({ ...LOGGED_OUT, "GET /auth/features": () => ok({ password_reset: true }) });
    go_to("/password_reset");
    render(<App />);
    const warning = await screen.findByText(/NOT secure/i);
    expect(warning).toBeInTheDocument();
    expect(screen.getByLabelText("Reset Token")).toBeInTheDocument();
  });

  it("offers a retry when the feature check fails", async () => {
    const user = userEvent.setup();
    let attempts = 0;
    mock_api({
      ...LOGGED_OUT,
      "GET /auth/features": () => {
        attempts += 1;
        return attempts === 1 ? fail(500, "internal_error", "x") : ok({ password_reset: false });
      },
    });
    go_to("/password_reset");
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Try Again" }));
    expect(await screen.findByRole("heading", { name: "Password Reset Is Not Available" })).toBeInTheDocument();
  });
});

describe("theme", () => {
  it("switches between dark and light and remembers the choice", async () => {
    const user = userEvent.setup();
    mock_api(LOGGED_IN);
    render(<App />);
    const toggle = await screen.findByRole("button", { name: "Switch to Light Theme" });
    await user.click(toggle);
    expect(document.documentElement).toHaveAttribute("data-theme", "light");
    expect(localStorage.getItem("theme")).toBe("light");
    const header = screen.getByRole("banner");
    expect(within(header).getByRole("button", { name: "Switch to Dark Theme" })).toBeInTheDocument();
    await waitFor(() => expect(document.documentElement).toHaveAttribute("data-theme", "light"));
  });
});
