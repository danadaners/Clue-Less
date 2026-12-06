/**
 * Client entry point.
 */
import { CLIENT, PRIVATE, PUBLIC } from "../shared/messages.js";

const socket = io();

/** UI elements */
const $ = (id) => document.getElementById(id);

const createBtn = $("create-btn");
const joinBtn = $("join-btn");
const joinPanel = $("join-panel");
const joinSubmitBtn = $("join-submit-btn");
const nameInput = $("display-name");
const gameIdInput = $("game-id");
const homeError = $("home-error");
const lobbyView = $("lobby-view");
const lobbyGameId = $("lobby-game-id");
const playerList = $("player-list");
const privateMessageDialog = $("dialog-box")

// Character selection
const characterPicker = $("character-picker");
const characterButtons = $("character-buttons");
const characterError = $("character-error");

const CHARACTER_NAMES = {
  miss_scarlet: "Miss Scarlet",
  colonel_mustard: "Colonel Mustard",
  mrs_white: "Mrs. White",
  mr_green: "Mr. Green",
  mrs_peacock: "Mrs. Peacock",
  professor_plum: "Professor Plum",
};

// Start game (host only) and the placeholder game screen
const lobbyActions = $("lobby-actions");
const startBtn = $("start-btn");
const startHint = $("start-hint");
const homeView = $("home-view");
const nameField = document.querySelector(".name-field");
const boards = document.querySelector(".boards");
const gameView = $("game-view");
const turnStatus = $("turn-status");
const turnActions = $("turn-actions");
const moveActions = $("move-actions");
const endTurnBtn = $("end-turn-btn");
const gameActionError = $("game-action-error");
const positionList = $("position-list");

// Suggestion fields
const suggestPanel = $("suggest-panel");
const suggestBtn = $("suggest-btn");
const disproofOverlay = $("disproof-overlay");
const disproofSubmit = $("disproof-submit");

// Accusation and game over
const accusePanel = $("accuse-panel");
const accuseBtn = $("accuse-btn");
const gameResult = $("game-result");
const eliminationNote = $("elimination-note");

const WEAPON_IDS = ["knife", "candlestick", "revolver", "rope", "lead_pipe", "wrench"];
const ROOM_IDS = [
  "study", "hall", "lounge", "library", "billiard_room",
  "dining_room", "conservatory", "ballroom", "kitchen",
];

const RESUME_STORAGE_KEY = "clueLess.resume";

let myPlayerId = null;
let myResumeToken = null;
let gamePlayers = [];
let activePlayerId = null;
let turnPhase = null;
let stateVersion = 0;
let eliminatedPlayerIds = [];
let gameOver = false;
let gamePaused = false;
let disconnectDeadline = null;
let pauseBannerTimer = null;

function resumeIdentityKey(gameId, displayName) {
  return `${RESUME_STORAGE_KEY}:${String(gameId || "").toUpperCase()}:${String(displayName || "")
    .trim()
    .toLowerCase()}`;
}

/**
 * sessionStorage = same-tab refresh.
 * localStorage keyed by gameId+name = rejoin from the home list without
 * colliding with other solo-test tabs (different names).
 */
function saveResumeSession({ gameId, playerId, resumeToken, displayName }) {
  if (!resumeToken) return;
  myResumeToken = resumeToken;
  const payload = JSON.stringify({ gameId, playerId, resumeToken, displayName });
  try {
    sessionStorage.setItem(RESUME_STORAGE_KEY, payload);
  } catch {
    // private mode / quota
  }
  try {
    if (gameId && displayName) {
      localStorage.setItem(resumeIdentityKey(gameId, displayName), payload);
    }
    localStorage.removeItem(RESUME_STORAGE_KEY);
  } catch {
    // ignore
  }
}

function loadResumeSession() {
  try {
    const raw = sessionStorage.getItem(RESUME_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.resumeToken) return null;
    return parsed;
  } catch {
    return null;
  }
}

function loadResumeForGame(gameId, displayName) {
  try {
    const raw = localStorage.getItem(resumeIdentityKey(gameId, displayName));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.resumeToken) return null;
    if (String(parsed.gameId || "").toUpperCase() !== String(gameId || "").toUpperCase()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function clearResumeSession(gameId, displayName) {
  const saved = loadResumeSession();
  const idGame = gameId || saved?.gameId;
  const idName = displayName || saved?.displayName;
  myResumeToken = null;
  try {
    sessionStorage.removeItem(RESUME_STORAGE_KEY);
  } catch {
    // ignore
  }
  try {
    localStorage.removeItem(RESUME_STORAGE_KEY);
    if (idGame && idName) {
      localStorage.removeItem(resumeIdentityKey(idGame, idName));
    }
  } catch {
    // ignore
  }
}

/** UC-12: reclaim a mid-game seat with the private resumeToken. */
function reconnectWithToken(token, { fromHome = false } = {}) {
  if (!token) return;
  socket.emit(CLIENT.RECONNECT_SESSION, { resumeToken: token }, (res) => {
    if (!res || !res.ok) {
      if (res?.code === "ALREADY_JOINED") return;
      if (res?.code === "SESSION_EXPIRED") {
        clearResumeSession();
        showError(
          res?.error ||
            "Your previous game session expired. You cannot rejoin a started game as a new player.",
        );
        return;
      }
      if (fromHome) {
        showError(res?.error || "Could not reconnect to that game.");
      }
      return;
    }
    myPlayerId = res.playerId;
    myResumeToken = token;
    clearError();
    console.log(`Client: reconnected to game ${res.gameId}`);
  });
}

function tryReconnectSession() {
  const saved = loadResumeSession();
  const token = saved?.resumeToken || myResumeToken;
  if (!token) return;
  reconnectWithToken(token);
}

function cardName(card) {
  if (CHARACTER_NAMES[card.id]) return CHARACTER_NAMES[card.id];
  return card.id
    .split("_")
    .map((word) => word[0].toUpperCase() + word.slice(1))
    .join(" ");
}


function showError(message) {
  homeError.textContent = message;
}

function clearError() {
  homeError.textContent = "";
}

function showLobby(gameId) {
  lobbyGameId.textContent = gameId;
  lobbyView.hidden = false;
  $("leave-lobby-btn").hidden = false;
}

/** Return home after leaving or a cancelled game. */
function returnHome(message) {
  clearResumeSession($("game-view-id")?.textContent, nameInput.value.trim());
  myPlayerId = null;
  gamePlayers = [];
  activePlayerId = null;
  turnPhase = null;
  stateVersion = 0;
  eliminatedPlayerIds = [];
  gameOver = false;
  gamePaused = false;
  disconnectDeadline = null;
  clearMoveUi();
  renderPauseBanner();
  gameView.hidden = true;
  gameResult.hidden = true;
  eliminationNote.hidden = true;
  turnStatus.textContent = "";
  positionList.replaceChildren();
  $("hand-list").replaceChildren();
  $("game-player-list").replaceChildren();
  characterPicker.hidden = true;
  lobbyActions.hidden = true;
  $("leave-lobby-btn").hidden = true;
  lobbyView.hidden = true;
  homeView.hidden = false;
  nameField.hidden = false;
  boards.hidden = false;
  if (message) {
    showError(message);
  } else {
    clearError();
  }
}

function renderPauseBanner() {
  const banner = $("pause-banner");
  if (!banner) return;
  if (!gamePaused || gameOver) {
    banner.hidden = true;
    banner.textContent = "";
    if (pauseBannerTimer) {
      clearInterval(pauseBannerTimer);
      pauseBannerTimer = null;
    }
    return;
  }
  banner.hidden = false;
  const secondsLeft = disconnectDeadline
    ? Math.max(0, Math.ceil((disconnectDeadline - Date.now()) / 1000))
    : null;
  banner.textContent =
    secondsLeft != null
      ? `Game paused — waiting for a player to reconnect (${secondsLeft}s).`
      : "Game paused — waiting for a player to reconnect.";
  if (disconnectDeadline && !pauseBannerTimer) {
    pauseBannerTimer = setInterval(renderPauseBanner, 1000);
  }
}

function leaveCurrentGame() {
  socket.emit(CLIENT.LEAVE_GAME, {}, (res) => {
    if (!res || !res.ok) {
      showError(res?.error || "Could not leave the game.");
      return;
    }
    returnHome();
  });
}

function showDialog(message)
{
  privateMessageDialog.textContent = message;
  privateMessageDialog.show();
  var millisecondsToWait = 3000;
  setTimeout(function() {
      privateMessageDialog.close();
  }, millisecondsToWait);

}

function joinGame(displayName, gameId)
{
  if (!displayName) {
    showError("Name cannot be blank.");
    return;
  }
  if (!gameId) {
    showError("Game ID is required.");
    return;
  }
  clearError();

  // Started games cannot take new seats — but the same name can reclaim.
  const saved =
    loadResumeForGame(gameId, displayName) ||
    (loadResumeSession()?.gameId?.toUpperCase() === gameId.toUpperCase()
      ? loadResumeSession()
      : null);
  if (saved?.resumeToken) {
    reconnectWithToken(saved.resumeToken, { fromHome: true });
    return;
  }

  socket.emit(CLIENT.JOIN_GAME, { displayName, gameId }, (res) => {
    if (!res || !res.ok) {
      const started =
        /already started/i.test(res?.error || "") ||
        res?.code === "GAME_IN_PROGRESS";
      showError(
        started
          ? "That game has already started. If you disconnected, use the same name you had and join again to reconnect."
          : res?.error || "Could not join the game.",
      );
      return;
    }

    myPlayerId = res.playerId;
    myResumeToken = res.resumeToken || null;
    showLobby(res.gameId);
    console.log(`Client: ${displayName} joined game ${res.gameId}`);
  });
}

function renderPlayers(players) {
  const gameRow = $("lobby-game-row");
  playerList.replaceChildren(gameRow);
  for (const player of players) {
    const li = document.createElement("li");
    let text = player.isHost ? `${player.displayName} (host)` : player.displayName;
    if (player.characterId) text += ` - ${CHARACTER_NAMES[player.characterId]}`;
    li.textContent = text;
    playerList.appendChild(li);
  }
}

/**
 * One button per character. Characters other players have taken are disabled;
 * your own choice is highlighted.
 */
function renderCharacters(players, availableCharacters) {
  const me = players.find((p) => p.id === myPlayerId);
  characterButtons.replaceChildren();
  for (const [characterId, name] of Object.entries(CHARACTER_NAMES)) {
    const button = document.createElement("button");
    const mine = me?.characterId === characterId;
    button.className = mine ? "btn btn--primary" : "btn";
    button.textContent = name;
    button.disabled = !mine && !availableCharacters.includes(characterId);
    button.addEventListener("click", () => selectCharacter(characterId));
    characterButtons.appendChild(button);
  }
  characterPicker.hidden = false;
}

function selectCharacter(characterId) {
  characterError.textContent = "";
  socket.emit(CLIENT.SELECT_CHARACTER, { characterId }, (res) => {
    if (!res || !res.ok) {
      characterError.textContent = res?.error || "Could not select that character.";
      return;
    }
    console.log(`Client: selected ${CHARACTER_NAMES[res.characterId]}`);
  });
}

/** Only the host sees Start Game; it's enabled once the server says the lobby is ready. */
function renderStartButton(players, canStart) {
  const me = players.find((p) => p.id === myPlayerId);
  if (!me?.isHost) {
    lobbyActions.hidden = true;
    return;
  }
  lobbyActions.hidden = false;
  startBtn.disabled = !canStart;
  startHint.textContent = canStart ? "" : "Waiting for 3-6 players to choose characters.";
}

startBtn.addEventListener("click", () => {
  socket.emit(CLIENT.START_GAME, {}, (res) => {
    if (!res || !res.ok) {
      startHint.textContent = res?.error || "Could not start the game.";
    }
  });
});

/** Placeholder game screen: hides the home and lobby, shows the game view. */
function showGameScreen(gameId, players) {
  homeView.hidden = true;
  nameField.hidden = true;
  boards.hidden = true;
  $("game-view-id").textContent = gameId;
  gamePlayers = players;
  renderGamePlayers(players);
  gameView.hidden = false;
}

function renderGamePlayers(players) {
  const list = $("game-player-list");
  list.replaceChildren();
  for (const player of players) {
    const li = document.createElement("li");
    const you = player.id === myPlayerId ? " (you)" : "";
    const active = !gameOver && !gamePaused && player.id === activePlayerId ? " — active" : "";
    const out = eliminatedPlayerIds.includes(player.id) ? " (eliminated)" : "";
    const offline = player.connected === false ? " — reconnecting…" : "";
    li.textContent = `${CHARACTER_NAMES[player.characterId]} - ${player.displayName}${you}${active}${out}${offline}`;
    if (player.connected === false) li.classList.add("player--offline");
    list.appendChild(li);
  }
}

function locationLabel(locationId) {
  if (!locationId) return "(unknown)";
  if (locationId.startsWith("room:")) {
    const id = locationId.slice(5);
    return id.split("_").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
  }
  if (locationId.startsWith("hallway:")) {
    const parts = locationId.split(":");
    const a = parts[1].split("_").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
    const b = parts[2].split("_").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
    return `Hallway (${a}–${b})`;
  }
  return locationId;
}

function renderPositions(characterPositions) {
  positionList.replaceChildren();
  for (const { characterId, locationId } of characterPositions || []) {
    const li = document.createElement("li");
    li.textContent = `${CHARACTER_NAMES[characterId] || characterId}: ${locationLabel(locationId)}`;
    positionList.appendChild(li);
  }
}

function playerLabel(playerId) {
  const player = gamePlayers.find((p) => p.id === playerId);
  if (!player) return "another player";
  return CHARACTER_NAMES[player.characterId] || player.displayName;
}

function renderTurnStatus() {
  if (gameOver || !activePlayerId) {
    turnStatus.textContent = "";
    return;
  }
  if (gamePaused) {
    turnStatus.textContent = "Game paused";
    return;
  }
  const mine = activePlayerId === myPlayerId;
  const who = mine ? "Your turn" : `${playerLabel(activePlayerId)}'s turn`;
  turnStatus.textContent = `${who} (${turnPhase || "—"})`;
}

function clearMoveUi() {
  moveActions.replaceChildren();
  endTurnBtn.hidden = true;
  accusePanel.hidden = true;
  suggestPanel.hidden = true;
  turnActions.hidden = true;
  gameActionError.textContent = "";
}

function renderMoveUi({ legalMoves = [], canEndTurn = false, canSuggest = false } = {}) {
  const mine = activePlayerId === myPlayerId;
  if (!mine || gameOver || gamePaused) {
    clearMoveUi();
    return;
  }

  turnActions.hidden = false;
  gameActionError.textContent = "";
  moveActions.replaceChildren();

  for (const move of legalMoves) {
    const button = document.createElement("button");
    button.className = "btn";
    if (move.moveType === "stay") {
      button.textContent = "Stay in room";
    } else if (move.moveType === "secret_passage") {
      button.textContent = `Secret passage → ${locationLabel(move.destinationId)}`;
    } else {
      button.textContent = `Move to ${locationLabel(move.destinationId)}`;
    }
    button.addEventListener("click", () => sendMove(move));
    moveActions.appendChild(button);
  }

  suggestPanel.hidden = !canSuggest;
  endTurnBtn.hidden = !canEndTurn;
  // You can accuse any time on your turn, except while waiting for a disproval
  accusePanel.hidden = turnPhase === "awaiting_disproval";
}

function fillSelect(select, ids, label) {
  select.replaceChildren(new Option(`${label}…`, ""));
  for (const id of ids) select.appendChild(new Option(cardName({ id }), id));
}

fillSelect($("accuse-suspect"), Object.keys(CHARACTER_NAMES), "Suspect");
fillSelect($("accuse-weapon"), WEAPON_IDS, "Weapon");
fillSelect($("accuse-room"), ROOM_IDS, "Room");
fillSelect($("suggest-suspect"), Object.keys(CHARACTER_NAMES), "Suspect");
fillSelect($("suggest-weapon"), WEAPON_IDS, "Weapon");


accuseBtn.addEventListener("click", () => {
  const suspectId = $("accuse-suspect").value;
  const weaponId = $("accuse-weapon").value;
  const roomId = $("accuse-room").value;
  if (!suspectId || !weaponId || !roomId) {
    gameActionError.textContent = "Choose a suspect, a weapon, and a room.";
    return;
  }
  gameActionError.textContent = "";
  socket.emit(CLIENT.MAKE_ACCUSATION, { suspectId, weaponId, roomId }, (res) => {
    if (!res || !res.ok) {
      gameActionError.textContent = res?.error || "Could not make the accusation.";
    }
  });
});

suggestBtn.addEventListener("click", () => {
  const suspectId = $("suggest-suspect").value;
  const weaponId = $("suggest-weapon").value;
  if (!suspectId || !weaponId) {
    gameActionError.textContent = "Choose a suspect and a weapon.";
    return;
  }
  gameActionError.textContent = "";
  socket.emit(CLIENT.MAKE_SUGGESTION, { suspectId, weaponId }, (res) => {
    if (!res || !res.ok) {
      gameActionError.textContent = res?.error || "Could not make the suggestion.";
    }
  });
});

disproofSubmit.addEventListener("click", () => {
  const cardId = $("disproof-select").value;
  if (!cardId)
  {
    gameActionError.textContent("Choose a card.");
    return;
  }
  gameActionError.textContent = "";

  socket.emit(CLIENT.SUBMIT_DISPROVAL, {cardId}, (res) => {
    if (!res || !res.ok)
    {
      gameActionError.textContent = res?.error || "Could not submit the disproof.";
    }
  });
  disproofOverlay.close();
  disproofSubmit.disabled = true;
})

/** "Mr. Green with the Rope in the Kitchen" */
function describeSolution({ suspectId, weaponId, roomId }) {
  return `${cardName({ id: suspectId })} with the ${cardName({ id: weaponId })} in the ${cardName({ id: roomId })}`;
}

/** Ends the game on screen: shows the result and removes every turn control. */
function showGameOver({ title, detail, win = false }) {
  gameOver = true;
  clearMoveUi();
  eliminationNote.hidden = true;
  turnStatus.textContent = "";
  $("result-title").textContent = title;
  $("result-detail").textContent = detail;
  gameResult.classList.toggle("game-result--win", win);
  gameResult.hidden = false;
  renderGamePlayers(gamePlayers);
}

function sendMove(move) {
  gameActionError.textContent = "";
  const payload = {
    moveType: move.moveType,
    expectedVersion: stateVersion,
  };
  if (move.destinationId) {
    payload.destinationId = move.destinationId;
  }
  socket.emit(CLIENT.MOVE_PLAYER, payload, (res) => {
    if (!res || !res.ok) {
      gameActionError.textContent = res?.error || "Could not move.";
      return;
    }
    console.log("Client: move accepted", res);
  });
}

endTurnBtn.addEventListener("click", () => {
  gameActionError.textContent = "";
  socket.emit(CLIENT.END_TURN, { expectedVersion: stateVersion }, (res) => {
    if (!res || !res.ok) {
      gameActionError.textContent = res?.error || "Could not end turn.";
      return;
    }
    console.log("Client: end turn accepted", res);
  });
});

function applyPublicState(payload) {
  if (payload.activePlayerId !== undefined) activePlayerId = payload.activePlayerId;
  if (payload.turnPhase !== undefined) turnPhase = payload.turnPhase;
  if (payload.stateVersion !== undefined) stateVersion = payload.stateVersion;
  if (payload.characterPositions) renderPositions(payload.characterPositions);
  if (payload.eliminatedPlayerIds) eliminatedPlayerIds = payload.eliminatedPlayerIds;
  if (payload.paused !== undefined) gamePaused = Boolean(payload.paused);
  if (payload.disconnectDeadline !== undefined) {
    disconnectDeadline = payload.disconnectDeadline;
  }
  if (Array.isArray(payload.connectedPlayerIds)) {
    const online = new Set(payload.connectedPlayerIds);
    gamePlayers = gamePlayers.map((p) => ({
      ...p,
      connected: online.has(p.id),
    }));
  }
  renderPauseBanner();
  renderTurnStatus();
  renderGamePlayers(gamePlayers);
}

/** Rebuild the game view from a private state_snapshot after reconnect. */
function applyStateSnapshot(payload) {
  gameOver = Boolean(payload.gameEnded);
  gamePaused = Boolean(payload.paused);
  disconnectDeadline = payload.disconnectDeadline ?? null;
  gamePlayers = (payload.players || []).map((p) => ({
    ...p,
    connected: p.connected !== false,
  }));
  showGameScreen(payload.gameId, gamePlayers);
  renderHand(payload.hand || []);
  applyPublicState(payload);
  if (payload.pendingDisproval) {
    openDisproofOverlay(payload.pendingDisproval);
  }
  if (!gamePaused && payload.activePlayerId === myPlayerId) {
    renderMoveUi({
      legalMoves: payload.legalMoves || [],
      canEndTurn: Boolean(payload.canEndTurn),
      canSuggest: Boolean(payload.canSuggest),
    });
  } else {
    clearMoveUi();
  }
}

function openDisproofOverlay(payload) {
  const list = $("disproof-select");
  list.replaceChildren();
  for (const card of payload.matchingCardIds || []) {
    list.add(new Option(cardName({ id: card }), card));
  }
  const suggesterId = payload.suggesterId || payload.suggestorId;
  $("disproof-text").textContent =
    `${playerLabel(suggesterId)} made the suggestion: ` +
    `${describeSolution({
      suspectId: payload.suspectId,
      weaponId: payload.weaponId,
      roomId: payload.roomId,
    })}. ` +
    "Select a card to disprove their suggestion.";
  disproofOverlay.show();
  disproofSubmit.disabled = false;
}

$("leave-lobby-btn").addEventListener("click", leaveCurrentGame);
$("leave-game-btn").addEventListener("click", leaveCurrentGame);

/** Shows this player's own cards, grouped by category. */
function renderHand(hand) {
  const order = ["suspect", "weapon", "room"];
  const sorted = [...hand].sort((a, b) => order.indexOf(a.category) - order.indexOf(b.category));
  const list = $("hand-list");
  list.replaceChildren();
  for (const card of sorted) {
    const li = document.createElement("li");
    li.className = `card card--${card.category}`;
    li.textContent = cardName(card);
    li.title = card.category;
    list.appendChild(li);
  }
}

// Create Game
createBtn.addEventListener("click", () => {
  const displayName = nameInput.value.trim();
  if (!displayName) {
    showError("Name cannot be blank.");
    return;
  }
  clearError();
  socket.emit(CLIENT.CREATE_GAME, { displayName }, (res) => {
    if (!res || !res.ok) {
      showError(res?.error || "Could not create the game.");
      return;
    }

    myPlayerId = res.playerId;
    myResumeToken = res.resumeToken || null;
    showLobby(res.gameId);
    console.log(`Client: Game ${res.gameId} created by ${res.displayName}`);
  });
});

joinBtn.addEventListener("click", () => {
  joinPanel.classList.toggle("is-open");
});

joinSubmitBtn.addEventListener("click", () => {
  const displayName = nameInput.value.trim();
  const gameId = gameIdInput.value.trim().toUpperCase();
  joinGame(displayName, gameId);
});

socket.on("gameList", (games) => {
  const list = $("game-list");
  list.innerHTML = "";

  if (games.length === 0) {
    list.innerHTML = '<li class="muted">No games yet.</li>';
    return;
  }

  for (const { gameId, host } of games) {
    const li = document.createElement("li");
    const name = document.createElement("span");
    name.textContent = `${host}'s game`;
    const id = document.createElement("span");
    id.className = "game-code";
    id.textContent = gameId;
    li.append(name, id);
    li.addEventListener("click", () => {
      const displayName = nameInput.value.trim();
      joinGame(displayName, id.textContent);
    });
    list.appendChild(li);
  }
});

socket.on(PUBLIC.LOBBY_UPDATE, ({ gameId, players, availableCharacters, canStart }) => {
  showLobby(gameId);
  renderPlayers(players);
  renderCharacters(players, availableCharacters);
  renderStartButton(players, canStart);
});

socket.on(PRIVATE.GAME_STARTED, (payload) => {
  console.log(`Client: game ${payload.gameId} started`, payload);
  $("leave-lobby-btn").hidden = true;
  if (myResumeToken) {
    const me = payload.players?.find((p) => p.id === myPlayerId);
    saveResumeSession({
      gameId: payload.gameId,
      playerId: myPlayerId,
      resumeToken: myResumeToken,
      displayName: me?.displayName || nameInput.value.trim(),
    });
  }
  showGameScreen(payload.gameId, payload.players);
  renderHand(payload.hand);
  applyPublicState(payload);
  clearMoveUi();
});

socket.on(PUBLIC.GAME_CANCELLED_DISCONNECT, ({ displayName, reason }) => {
  const why = reason === "disconnected" ? "disconnected" : "left";
  returnHome(
    `Game cancelled because ${displayName || "a player"} ${why}.`,
  );
});

socket.on(PUBLIC.GAME_STATE_UPDATE, (payload) => {
  console.log("Client: game_state_update", payload);
  applyPublicState(payload);
  if (payload.activePlayerId !== myPlayerId || gamePaused) {
    clearMoveUi();
  }
});

// A wrong accusation: that player is out; the game goes on
socket.on(PUBLIC.ACCUSATION_RESULT, ({ playerId, suspectId, weaponId, roomId }) => {
  const who = playerId === myPlayerId ? "You" : playerLabel(playerId);
  console.log(`Client: ${who} accused ${describeSolution({ suspectId, weaponId, roomId })} and was wrong`);
  if (!eliminatedPlayerIds.includes(playerId)) eliminatedPlayerIds.push(playerId);
  if (playerId === myPlayerId) {
    eliminationNote.hidden = false;
    clearMoveUi();
  }
  renderGamePlayers(gamePlayers);
});

// Win: a correct accusation
socket.on(PUBLIC.GAME_WON, ({ winnerId, solution }) => {
  clearResumeSession($("game-view-id")?.textContent, nameInput.value.trim());
  const youWon = winnerId === myPlayerId;
  showGameOver({
    title: youWon ? "You win!" : `${playerLabel(winnerId)} wins!`,
    detail: `It was ${describeSolution(solution)}.`,
    win: youWon,
  });
});

// Loss for everyone: all players accused wrong
socket.on(PUBLIC.GAME_ENDED_NO_WINNER, ({ solution }) => {
  clearResumeSession($("game-view-id")?.textContent, nameInput.value.trim());
  showGameOver({
    title: "Game over: no one solved the case",
    detail: `It was ${describeSolution(solution)}.`,
  });
});

socket.on(PRIVATE.PLAYER_VIEW_UPDATE, (payload) => {
  console.log("Client: player_view_update", payload);
  applyPublicState(payload);
  renderMoveUi({
    legalMoves: payload.legalMoves || [],
    canEndTurn: Boolean(payload.canEndTurn),
    canSuggest: Boolean(payload.canSuggest)
  });
});

socket.on(PRIVATE.DISPROVAL_REQUEST, (payload) => {
  console.log("Client: disproval_request", payload);
  openDisproofOverlay(payload);
});

socket.on(PRIVATE.RECONNECT_SUCCESS, (payload) => {
  console.log("Client: reconnect_success", payload);
  clearError();
  const saved = loadResumeSession();
  if (saved?.resumeToken) {
    saveResumeSession({
      gameId: payload.gameId || saved.gameId,
      playerId: payload.playerId || saved.playerId,
      resumeToken: saved.resumeToken,
      displayName: saved.displayName,
    });
  }
});

socket.on(PRIVATE.STATE_SNAPSHOT, (payload) => {
  console.log("Client: state_snapshot", payload);
  $("leave-lobby-btn").hidden = true;
  applyStateSnapshot(payload);
});

socket.on(PUBLIC.PLAYER_DISCONNECTED, ({ displayName, reconnectDeadline }) => {
  gamePaused = true;
  if (reconnectDeadline) disconnectDeadline = reconnectDeadline;
  renderPauseBanner();
  clearMoveUi();
  renderGamePlayers(gamePlayers);
  console.log(`Client: ${displayName || "A player"} disconnected — game paused.`);
});

socket.on(PUBLIC.PLAYER_RECONNECTED, ({ playerId, displayName, paused }) => {
  gamePaused = Boolean(paused);
  if (!paused) disconnectDeadline = null;
  gamePlayers = gamePlayers.map((p) =>
    p.id === playerId ? { ...p, connected: true } : p,
  );
  renderPauseBanner();
  renderGamePlayers(gamePlayers);
  console.log(`Client: ${displayName || playerLabel(playerId)} reconnected.`);
});

socket.on("connect", () => {
  tryReconnectSession();
});

if (socket.connected) {
  tryReconnectSession();
}

socket.on(PRIVATE.DISPROVAL_RESULT, (payload) =>
{
  console.log("Client: disproval_result", payload);
  showDialog("Your suggestion has been disproven by " + playerLabel(payload.disproverId) + " with their card '" + cardName(payload.card) + "'");
});

socket.on(PRIVATE.MESSAGE, ({message}) => {
  console.log(message)
  showDialog(message);
})
