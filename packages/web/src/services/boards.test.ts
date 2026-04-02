import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchBoardDetail, fetchBoardItemDetail, fetchBoards, fetchBoardSummaries } from "./boards";

describe("board services", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("uses a longer timeout when reading board resources", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () =>
      new Response(JSON.stringify([]), {
        status: 200,
        headers: {
          "Content-Type": "application/json"
        }
      })
    );

    await fetchBoards();
    await fetchBoardSummaries();
    await fetchBoardDetail("board-1");
    await fetchBoardItemDetail("board-1", "item-1");

    for (const call of vi.mocked(globalThis.fetch).mock.calls) {
      expect(call[1]).toEqual(
        expect.objectContaining({
          timeoutMs: 10000
        })
      );
    }
  });
});
