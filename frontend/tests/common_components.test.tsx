import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Button } from "../src/components/common/button";
import { ConfirmProvider, use_confirm } from "../src/components/common/confirm_provider";
import { Modal } from "../src/components/common/modal";
import { EmptyState, ErrorState } from "../src/components/common/state_blocks";
import { TextField } from "../src/components/common/text_field";
import { ToastProvider, use_toast } from "../src/components/common/toast_provider";

afterEach(() => {
  vi.useRealTimers();
});

function ModalHarness({ on_close }: { on_close?: () => void }) {
  const [open, set_open] = useState(false);
  return (
    <>
      <button onClick={() => set_open(true)}>open it</button>
      <Modal
        open={open}
        title="edit seat"
        onClose={() => {
          on_close?.();
          set_open(false);
        }}
        footer={<button>save</button>}
      >
        <input aria-label="first input" />
      </Modal>
    </>
  );
}

describe("Modal", () => {
  it("opens as a labelled dialog and moves focus inside", async () => {
    const user = userEvent.setup();
    render(<ModalHarness />);
    await user.click(screen.getByRole("button", { name: "open it" }));
    const dialog = screen.getByRole("dialog", { name: "edit seat" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(screen.getByLabelText("first input")).toHaveFocus();
  });

  it("keeps tab inside the dialog in both directions", async () => {
    const user = userEvent.setup();
    render(<ModalHarness />);
    await user.click(screen.getByRole("button", { name: "open it" }));
    await user.tab();
    expect(screen.getByRole("button", { name: "save" })).toHaveFocus();
    await user.tab();
    expect(screen.getByLabelText("first input")).toHaveFocus();
    await user.tab({ shift: true });
    expect(screen.getByRole("button", { name: "save" })).toHaveFocus();
  });

  it("closes on escape and gives focus back to the opener", async () => {
    const user = userEvent.setup();
    const on_close = vi.fn();
    render(<ModalHarness on_close={on_close} />);
    const opener = screen.getByRole("button", { name: "open it" });
    await user.click(opener);
    await user.keyboard("{Escape}");
    expect(on_close).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it("closes when the backdrop is pressed but not when the dialog is", async () => {
    const user = userEvent.setup();
    const on_close = vi.fn();
    render(<ModalHarness on_close={on_close} />);
    await user.click(screen.getByRole("button", { name: "open it" }));
    await user.click(screen.getByRole("dialog"));
    expect(on_close).not.toHaveBeenCalled();
    await user.click(screen.getByRole("dialog").parentElement as HTMLElement);
    expect(on_close).toHaveBeenCalledTimes(1);
  });
});

function ConfirmHarness() {
  const confirm = use_confirm();
  const [answer, set_answer] = useState("none");
  return (
    <>
      <button onClick={async () => set_answer((await confirm({ title: "cancel ticket?", message: "this releases your seat.", confirm_label: "yes, cancel", danger: true })) ? "yes" : "no")}>
        ask
      </button>
      <p>answer: {answer}</p>
    </>
  );
}

describe("ConfirmProvider", () => {
  it("resolves true on confirm", async () => {
    const user = userEvent.setup();
    render(
      <ConfirmProvider>
        <ConfirmHarness />
      </ConfirmProvider>,
    );
    await user.click(screen.getByRole("button", { name: "ask" }));
    expect(screen.getByRole("dialog", { name: "cancel ticket?" })).toBeInTheDocument();
    expect(screen.getByText("this releases your seat.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "yes, cancel" }));
    expect(screen.getByText("answer: yes")).toBeInTheDocument();
  });

  it("resolves false on cancel and on escape, and focuses the safe button first", async () => {
    const user = userEvent.setup();
    render(
      <ConfirmProvider>
        <ConfirmHarness />
      </ConfirmProvider>,
    );
    await user.click(screen.getByRole("button", { name: "ask" }));
    expect(screen.getByRole("button", { name: "cancel" })).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "cancel" }));
    expect(screen.getByText("answer: no")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "ask" }));
    await user.keyboard("{Escape}");
    expect(screen.getByText("answer: no")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

function ToastHarness() {
  const toast = use_toast();
  return (
    <>
      <button onClick={() => toast.show("seat saved", "success")}>good</button>
      <button onClick={() => toast.show("could not save", "error")}>bad</button>
    </>
  );
}

describe("toasts", () => {
  it("shows a status toast with an icon and text, and can be dismissed", async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <ToastHarness />
      </ToastProvider>,
    );
    await user.click(screen.getByRole("button", { name: "good" }));
    expect(screen.getByRole("status")).toHaveTextContent("seat saved");
    await user.click(screen.getByRole("button", { name: "dismiss notification" }));
    expect(screen.queryByText("seat saved")).not.toBeInTheDocument();
  });

  it("announces errors as alerts and removes them after a while", () => {
    vi.useFakeTimers();
    render(
      <ToastProvider>
        <ToastHarness />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "bad" }));
    expect(screen.getByRole("alert")).toHaveTextContent("could not save");
    act(() => {
      vi.advanceTimersByTime(8001);
    });
    expect(screen.queryByText("could not save")).not.toBeInTheDocument();
  });
});

describe("TextField", () => {
  it("ties the label, the error and the hint to the input", () => {
    render(<TextField label="phone" error="must be a valid phone number" hint="include the country code" defaultValue="" />);
    const input = screen.getByLabelText("phone");
    expect(input).toHaveAttribute("aria-invalid", "true");
    const described = input.getAttribute("aria-describedby")!.split(" ");
    expect(described).toHaveLength(2);
    expect(document.getElementById(described[0]!)).toHaveTextContent("must be a valid phone number");
    expect(document.getElementById(described[1]!)).toHaveTextContent("include the country code");
  });

  it("shows and hides a password with a labelled button", async () => {
    const user = userEvent.setup();
    render(<TextField label="password" reveal defaultValue="secret123" />);
    const input = screen.getByLabelText("password");
    expect(input).toHaveAttribute("type", "password");
    await user.click(screen.getByRole("button", { name: "show password" }));
    expect(input).toHaveAttribute("type", "text");
    expect(screen.getByRole("button", { name: "hide password" })).toHaveAttribute("aria-pressed", "true");
  });
});

describe("Button", () => {
  it("blocks clicks while loading and says it is busy", async () => {
    const user = userEvent.setup();
    const on_click = vi.fn();
    render(
      <Button loading onClick={on_click}>
        pay now
      </Button>,
    );
    const button = screen.getByRole("button", { name: "pay now" });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");
    await user.click(button);
    expect(on_click).not.toHaveBeenCalled();
  });
});

describe("state blocks", () => {
  it("shows an empty state with an action", () => {
    render(<EmptyState title="no flights found" description="try another date" action={<button>change search</button>} />);
    expect(screen.getByRole("heading", { name: "no flights found" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "change search" })).toBeInTheDocument();
  });

  it("shows an error state with a working retry", async () => {
    const user = userEvent.setup();
    const on_retry = vi.fn();
    render(<ErrorState message="cannot reach the server." on_retry={on_retry} />);
    expect(screen.getByRole("alert")).toHaveTextContent("cannot reach the server.");
    await user.click(screen.getByRole("button", { name: "try again" }));
    expect(on_retry).toHaveBeenCalledTimes(1);
  });
});
