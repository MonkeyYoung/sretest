import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppProviders } from "../context/app-provider";
import { BoardForm } from "./board-form";

describe("BoardForm", () => {
  beforeEach(() => {
    window.localStorage.setItem("apitest.locale", "en");
  });

  it("applies a max length to the board name field", () => {
    render(
      <AppProviders>
        <BoardForm onSubmit={vi.fn()} />
      </AppProviders>
    );

    expect(screen.getByLabelText("Board name")).toHaveAttribute("maxLength", "64");
  });
});
