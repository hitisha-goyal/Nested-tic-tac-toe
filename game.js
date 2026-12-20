const LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

function emptyBoards() {
  return Array.from({ length: 9 }, () => Array(9).fill(null));
}

function boardWinner(cells) {
  for (const [a, b, c] of LINES) {
    if (cells[a] && cells[a] === cells[b] && cells[b] === cells[c]) {
      return cells[a];
    }
  }
  if (cells.every((c) => c !== null)) return "draw";
  return null;
}

function metaWinner(boardResults) {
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

function boardFull(cells) {
  return cells.every((c) => c !== null);
}

function boardPlayable(cells, result) {
  return result === null && !boardFull(cells);
}

class UltimateGame {
  constructor() {
    this.reset();
  }

  reset() {
    this.boards = emptyBoards();
    this.boardResults = Array(9).fill(null);
    this.current = "X";
    this.requiredBoard = null;
    this.winner = null;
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

    if (!this.boardResults[boardIndex]) {
      this.boardResults[boardIndex] = boardWinner(this.boards[boardIndex]);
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

const game = new UltimateGame();
const metaEl = document.getElementById("meta-board");
const turnLabel = document.getElementById("turn-label");
const constraintLabel = document.getElementById("constraint-label");
const resultEl = document.getElementById("result");
const newGameBtn = document.getElementById("new-game");

function boardLabel(i) {
  return `Mini-board ${i + 1}, row ${Math.floor(i / 3) + 1} column ${(i % 3) + 1}`;
}

function render() {
  const legal = new Set(game.legalBoards());
  metaEl.innerHTML = "";

  for (let b = 0; b < 9; b++) {
    const mini = document.createElement("div");
    mini.className = "mini-board";
    mini.setAttribute("role", "group");
    mini.setAttribute("aria-label", boardLabel(b));

    const res = game.boardResults[b];
    if (res === "X") mini.classList.add("won-x");
    else if (res === "O") mini.classList.add("won-o");
    else if (res === "draw") mini.classList.add("drawn");
    if (legal.has(b)) mini.classList.add("active");

    for (let c = 0; c < 9; c++) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cell";
      btn.dataset.board = String(b);
      btn.dataset.cell = String(c);

      const val = game.boards[b][c];
      if (val === "X") {
        btn.textContent = "X";
        btn.classList.add("taken", "taken-x");
        btn.disabled = true;
        btn.setAttribute("aria-label", `X at cell ${c + 1}`);
      } else if (val === "O") {
        btn.textContent = "O";
        btn.classList.add("taken", "taken-o");
        btn.disabled = true;
        btn.setAttribute("aria-label", `O at cell ${c + 1}`);
      } else {
        btn.textContent = "";
        btn.setAttribute("aria-label", `Empty cell ${c + 1}`);
        const playable = game.canPlay(b, c);
        if (playable) btn.classList.add("legal");
        else btn.disabled = true;
      }

      btn.addEventListener("click", () => {
        if (game.play(b, c)) render();
      });

      mini.appendChild(btn);
    }
    metaEl.appendChild(mini);
  }

  turnLabel.classList.remove("player-x", "player-o");
  if (game.winner === "draw") {
    turnLabel.textContent = "Draw";
    constraintLabel.textContent = "";
    resultEl.hidden = false;
    resultEl.className = "result draw";
    resultEl.textContent = "It's a draw on the meta board.";
  } else if (game.winner) {
    turnLabel.textContent = "Game over";
    constraintLabel.textContent = "";
    resultEl.hidden = false;
    resultEl.className = `result win-${game.winner.toLowerCase()}`;
    resultEl.textContent = `${game.winner} wins!`;
    turnLabel.classList.add(game.winner === "X" ? "player-x" : "player-o");
  } else {
    turnLabel.textContent = `${game.current}'s turn`;
    turnLabel.classList.add(game.current === "X" ? "player-x" : "player-o");
    resultEl.hidden = true;

    const legalBoards = game.legalBoards();
    if (legalBoards.length === 1 && game.requiredBoard === legalBoards[0]) {
      constraintLabel.textContent = `Must play in mini-board ${legalBoards[0] + 1}`;
    } else if (legalBoards.length === 9) {
      constraintLabel.textContent = "Play anywhere";
    } else {
      constraintLabel.textContent = "Play on any highlighted board";
    }
  }
}

newGameBtn.addEventListener("click", () => {
  game.reset();
  render();
});

render();