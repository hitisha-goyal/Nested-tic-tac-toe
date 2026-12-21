import { supabase, isConfigured } from "./supabase-client.js";
import { UltimateGame } from "./engine.js";
import { renderBoard, statusText } from "./board-ui.js";

const screens = {
  setup: document.getElementById("screen-setup"),
  lobby: document.getElementById("screen-lobby"),
  room: document.getElementById("screen-room"),
};

const lobbyAuth = document.getElementById("lobby-auth");
const lobbyPlay = document.getElementById("lobby-play");

const els = {
  setupMsg: document.getElementById("setup-message"),
  authError: document.getElementById("auth-error"),
  signInForm: document.getElementById("sign-in-form"),
  signUpForm: document.getElementById("sign-up-form"),
  tabSignIn: document.getElementById("tab-sign-in"),
  tabSignUp: document.getElementById("tab-sign-up"),
  userBadge: document.getElementById("user-badge"),
  signOutBtn: document.getElementById("sign-out"),
  createRoomBtn: document.getElementById("create-room"),
  joinRoomForm: document.getElementById("join-room-form"),
  joinCode: document.getElementById("join-code"),
  lobbyError: document.getElementById("lobby-error"),
  roomCodeDisplay: document.getElementById("room-code-display"),
  roomPlayers: document.getElementById("room-players"),
  roomWaiting: document.getElementById("room-waiting"),
  metaBoard: document.getElementById("meta-board"),
  turnLabel: document.getElementById("turn-label"),
  constraintLabel: document.getElementById("constraint-label"),
  resultEl: document.getElementById("result"),
  myMarkEl: document.getElementById("my-mark"),
  roomError: document.getElementById("room-error"),
  rematchBtn: document.getElementById("rematch-btn"),
  leaveRoomBtn: document.getElementById("leave-room"),
  historyBody: document.getElementById("history-body"),
  leaderboardBody: document.getElementById("leaderboard-body"),
};

let currentUser = null;
let profile = null;
let roomId = sessionStorage.getItem("roomId");
let roomCode = sessionStorage.getItem("roomCode");
let myMark = null;
let channel = null;
let localGame = new UltimateGame();
let movePending = false;

function showScreen(name) {
  Object.entries(screens).forEach(([key, el]) => {
    if (!el) return;
    const active = key === name;
    el.hidden = !active;
    el.classList.toggle("screen-active", active);
  });
}

function showSetupMessage(msg) {
  if (els.setupMsg) els.setupMsg.textContent = msg;
  showScreen("setup");
}

function setLobbySignedIn(signedIn) {
  if (lobbyAuth) lobbyAuth.hidden = signedIn;
  if (lobbyPlay) lobbyPlay.hidden = !signedIn;
}

function parseDbState(raw) {
  if (!raw) return null;
  return {
    boards: raw.boards.map((row) => row.map((c) => c)),
    boardResults: raw.boardResults.map((r) => r),
    current: raw.current,
    requiredBoard:
      raw.requiredBoard === undefined ? null : raw.requiredBoard,
    winner: raw.winner ?? null,
  };
}

async function loadProfile() {
  if (!currentUser) {
    profile = null;
    return;
  }
  const { data, error } = await supabase
    .from("profiles")
    .select("id, display_name")
    .eq("id", currentUser.id)
    .single();
  if (error) throw error;
  profile = data;
}

function renderStatus(game) {
  const { anyBoard } = renderBoard(game, els.metaBoard, {
    interactive: true,
    myMark,
    onCellClick: handleCellClick,
  });
  const { turn, constraint } = statusText(game, anyBoard);

  els.turnLabel.classList.remove("player-x", "player-o");
  if (game.winner === "draw") {
    els.turnLabel.textContent = "Draw";
    els.constraintLabel.textContent = "";
    els.resultEl.hidden = false;
    els.resultEl.className = "result draw";
    els.resultEl.textContent = "It's a draw on the meta board.";
  } else if (game.winner) {
    els.turnLabel.textContent = "Game over";
    els.constraintLabel.textContent = "";
    els.resultEl.hidden = false;
    els.resultEl.className = `result win-${game.winner.toLowerCase()}`;
    els.resultEl.textContent = `${game.winner} wins!`;
    els.turnLabel.classList.add(game.winner === "X" ? "player-x" : "player-o");
    els.rematchBtn.hidden = false;
  } else {
    els.turnLabel.textContent = turn;
    els.turnLabel.classList.add(game.current === "X" ? "player-x" : "player-o");
    els.constraintLabel.textContent = constraint;
    els.resultEl.hidden = true;
    els.rematchBtn.hidden = true;
  }

  if (myMark) {
    const mine = game.current === myMark;
    els.myMarkEl.textContent = `You are ${myMark}${mine && !game.winner ? " — your turn" : ""}`;
    els.myMarkEl.className = `my-mark player-${myMark.toLowerCase()}`;
  }
}

async function handleCellClick(board, cell) {
  if (movePending || !roomId) return;
  movePending = true;
  els.roomError.textContent = "";
  try {
    const { data, error } = await supabase.rpc("play_move", {
      p_room_id: roomId,
      p_board: board,
      p_cell: cell,
    });
    if (error) throw error;
    localGame.loadState(parseDbState(data));
    renderStatus(localGame);
    await refreshHistoryAndLeaderboard();
  } catch (e) {
    els.roomError.textContent = e.message ?? String(e);
    await syncActiveGame();
  } finally {
    movePending = false;
  }
}

async function refreshRoomMeta() {
  const { data: room, error } = await supabase
    .from("rooms")
    .select("id, room_code, status")
    .eq("id", roomId)
    .single();
  if (error) throw error;
  roomCode = room.room_code;
  sessionStorage.setItem("roomCode", roomCode);
  els.roomCodeDisplay.textContent = roomCode;

  const { data: members, error: mErr } = await supabase
    .from("room_members")
    .select("user_id, player_mark, profiles(display_name)")
    .eq("room_id", roomId)
    .order("joined_at", { ascending: true });
  if (mErr) throw mErr;

  const me = members.find((m) => m.user_id === currentUser.id);
  myMark = me?.player_mark ?? null;

  els.roomPlayers.innerHTML = members
    .map((m) => {
      const name = m.profiles?.display_name ?? "Player";
      const mark = m.player_mark ? ` (${m.player_mark})` : "";
      const you = m.user_id === currentUser.id ? " · you" : "";
      return `<li>${escapeHtml(name)}${mark}${you}</li>`;
    })
    .join("");

  els.roomWaiting.hidden = members.length >= 2;
}

async function syncActiveGame() {
  const { data: ag, error } = await supabase
    .from("active_games")
    .select("state, status, winner, player_x, player_o")
    .eq("room_id", roomId)
    .maybeSingle();
  if (error) throw error;

  if (!ag) {
    localGame.reset();
    els.metaBoard.innerHTML =
      '<p class="muted center">Waiting for both players to start…</p>';
    els.rematchBtn.hidden = true;
    return;
  }

  localGame.loadState(parseDbState(ag.state));
  if (ag.status === "finished" && ag.winner) {
    localGame.winner = ag.winner;
  }
  renderStatus(localGame);
}

async function refreshHistoryAndLeaderboard() {
  const { data: members } = await supabase
    .from("room_members")
    .select("user_id, profiles(display_name)")
    .eq("room_id", roomId);
  const nameById = Object.fromEntries(
    (members ?? []).map((m) => [m.user_id, m.profiles?.display_name ?? "Player"])
  );

  const { data: history, error: hErr } = await supabase
    .from("game_history")
    .select("finished_at, winner, move_count, player_x, player_o")
    .eq("room_id", roomId)
    .order("finished_at", { ascending: false })
    .limit(15);
  if (hErr) throw hErr;

  els.historyBody.innerHTML =
    history?.length === 0
      ? '<tr><td colspan="4" class="muted">No games yet in this room.</td></tr>'
      : history
          .map((h) => {
            const x = nameById[h.player_x] ?? "X";
            const o = nameById[h.player_o] ?? "O";
            const w =
              h.winner === "draw"
                ? "Draw"
                : h.winner === "X"
                  ? `${x} won`
                  : `${o} won`;
            const when = new Date(h.finished_at).toLocaleString();
            return `<tr><td>${escapeHtml(when)}</td><td>${escapeHtml(x)}</td><td>${escapeHtml(o)}</td><td>${escapeHtml(w)} (${h.move_count} moves)</td></tr>`;
          })
          .join("");

  const { data: board, error: lErr } = await supabase
    .from("room_leaderboard")
    .select("wins, losses, draws, user_id, profiles(display_name)")
    .eq("room_id", roomId)
    .order("wins", { ascending: false });
  if (lErr) throw lErr;

  els.leaderboardBody.innerHTML =
    board?.length === 0
      ? '<tr><td colspan="4" class="muted">Play a match to populate the leaderboard.</td></tr>'
      : board
          .map((row) => {
            const name = row.profiles?.display_name ?? "Player";
            return `<tr><td>${escapeHtml(name)}</td><td>${row.wins}</td><td>${row.losses}</td><td>${row.draws}</td></tr>`;
          })
          .join("");
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function unsubscribeRoom() {
  if (channel) {
    supabase.removeChannel(channel);
    channel = null;
  }
}

async function subscribeRoom() {
  unsubscribeRoom();
  channel = supabase
    .channel(`room:${roomId}`)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "active_games",
        filter: `room_id=eq.${roomId}`,
      },
      () => {
        syncActiveGame().catch((e) => {
          els.roomError.textContent = e.message;
        });
      }
    )
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "room_members",
        filter: `room_id=eq.${roomId}`,
      },
      () => {
        refreshRoomMeta().catch(() => {});
        syncActiveGame().catch(() => {});
      }
    )
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "game_history",
        filter: `room_id=eq.${roomId}`,
      },
      () => {
        refreshHistoryAndLeaderboard().catch(() => {});
      }
    )
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "room_leaderboard",
        filter: `room_id=eq.${roomId}`,
      },
      () => {
        refreshHistoryAndLeaderboard().catch(() => {});
      }
    )
    .subscribe();
}

async function enterRoom(id) {
  roomId = id;
  sessionStorage.setItem("roomId", roomId);
  els.roomError.textContent = "";
  showScreen("room");
  await refreshRoomMeta();
  await syncActiveGame();
  await refreshHistoryAndLeaderboard();
  subscribeRoom();
}

async function createRoom() {
  els.lobbyError.textContent = "";
  const { data, error } = await supabase.rpc("create_room");
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  roomCode = row.room_code;
  sessionStorage.setItem("roomCode", roomCode);
  await enterRoom(row.room_id);
}

async function joinRoom(code) {
  els.lobbyError.textContent = "";
  const { data, error } = await supabase.rpc("join_room", {
    p_room_code: code.trim(),
  });
  if (error) throw error;
  await enterRoom(data);
}

function leaveRoom() {
  unsubscribeRoom();
  roomId = null;
  sessionStorage.removeItem("roomId");
  sessionStorage.removeItem("roomCode");
  showScreen("lobby");
}

async function rematch() {
  els.roomError.textContent = "";
  try {
    const { error } = await supabase.rpc("request_rematch", {
      p_room_id: roomId,
    });
    if (error) throw error;
    await syncActiveGame();
  } catch (e) {
    els.roomError.textContent = e.message ?? String(e);
  }
}

function setupAuthTabs() {
  els.tabSignIn?.addEventListener("click", () => {
    els.signInForm.hidden = false;
    els.signUpForm.hidden = true;
    els.tabSignIn.classList.add("active");
    els.tabSignUp.classList.remove("active");
  });
  els.tabSignUp?.addEventListener("click", () => {
    els.signInForm.hidden = true;
    els.signUpForm.hidden = false;
    els.tabSignUp.classList.add("active");
    els.tabSignIn.classList.remove("active");
  });
}

function bindEvents() {
  setupAuthTabs();

  els.signInForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    els.authError.textContent = "";
    const fd = new FormData(e.target);
    const { error } = await supabase.auth.signInWithPassword({
      email: fd.get("email"),
      password: fd.get("password"),
    });
    if (error) els.authError.textContent = error.message;
  });

  els.signUpForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    els.authError.textContent = "";
    const fd = new FormData(e.target);
    const emailRedirectTo = `${window.location.origin}${window.location.pathname}`;
    const { error } = await supabase.auth.signUp({
      email: fd.get("email"),
      password: fd.get("password"),
      options: {
        data: { display_name: fd.get("display_name") },
        emailRedirectTo,
      },
    });
    if (error) els.authError.textContent = error.message;
    else
      els.authError.textContent =
        "Check your email to confirm signup (if confirmation is enabled), then sign in.";
  });

  els.signOutBtn?.addEventListener("click", () => supabase.auth.signOut());
  els.createRoomBtn?.addEventListener("click", () =>
    createRoom().catch((err) => {
      els.lobbyError.textContent = err.message;
    })
  );
  els.joinRoomForm?.addEventListener("submit", (e) => {
    e.preventDefault();
    joinRoom(els.joinCode.value).catch((err) => {
      els.lobbyError.textContent = err.message;
    });
  });
  els.leaveRoomBtn?.addEventListener("click", leaveRoom);
  els.rematchBtn?.addEventListener("click", rematch);
}

async function onSession(user) {
  currentUser = user;
  if (!user) {
    profile = null;
    leaveRoom();
    setLobbySignedIn(false);
    showScreen("lobby");
    return;
  }
  els.authError && (els.authError.textContent = "");
  await loadProfile();
  if (els.userBadge) {
    els.userBadge.textContent = profile?.display_name ?? user.email;
  }
  setLobbySignedIn(true);
  const savedRoom = sessionStorage.getItem("roomId");
  showScreen("lobby");
  if (savedRoom) {
    try {
      await enterRoom(savedRoom);
    } catch {
      sessionStorage.removeItem("roomId");
      showScreen("lobby");
    }
  }
}

async function init() {
  bindEvents();

  if (!isConfigured() || !supabase) {
    showSetupMessage(
      "Copy js/config.example.js to js/config.js and add your Supabase URL and anon key. See README.md for steps."
    );
    return;
  }
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (session?.user) await onSession(session.user);
  else {
    setLobbySignedIn(false);
    showScreen("lobby");
  }

  supabase.auth.onAuthStateChange((_event, session) => {
    onSession(session?.user ?? null);
  });
}

init();