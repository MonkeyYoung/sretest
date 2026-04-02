import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppProviders } from "../context/app-provider";
import { AuditLogsPage } from "./audit-logs-page";

const auditMocks = vi.hoisted(() => ({
  fetchAuditLogsMock: vi.fn()
}));

vi.mock("../services/audit", () => ({
  fetchAuditLogs: auditMocks.fetchAuditLogsMock
}));

describe("AuditLogsPage", () => {
  beforeEach(() => {
    auditMocks.fetchAuditLogsMock.mockResolvedValue({
      logs: [
        {
          id: "1",
          username: "admin",
          action: "auth.login",
          outcome: "success",
          target: "session",
          createdAt: "2026-03-19T04:00:00.000Z",
          details: { ip: "127.0.0.1" }
        },
        {
          id: "2",
          username: "viewer",
          action: "tools.request",
          outcome: "blocked",
          target: "127.0.0.1",
          createdAt: "2026-03-19T05:00:00.000Z",
          details: { reason: "network_policy" }
        }
      ]
    });
  });

  it("filters logs by keyword and outcome, then exports the current result", async () => {
    const user = userEvent.setup();
    const createObjectURL = vi.fn(() => "blob:apitest");
    const revokeObjectURL = vi.fn();
    const clickMock = vi.fn();
    const originalCreateElement = document.createElement.bind(document);

    Object.defineProperty(window, "URL", {
      configurable: true,
      value: {
        createObjectURL,
        revokeObjectURL
      }
    });

    const appendChildSpy = vi.spyOn(document.body, "appendChild");
    const removeChildSpy = vi.spyOn(document.body, "removeChild");
    const createElementSpy = vi.spyOn(document, "createElement").mockImplementation(((tagName: string) => {
      const element = originalCreateElement(tagName) as HTMLAnchorElement;
      if (tagName === "a") {
        element.click = clickMock;
      }
      return element;
    }) as typeof document.createElement);

    render(
      <AppProviders>
        <MemoryRouter>
          <AuditLogsPage />
        </MemoryRouter>
      </AppProviders>
    );

    expect(await screen.findByText("auth.login")).toBeInTheDocument();
    expect(screen.getByText("tools.request")).toBeInTheDocument();

    await user.type(screen.getByPlaceholderText("Search actor, action, target"), "tools");
    expect(screen.queryByText("auth.login")).not.toBeInTheDocument();
    expect(screen.getByText("tools.request")).toBeInTheDocument();

    await user.click(screen.getByRole("combobox", { name: "Outcome" }));
    await user.click(await screen.findByText("Blocked"));
    expect(screen.getByText("tools.request")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Export CSV" }));

    await waitFor(() => expect(createObjectURL).toHaveBeenCalledTimes(1));
    expect(clickMock).toHaveBeenCalledTimes(1);
    expect(appendChildSpy).toHaveBeenCalled();
    expect(removeChildSpy).toHaveBeenCalled();
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:apitest");

    createElementSpy.mockRestore();
    appendChildSpy.mockRestore();
    removeChildSpy.mockRestore();
  });
});
