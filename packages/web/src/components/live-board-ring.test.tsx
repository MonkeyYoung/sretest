import { render, screen } from "@testing-library/react";
import type { ReactElement } from "react";
import { describe, expect, it } from "vitest";
import { AppProviders } from "../context/app-provider";
import { LiveBoardRing } from "./live-board-ring";

describe("LiveBoardRing", () => {
  it("marks the wrapped frame immediately to suppress reverse transition", () => {
    const { rerender } = renderWithProviders(<LiveBoardRing progress={0.99} status="failure" />);

    expect(screen.getByTestId("live-board-ring")).not.toHaveClass("live-board-ring--wrapping");

    rerender(
      <AppProviders>
        <LiveBoardRing progress={0.03} status="failure" />
      </AppProviders>
    );

    expect(screen.getByTestId("live-board-ring")).toHaveClass("live-board-ring--wrapping");
  });
});

function renderWithProviders(element: ReactElement) {
  return render(<AppProviders>{element}</AppProviders>);
}
