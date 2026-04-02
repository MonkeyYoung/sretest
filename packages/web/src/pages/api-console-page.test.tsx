import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppProviders } from "../context/app-provider";
import { ApiConsolePage } from "./api-console-page";

const serviceMocks = vi.hoisted(() => ({
  executeApiConsoleRequestMock: vi.fn(),
  fetchApiConsoleHistoryMock: vi.fn(),
  showErrorToastMock: vi.fn(),
  writeTextMock: vi.fn().mockResolvedValue(undefined),
  useAuthMock: vi.fn().mockReturnValue({
    user: {
      username: "admin",
      role: "admin"
    }
  })
}));

vi.mock("../services/api-console", () => ({
  executeApiConsoleRequest: serviceMocks.executeApiConsoleRequestMock,
  fetchApiConsoleHistory: serviceMocks.fetchApiConsoleHistoryMock
}));

vi.mock("../services/toast", () => ({
  showErrorToast: serviceMocks.showErrorToastMock
}));

vi.mock("../context/auth-provider", () => ({
  useAuth: serviceMocks.useAuthMock
}));

describe("ApiConsolePage", () => {
  beforeEach(() => {
    serviceMocks.executeApiConsoleRequestMock.mockReset();
    serviceMocks.fetchApiConsoleHistoryMock.mockReset();
    serviceMocks.fetchApiConsoleHistoryMock.mockResolvedValue({
      items: [],
      page: 1,
      pageSize: 5,
      total: 0
    });
    serviceMocks.showErrorToastMock.mockReset();
    serviceMocks.writeTextMock.mockReset();
    serviceMocks.useAuthMock.mockReturnValue({
      user: {
        username: "admin",
        role: "admin"
      }
    });
    Object.defineProperty(globalThis.navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: serviceMocks.writeTextMock
      }
    });
    window.localStorage.clear();
  });

  it("submits a post request and renders the live response details", async () => {
    serviceMocks.executeApiConsoleRequestMock.mockResolvedValueOnce({
      kind: "http",
      status: 200,
      statusText: "OK",
      durationMs: 24,
      ok: true,
      headers: {
        "content-type": "application/json"
      },
      bodyText: '{"status":"ok"}'
    });

    const user = userEvent.setup();

    render(
      <AppProviders>
        <MemoryRouter>
          <ApiConsolePage />
        </MemoryRouter>
      </AppProviders>
    );

    await user.click(screen.getByText("POST"));
    await user.type(screen.getByLabelText("地址"), "https://example.com/health");
    await user.click(screen.getByLabelText("请求头（JSON）"));
    await user.paste('{"Authorization":"Bearer test"}');
    await user.click(screen.getByLabelText("请求体"));
    await user.paste('{"ping":true}');
    await user.click(screen.getByRole("button", { name: "发送请求" }));

    await waitFor(() =>
      expect(serviceMocks.executeApiConsoleRequestMock).toHaveBeenCalledWith({
        type: "http",
        method: "POST",
        url: "https://example.com/health",
        headersText: '{"Authorization":"Bearer test"}',
        bodyText: '{"ping":true}',
        timeoutMs: 10000,
        followRedirects: false
      })
    );

    expect(await screen.findByText("200 OK")).toBeInTheDocument();
    expect(screen.getByText("24 ms")).toBeInTheDocument();
    expect(
      screen.getByText((_, element) => element?.textContent === '{\n  "status": "ok"\n}')
    ).toBeInTheDocument();
  });

  it("hides the request body input for get requests", async () => {
    const user = userEvent.setup();

    render(
      <AppProviders>
        <MemoryRouter>
          <ApiConsolePage />
        </MemoryRouter>
      </AppProviders>
    );

    expect(screen.queryByLabelText("请求体")).not.toBeInTheDocument();

    await user.click(screen.getByText("POST"));
    expect(screen.getByLabelText("请求体")).toBeInTheDocument();

    await user.click(screen.getByText("GET"));
    expect(screen.queryByLabelText("请求体")).not.toBeInTheDocument();
  });

  it("renders request errors for failed live requests", async () => {
    serviceMocks.executeApiConsoleRequestMock.mockRejectedValueOnce(new Error("Failed to fetch"));

    const user = userEvent.setup();

    render(
      <AppProviders>
        <MemoryRouter>
          <ApiConsolePage />
        </MemoryRouter>
      </AppProviders>
    );

    await user.type(screen.getByLabelText("地址"), "https://example.com/health");
    await user.click(screen.getByRole("button", { name: "发送请求" }));

    await waitFor(() => {
      expect(serviceMocks.showErrorToastMock).toHaveBeenCalledTimes(1);
    });
    expect(serviceMocks.showErrorToastMock).toHaveBeenCalledWith(
      expect.anything(),
      "网络请求失败"
    );
    expect(await screen.findByText("准备就绪")).toBeInTheDocument();
  });

  it("copies response headers and paginates long response bodies", async () => {
    serviceMocks.executeApiConsoleRequestMock.mockResolvedValueOnce({
      kind: "http",
      status: 200,
      statusText: "OK",
      durationMs: 24,
      ok: true,
      headers: {
        "content-type": "application/json",
        "x-trace-id": "trace-123"
      },
      bodyText: JSON.stringify({
        rows: Array.from({ length: 600 }, (_, index) => `row-${index}`)
      })
    });

    const user = userEvent.setup();

    render(
      <AppProviders>
        <MemoryRouter>
          <ApiConsolePage />
        </MemoryRouter>
      </AppProviders>
    );

    await user.type(screen.getByLabelText("地址"), "https://example.com/large");
    await user.click(screen.getByRole("button", { name: "发送请求" }));

    await screen.findByText("200 OK");
    await user.click(screen.getByRole("button", { name: "复制响应头" }));
    expect(screen.getByRole("button", { name: "已复制" })).toBeDisabled();
    await waitFor(() => expect(screen.getByRole("button", { name: "复制响应头" })).toBeEnabled(), {
      timeout: 4000
    });
    expect(screen.getByRole("button", { name: "复制响应体" })).toBeInTheDocument();
    expect(screen.getByText(/row-0/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Go to")).not.toBeInTheDocument();
    expect(screen.queryByText("1200 / page")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "right" }));
    expect(screen.queryByText(/row-0/)).not.toBeInTheDocument();
  });

  it("reloads persisted history after a request and lets you reopen a saved result", async () => {
    serviceMocks.executeApiConsoleRequestMock.mockImplementation(async (_request) => ({
      kind: "http",
      status: 200,
      statusText: "OK",
      durationMs: 30,
      ok: true,
      headers: {
        "content-type": "application/json"
      },
      bodyText: '{"value":"saved-result"}'
    }));
    serviceMocks.fetchApiConsoleHistoryMock
      .mockResolvedValueOnce({
        items: [],
        page: 1,
        pageSize: 5,
        total: 0
      })
      .mockResolvedValueOnce({
        items: [
          {
            id: "history-1",
            userId: "user-admin",
            type: "http",
            request: {
              method: "GET",
              url: "https://example.com/latest"
            },
            response: {
              kind: "http",
              status: 200,
              statusText: "OK",
              durationMs: 30,
              ok: true,
              headers: {
                "content-type": "application/json"
              },
              bodyText: '{"value":"saved-result"}'
            },
            createdAt: new Date().toISOString()
          }
        ],
        page: 1,
        pageSize: 5,
        total: 1
      });

    const user = userEvent.setup();

    render(
      <AppProviders>
        <MemoryRouter>
          <ApiConsolePage />
        </MemoryRouter>
      </AppProviders>
    );

    const urlField = screen.getByLabelText("地址");
    await user.type(urlField, "https://example.com/latest");
    await user.click(screen.getByRole("button", { name: "发送请求" }));
    await screen.findByText("200 OK");

    await waitFor(() => {
      expect(serviceMocks.fetchApiConsoleHistoryMock).toHaveBeenLastCalledWith(1, 5);
    });

    await user.click(screen.getAllByRole("button", { name: "查看结果" })[0]);

    expect(screen.getByText((_, element) => element?.textContent === '{\n  "value": "saved-result"\n}')).toBeInTheDocument();
  });

  it("switches to tcp mode and renders tcp response details", async () => {
    serviceMocks.executeApiConsoleRequestMock.mockResolvedValueOnce({
      kind: "tcp",
      status: 200,
      statusText: "TCP Connected",
      durationMs: 16,
      ok: true,
      headers: {},
      bodyText: "",
      target: "127.0.0.1:6379"
    });

    const user = userEvent.setup();

    render(
      <AppProviders>
        <MemoryRouter>
          <ApiConsolePage />
        </MemoryRouter>
      </AppProviders>
    );

    await user.click(screen.getByText("TCP"));
    await user.type(screen.getByLabelText("主机"), "127.0.0.1");
    await user.type(screen.getByLabelText("端口"), "6379");
    await user.click(screen.getByRole("button", { name: "发送请求" }));

    await waitFor(() =>
      expect(serviceMocks.executeApiConsoleRequestMock).toHaveBeenCalledWith({
        type: "tcp",
        host: "127.0.0.1",
        port: 6379,
        timeoutMs: 10000
      })
    );

    expect(await screen.findByText("200 TCP Connected")).toBeInTheDocument();
    expect(screen.getByText("127.0.0.1:6379")).toBeInTheDocument();
    expect(screen.queryByText("Response headers")).not.toBeInTheDocument();
    expect(screen.queryByText("Response body")).not.toBeInTheDocument();
  });

  it("shows timeout errors in the active locale", async () => {
    window.localStorage.setItem("apitest.locale", "zh");
    serviceMocks.executeApiConsoleRequestMock.mockRejectedValueOnce(
      new Error("This operation was aborted")
    );

    const user = userEvent.setup();

    render(
      <AppProviders>
        <MemoryRouter>
          <ApiConsolePage />
        </MemoryRouter>
      </AppProviders>
    );

    await user.type(screen.getByLabelText("地址"), "https://example.com/slow");
    await user.click(screen.getByRole("button", { name: "发送请求" }));

    await waitFor(() => {
      expect(serviceMocks.showErrorToastMock).toHaveBeenCalledTimes(1);
    });
    expect(serviceMocks.showErrorToastMock).toHaveBeenCalledWith(
      expect.anything(),
      "请求超时"
    );
    expect(await screen.findByText("准备就绪")).toBeInTheDocument();
  });

  it("shows localized tcp connection errors in the active locale", async () => {
    window.localStorage.setItem("apitest.locale", "zh");
    serviceMocks.executeApiConsoleRequestMock.mockRejectedValueOnce(
      new Error("connect ECONNREFUSED 127.0.0.1:6379")
    );

    const user = userEvent.setup();

    render(
      <AppProviders>
        <MemoryRouter>
          <ApiConsolePage />
        </MemoryRouter>
      </AppProviders>
    );

    await user.click(screen.getByText("TCP"));
    await user.type(screen.getByLabelText("主机"), "127.0.0.1");
    await user.type(screen.getByLabelText("端口"), "6379");
    await user.click(screen.getByRole("button", { name: "发送请求" }));

    await waitFor(() => {
      expect(serviceMocks.showErrorToastMock).toHaveBeenCalledTimes(1);
    });
    expect(serviceMocks.showErrorToastMock).toHaveBeenCalledWith(
      expect.anything(),
      "连接被拒绝"
    );
    expect(await screen.findByText("准备就绪")).toBeInTheDocument();
  });

  it("limits viewer users to get and tcp tools only", async () => {
    serviceMocks.useAuthMock.mockReturnValue({
      user: {
        username: "viewer",
        role: "viewer"
      }
    });

    render(
      <AppProviders>
        <MemoryRouter>
          <ApiConsolePage />
        </MemoryRouter>
      </AppProviders>
    );

    expect(screen.getByText("GET")).toBeInTheDocument();
    expect(screen.queryByText("POST")).not.toBeInTheDocument();
    expect(screen.queryByText("PUT")).not.toBeInTheDocument();
    expect(screen.queryByText("PATCH")).not.toBeInTheDocument();
    expect(screen.queryByText("DELETE")).not.toBeInTheDocument();
    expect(screen.getByText("TCP")).toBeInTheDocument();
  });
});
