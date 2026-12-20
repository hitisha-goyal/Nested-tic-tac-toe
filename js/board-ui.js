import { boardWinner } from "./engine.js";

function boardLabel(i) {
  return `Mini-board ${i + 1}, row ${Math.floor(i / 3) + 1} column ${(i % 3) + 1}`;
}

export function renderBoard(game, metaEl, hooks = {}) {
  const { onCellClick, interactive = true, myMark = null } = hooks;
  const legal = new Set(game.legalBoards());
  const anyBoard = legal.size > 1 && game.requiredBoard === null;
  metaEl.innerHTML = "";

  const isMyTurn =
    !game.winner &&
    (myMark === null ? interactive : game.current === myMark);

  for (let b = 0; b < 9; b++) {
    const mini = document.createElement("div");
    mini.className = "mini-board";
    mini.setAttribute("role", "group");
    mini.setAttribute("aria-label", boardLabel(b));

    const res = game.boardResults[b] ?? boardWinner(game.boards[b]);
    if (res === "X") mini.classList.add("won-x");
    else if (res === "O") mini.classList.add("won-o");
    else if (res === "draw") mini.classList.add("drawn");
    if (legal.has(b)) mini.classList.add("active");
    else if (!game.winner && res === null) mini.classList.add("inactive");

    for (let c = 0; c < 9; c++) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cell";
      const val = game.boards[b][c];
      if (val === "X") {
        btn.textContent = "X";
        btn.classList.add("taken", "taken-x");
        btn.disabled = true;
      } else if (val === "O") {
        btn.textContent = "O";
        btn.classList.add("taken", "taken-o");
        btn.disabled = true;
      } else {
        const playable =
          interactive && isMyTurn && game.canPlay(b, c);
        if (playable) btn.classList.add("legal");
        else btn.disabled = true;

        if (playable && onCellClick) {
          btn.addEventListener("click", () => onCellClick(b, c));
        }
      }
      mini.appendChild(btn);
    }

    if (res === "X" || res === "O") {
      const overlay = document.createElement("div");
      overlay.className = `board-overlay overlay-${res.toLowerCase()}`;
      overlay.textContent = res;
      overlay.setAttribute("aria-hidden", "true");
      mini.appendChild(overlay);
    } else if (res === "draw") {
      const overlay = document.createElement("div");
      overlay.className = "board-overlay overlay-draw";
      overlay.textContent = "═";
      overlay.setAttribute("aria-hidden", "true");
      mini.appendChild(overlay);
    }

    metaEl.appendChild(mini);
  }

  return { legal, anyBoard };
}

export function statusText(game, anyBoard) {
  const legalBoards = game.legalBoards();
  let turn = "";
  let constraint = "";

  if (game.winner === "draw") {
    turn = "Draw";
  } else if (game.winner) {
    turn = "Game over";
  } else {
    turn = `${game.current}'s turn`;
    if (legalBoards.length === 1 && game.requiredBoard === legalBoards[0]) {
      constraint = `Must play in mini-board ${legalBoards[0] + 1}`;
    } else if (anyBoard || legalBoards.length === 9) {
      constraint = "Play on any highlighted mini-board";
    } else {
      constraint = "Play on any highlighted board";
    }
  }

  return { turn, constraint };
}