import type {
  AddBoardItemInput,
  BoardDefinition,
  BoardDetail,
  BoardItemDetail,
  BoardItemDefinition,
  BoardSummary,
  CreateBoardInput
} from "../types/boards";
import { requestJson } from "./http";

const BOARD_READ_TIMEOUT_MS = 10000;

export async function fetchBoards() {
  return requestJson<BoardDefinition[]>("/api/boards", {
    timeoutMs: BOARD_READ_TIMEOUT_MS
  });
}

export async function fetchBoardSummaries() {
  return requestJson<BoardSummary[]>("/api/boards/summary", {
    timeoutMs: BOARD_READ_TIMEOUT_MS
  });
}

export async function createBoard(payload: CreateBoardInput) {
  return requestJson<BoardDefinition>("/api/boards", {
    method: "POST",
    body: JSON.stringify(payload)
  });
}

export async function updateBoard(id: string, payload: CreateBoardInput) {
  return requestJson<BoardDefinition>(`/api/boards/${id}`, {
    method: "PUT",
    body: JSON.stringify(payload)
  });
}

export async function reorderBoards(orderedIds: string[]) {
  return requestJson<BoardDefinition[]>("/api/boards/order", {
    method: "PUT",
    body: JSON.stringify({ orderedIds })
  });
}

export async function resetBoardOrder() {
  return requestJson<BoardDefinition[]>("/api/boards/order", {
    method: "DELETE"
  });
}

export async function deleteBoard(id: string) {
  await requestJson<void>(`/api/boards/${id}`, {
    method: "DELETE"
  });
}

export async function fetchBoardDetail(id: string) {
  return requestJson<BoardDetail>(`/api/boards/${id}`, {
    timeoutMs: BOARD_READ_TIMEOUT_MS
  });
}

export async function addBoardItem(boardId: string, payload: AddBoardItemInput) {
  return requestJson<BoardItemDefinition>(`/api/boards/${boardId}/items`, {
    method: "POST",
    body: JSON.stringify(payload)
  });
}

export async function fetchBoardItemDetail(boardId: string, itemId: string) {
  return requestJson<BoardItemDetail>(`/api/boards/${boardId}/items/${itemId}`, {
    timeoutMs: BOARD_READ_TIMEOUT_MS
  });
}

export async function removeBoardItem(boardId: string, itemId: string) {
  await requestJson<void>(`/api/boards/${boardId}/items/${itemId}`, {
    method: "DELETE"
  });
}
