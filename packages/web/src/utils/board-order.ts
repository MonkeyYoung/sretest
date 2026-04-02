import type { BoardDefinition } from "../types/boards";

export function moveBoard<T extends { id: string }>(boards: T[], activeId: string, overId: string) {
  if (activeId === overId) {
    return boards;
  }

  const activeIndex = boards.findIndex((board) => board.id === activeId);
  const overIndex = boards.findIndex((board) => board.id === overId);

  if (activeIndex === -1 || overIndex === -1) {
    return boards;
  }

  const nextBoards = [...boards];
  const [movedBoard] = nextBoards.splice(activeIndex, 1);
  nextBoards.splice(overIndex, 0, movedBoard);
  return nextBoards;
}

export function orderedBoardIds(boards: Array<Pick<BoardDefinition, "id">>) {
  return boards.map((board) => board.id);
}
