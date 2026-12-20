export const LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

export function emptyBoards() {
  return Array.from({ length: 9 }, () => Array(9).fill(null));
}

export function boardWinner(cells) {
  for (const [a, b, c] of LINES) {
    if (cells[a] && cells[a] === cells[b] && cells[b] === cells[c]) {
      return cells[a];
    }
  }
  if (cells.every((c) => c !== null)) return "draw";
  return null;
}

export function metaWinner(boardResults) {
  for (const [a, b, c] of LINES) {
    const va = boardResults[a];
    const vb = boardResults[b];
    const vc = boardResults[c];
    if (va && va !== "draw" && va === vb && vb === vc) return va;
  }
  const allDone = boardResults.every((r) => r !== null);
  if (allDone) return "draw";
  return null;
}

export function boardStatus(cells, stored) {
  if (stored !== null) return stored;
  return boardWinner(cells);
}

export function boardPlayable(cells, result) {
  return boardStatus(cells, result) === null;
}

export function emptyGameState() {
  return {
    boards: emptyBoards(),
    boardResults: Array(9).fill(null),
    current: "X",
    requiredBoard: null,
    winner: null,
  };
}

export class UltimateGame {
  constructor() {
    this.reset();
  }

  reset() {
    Object.assign(this, emptyGameState());
  }

  loadState(state) {
    this.boards = state.boards.map((row) => row.slice());
    this.boardResults = state.boardResults.slice();
    this.current = state.current;
    this.requiredBoard = state.requiredBoard;
    this.winner = state.winner;
  }

  toState() {
    return {
      boards: this.boards.map((row) => row.slice()),
      boardResults: this.boardResults.slice(),
      current: this.current,
      requiredBoard: this.requiredBoard,
      winner: this.winner,
    };
  }

  static fromState(state) {
    const g = new UltimateGame();
    g.loadState(state);
    return g;
  }

  legalBoards() {
    if (this.winner) return [];
    if (this.requiredBoard !== null) {
      const idx = this.requiredBoard;
      if (boardPlayable(this.boards[idx], this.boardResults[idx])) {
        return [idx];
      }
    }
    return this.boards
      .map((_, i) => i)
      .filter((i) => boardPlayable(this.boards[i], this.boardResults[i]));
  }

  canPlay(boardIndex, cellIndex) {
    if (this.winner) return false;
    if (!this.legalBoards().includes(boardIndex)) return false;
    return this.boards[boardIndex][cellIndex] === null;
  }

  play(boardIndex, cellIndex) {
    if (!this.canPlay(boardIndex, cellIndex)) return false;

    const player = this.current;
    this.boards[boardIndex][cellIndex] = player;

    const miniOutcome = boardWinner(this.boards[boardIndex]);
    if (miniOutcome !== null) {
      this.boardResults[boardIndex] = miniOutcome;
    }

    this.winner = metaWinner(this.boardResults);

    const nextRequired = cellIndex;
    const nextPlayable = boardPlayable(
      this.boards[nextRequired],
      this.boardResults[nextRequired]
    );
    this.requiredBoard = this.winner ? null : nextPlayable ? nextRequired : null;

    if (!this.winner) {
      this.current = player === "X" ? "O" : "X";
    }
    return true;
  }
}