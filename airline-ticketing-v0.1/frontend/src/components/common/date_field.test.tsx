import { useState } from "react";
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DateField } from "./date_field";

function Harness({ min, start = "" }: { min?: string; start?: string }) {
  const [value, set_value] = useState(start);
  return (
    <>
      <DateField label="Departure Date" value={value} onChange={set_value} min={min} />
      <output data-testid="value">{value}</output>
    </>
  );
}

describe("DateField", () => {
  it("opens the calendar and picks a day", async () => {
    render(<Harness start="2099-03-10" />);
    await userEvent.click(screen.getByLabelText("Departure Date"));
    expect(screen.getByRole("dialog", { name: "Choose Departure Date" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "15 March 2099" }));
    expect(screen.getByTestId("value")).toHaveTextContent("2099-03-15");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Departure Date")).toHaveValue("15 Mar 2099");
  });

  it("changes month with the chevron buttons", async () => {
    render(<Harness start="2099-03-10" />);
    await userEvent.click(screen.getByLabelText("Departure Date"));
    await userEvent.click(screen.getByRole("button", { name: "Next Month" }));
    expect(screen.getByText("April 2099")).toBeInTheDocument();
  });

  it("disables days before min", async () => {
    render(<Harness start="2099-03-10" min="2099-03-08" />);
    await userEvent.click(screen.getByLabelText("Departure Date"));
    expect(screen.getByRole("button", { name: "7 March 2099" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "8 March 2099" })).toBeEnabled();
  });

  it("supports the keyboard and closes with escape", async () => {
    render(<Harness start="2099-03-10" />);
    const input = screen.getByLabelText("Departure Date");
    input.focus();
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard("{ArrowRight}{Enter}");
    expect(screen.getByTestId("value")).toHaveTextContent("2099-03-11");
    await userEvent.keyboard("{Enter}");
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("clears the value", async () => {
    render(<Harness start="2099-03-10" />);
    await userEvent.click(screen.getByLabelText("Departure Date"));
    await userEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.getByTestId("value")).toBeEmptyDOMElement();
  });
});
