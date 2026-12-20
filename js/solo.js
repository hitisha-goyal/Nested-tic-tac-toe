import { UltimateGame } from "./engine.js";
import { renderBoard, statusText } from "./board-ui.js";

const game = new UltimateGame();
const metaEl = document.getElementById("meta-board");
const turnLabel = document.getElementById("turn-label");
const constraintLabel = document.getElementById("constraint-label");
const resultEl = document.getElementById("result");
const newGameBtn = document.getElementById("new-game");

function render() {
  const { anyBoard } = renderBoard(game, metaEl, {
    interactive: true,
    myMark: null,
    onCellClick: (b, c) => {
      if (game.play(b, c)) render();
    },
  });

  const { turn, constraint } = statusText(game, anyBoard);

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
    turnLabel.textContent = turn;
    turnLabel.classList.add(game.current === "X" ? "player-x" : "player-o");
    constraintLabel.textContent = constraint;
    resultEl.hidden = true;
  }
}

newGameBtn.addEventListener("click", () => {
  game.reset();
  render();
});

render();