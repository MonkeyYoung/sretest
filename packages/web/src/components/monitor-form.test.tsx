import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppProviders } from "../context/app-provider";
import { COMMON_STATUS_CODE_OPTIONS, MonitorForm } from "./monitor-form";

describe("MonitorForm", () => {
  beforeEach(() => {
    window.localStorage.setItem("apitest.locale", "en");
  });

  it("submits monitor configuration values", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();

    render(
      <AppProviders>
        <MonitorForm onSubmit={onSubmit} />
      </AppProviders>
    );

    await user.type(screen.getByLabelText("Name"), "Billing Health");
    await user.type(screen.getByLabelText("Group"), "payments");
    await user.type(screen.getByLabelText("URL"), "https://billing.internal/health");
    await user.type(screen.getByLabelText("Latency warning threshold (ms)"), "800");
    await user.click(screen.getByRole("button", { name: "Create monitor" }));

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          name: "Billing Health",
          groupName: "payments",
          url: "https://billing.internal/health",
          method: "GET",
          latencyWarningThresholdMs: 800
        })
      )
    );
  });

  it("offers a broader set of common HTTP status codes", () => {
    expect(COMMON_STATUS_CODE_OPTIONS).toEqual(
      expect.arrayContaining(["200", "204", "304", "401", "404", "429", "500", "503", "504"])
    );
  });

  it("renders initial monitor values for editing", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);

    render(
      <AppProviders>
        <MonitorForm
          onSubmit={onSubmit}
          submitLabel="Save changes"
          initialValues={{
            name: "Billing Health",
            groupName: "payments",
            url: "https://billing.internal/health",
            method: "GET",
            intervalSeconds: 60,
            timeoutMs: 5000,
            expectedStatusCodes: [200, 204],
            latencyWarningThresholdMs: 1200
          }}
        />
      </AppProviders>
    );

    expect(await screen.findByDisplayValue("Billing Health")).toBeInTheDocument();
    expect(screen.getByDisplayValue("payments")).toBeInTheDocument();
    expect(screen.getByDisplayValue("https://billing.internal/health")).toBeInTheDocument();
    expect(screen.getByDisplayValue("1200")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save changes" })).toBeInTheDocument();
  });

  it("submits headers and request body for post-style monitors", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();

    render(
      <AppProviders>
        <MonitorForm
          onSubmit={onSubmit}
          initialValues={{
            method: "POST"
          }}
        />
      </AppProviders>
    );

    await user.type(screen.getByLabelText("Name"), "Webhook Trigger");
    await user.type(screen.getByLabelText("Group"), "integrations");
    await user.type(screen.getByLabelText("URL"), "https://example.com/webhook");
    await user.click(screen.getByLabelText("Headers (JSON)"));
    await user.paste('{"Authorization":"Bearer test"}');
    await user.click(screen.getByLabelText("Request body"));
    await user.paste('{"ping":true}');
    await user.click(screen.getByRole("button", { name: "Create monitor" }));

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          method: "POST",
          headers: {
            Authorization: "Bearer test"
          },
          body: '{"ping":true}'
        })
      )
    );
  });

  it("switches to tcp fields and submits a tcp monitor", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const user = userEvent.setup();

    render(
      <AppProviders>
        <MonitorForm
          onSubmit={onSubmit}
          initialValues={{
            type: "tcp"
          } as never}
        />
      </AppProviders>
    );

    await user.type(screen.getByLabelText("Name"), "Redis Port");
    await user.type(screen.getByLabelText("Group"), "cache");
    expect(screen.getByTitle("TCP")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Host"), "10.0.0.5");
    await user.type(screen.getByLabelText("Port"), "6379");
    await user.click(screen.getByRole("button", { name: "Create monitor" }));

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "tcp",
          host: "10.0.0.5",
          port: 6379
        })
      )
    );

    expect(screen.queryByLabelText("URL")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Expected status codes")).not.toBeInTheDocument();
  });

  it("applies frontend max length limits to monitor text fields", async () => {
    render(
      <AppProviders>
        <MonitorForm onSubmit={vi.fn().mockResolvedValue(undefined)} />
      </AppProviders>
    );

    expect(screen.getByLabelText("Name")).toHaveAttribute("maxLength", "64");
    expect(screen.getByLabelText("Group")).toHaveAttribute("maxLength", "32");
    expect(screen.getByLabelText("URL")).toHaveAttribute("maxLength", "2048");
  });
});
