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
const boardGrid = $("board-grid");
const actionLogList = $("action-log-list");
const checklistDialog = $("checklist-dialog");
const checklistBody = $("checklist-body");
const tokenStrip = $("token-strip");

// Suggestion / disproof / accusation
const openSuggestionBtn = $("open-suggestion");
const suggestDialog = $("suggest-dialog");
const suggestBtn = $("suggest-btn");
const suggestError = $("suggest-error");
const suggestRoomLabel = $("suggest-room-label");
const disproofOverlay = $("disproof-overlay");
const disproofCards = $("disproof-cards");
const disproofSubmit = $("disproof-submit");
const disproofError = $("disproof-error");
const accuseDialog = $("accuse-dialog");
const accuseConfirmDialog = $("accuse-confirm-dialog");
const openAccusationBtn = $("open-accusation");
const accuseBtn = $("accuse-btn");
const accuseError = $("accuse-error");
const accuseConfirmSummary = $("accuse-confirm-summary");
const gameResult = $("game-result");
const endGameDialog = $("end-game-dialog");
const eliminationNote = $("elimination-note");
const pauseBanner = $("pause-banner");
const pendingMoveHint = $("pending-move-hint");

const WEAPON_IDS = ["knife", "candlestick", "revolver", "rope", "lead_pipe", "wrench"];
const ROOM_IDS = [
  "study", "hall", "lounge", "library", "billiard_room",
  "dining_room", "conservatory", "ballroom", "kitchen",
];

const ROOM_CARD_ART = {
  study: "assets/board/room-study.jpg",
  hall: "assets/board/room-hall.jpg",
  lounge: "assets/board/room-lounge.jpg",
  library: "assets/board/room-library.jpg",
  billiard_room: "assets/board/room-billiard.jpg",
  dining_room: "assets/board/room-dining.jpg",
  conservatory: "assets/board/room-conservatory.jpg",
  ballroom: "assets/board/room-ballroom.jpg",
  kitchen: "assets/board/room-kitchen.jpg",
};

const WEAPON_CARD_ART = {
  knife: "assets/hud/weapons/knife.jpg",
  candlestick: "assets/hud/weapons/candlestick.jpg",
  revolver: "assets/hud/weapons/revolver.jpg",
  rope: "assets/hud/weapons/rope.jpg",
  lead_pipe: "assets/hud/weapons/lead_pipe.jpg",
  wrench: "assets/hud/weapons/wrench.jpg",
};

const RESUME_STORAGE_KEY = "clueLess.resumeSession";

/** Character ring colors + short labels for dog-mascot tokens. */
const TOKEN_STYLE = {
  miss_scarlet: { short: "Scarlet", color: "#c41e3a" },
  colonel_mustard: { short: "Mustard", color: "#c9a227" },
  mrs_white: { short: "White", color: "#c8ced8" },
  mr_green: { short: "Green", color: "#2f6b3a" },
  mrs_peacock: { short: "Peacock", color: "#3b5bdb" },
  professor_plum: { short: "Plum", color: "#6b3fa0" },
};

const DOG_TOKEN_SRC = "assets/hud/dog-token-face.png";
const CHECKLIST_MARKS = ["", "x", "dot"];
const checklistMarks = new Map();

/**
 * Contiguous 5×5 manor board. Yard cells are non-walkable green marble
 * fillers so hallways never leave empty gaps (classic Clue look).
 */
const BOARD_CELLS = [
  { kind: "room", locationId: "room:study", title: "Study", room: "study" },
  { kind: "hallway", locationId: "hallway:hall:study", axis: "h" },
  { kind: "room", locationId: "room:hall", title: "Hall", room: "hall" },
  { kind: "hallway", locationId: "hallway:hall:lounge", axis: "h" },
  { kind: "room", locationId: "room:lounge", title: "Lounge", room: "lounge" },

  { kind: "hallway", locationId: "hallway:library:study", axis: "v" },
  { kind: "yard" },
  { kind: "hallway", locationId: "hallway:billiard_room:hall", axis: "v" },
  { kind: "yard" },
  { kind: "hallway", locationId: "hallway:dining_room:lounge", axis: "v" },

  { kind: "room", locationId: "room:library", title: "Library", room: "library" },
  { kind: "hallway", locationId: "hallway:billiard_room:library", axis: "h" },
  { kind: "room", locationId: "room:billiard_room", title: "Billiard Room", room: "billiard_room" },
  { kind: "hallway", locationId: "hallway:billiard_room:dining_room", axis: "h" },
  { kind: "room", locationId: "room:dining_room", title: "Dining Room", room: "dining_room" },

  { kind: "hallway", locationId: "hallway:conservatory:library", axis: "v" },
  { kind: "yard" },
  { kind: "hallway", locationId: "hallway:ballroom:billiard_room", axis: "v" },
  { kind: "yard" },
  { kind: "hallway", locationId: "hallway:dining_room:kitchen", axis: "v" },

  { kind: "room", locationId: "room:conservatory", title: "Conservatory", room: "conservatory" },
  { kind: "hallway", locationId: "hallway:ballroom:conservatory", axis: "h" },
  { kind: "room", locationId: "room:ballroom", title: "Ballroom", room: "ballroom" },
  { kind: "hallway", locationId: "hallway:ballroom:kitchen", axis: "h" },
  { kind: "room", locationId: "room:kitchen", title: "Kitchen", room: "kitchen" },
];

/** Outer-corner secret-passage marks (Design: Study↔Kitchen, Lounge↔Conservatory). */
const SECRET_PASSAGE_CORNER = {
  "room:study": "top-left",
  "room:lounge": "top-right",
  "room:conservatory": "bottom-left",
  "room:kitchen": "bottom-right",
};

const SECRET_MARK_SRC = "assets/board/secret-passage.jpg";

let myPlayerId = null;
let myResumeToken = null;
let gamePlayers = [];
let activePlayerId = null;
let turnPhase = null;
let stateVersion = 0;
let eliminatedPlayerIds = [];
/** Player ids currently shown as disconnected on the token strip / board. */
let disconnectedPlayerIds = [];
let gameOver = false;
let gamePaused = false;
let disconnectDeadline = null;
let pauseBannerTimer = null;
let characterPositions = [];
let legalMoves = [];
let accuseSelection = { suspectId: "", weaponId: "", roomId: "" };
let suggestSelection = { suspectId: "", weaponId: "" };
/** Client-side destination choice; committed only on End Turn / Suggestion submit. */
let pendingMove = null;
let serverCanEndTurn = false;
let serverCanSuggest = false;
let disproofSelectionId = "";
/** Suppress reconnect attempts after an intentional tab-close disconnect signal. */
let intentionalUnload = false;

const OFFLINE_BADGE_SVG =
  '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
  '<path fill="currentColor" d="M12 18.7a1.7 1.7 0 1 1 0-3.4 1.7 1.7 0 0 1 0 3.4zm-4.6-6.1 1.5 1.5a4.4 4.4 0 0 1 6.2 0l1.5-1.5a6.5 6.5 0 0 0-9.2 0zm-3.1-3.1 1.5 1.5a8.8 8.8 0 0 1 12.4 0l1.5-1.5a10.9 10.9 0 0 0-15.4 0z"/>' +
  '<path fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" d="M4.2 4.2 19.8 19.8"/>' +
  "</svg>";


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
}

function showDialog(message) {
  $("dialog-box-message").textContent = message;
  if (!privateMessageDialog.open) {
    privateMessageDialog.showModal();
  }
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

  const saved =
    loadResumeForGame(gameId, displayName) ||
    (String(loadResumeSession()?.gameId || "").toUpperCase() === String(gameId).toUpperCase()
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
    if (res.resumeToken) {
      saveResumeSession({
        gameId: res.gameId,
        playerId: res.playerId,
        resumeToken: res.resumeToken,
        displayName,
      });
    }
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
  document.body.classList.add("is-playing");
  homeView.hidden = true;
  nameField.hidden = true;
  boards.hidden = true;
  $("game-view-id").textContent = gameId;
  gamePlayers = players;
  renderGamePlayers(players);
  gameView.hidden = false;
}

function renderGamePlayers(players) {
  // Token strip is the in-game player/turn HUD; no bottom text list.
  renderTokenStrip(players);
}

function resumeIdentityKey(gameId, displayName) {
  return `${RESUME_STORAGE_KEY}:${String(gameId || "").toUpperCase()}:${String(displayName || "")
    .trim()
    .toLowerCase()}`;
}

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
  } catch {
    // private mode / quota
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

function clearResumeSession({ gameId, displayName } = {}) {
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
    if (idGame && idName) {
      localStorage.removeItem(resumeIdentityKey(idGame, idName));
    }
  } catch {
    // ignore
  }
}

function reconnectWithToken(token, { fromHome = false } = {}) {
  if (!token || intentionalUnload) return;
  socket.emit(CLIENT.RECONNECT_SESSION, { resumeToken: token }, (res) => {
    if (!res || !res.ok) {
      if (res?.code === "ALREADY_JOINED") return;
      if (res?.code === "SESSION_EXPIRED") {
        clearResumeSession();
        if (fromHome) showError(res?.error || "Your previous game session expired.");
        return;
      }
      if (fromHome) showError(res?.error || "Could not reconnect to that game.");
      return;
    }
    myPlayerId = res.playerId;
    myResumeToken = token;
    clearError();
    console.log(`Client: reconnected to game ${res.gameId}`);
  });
}

function tryReconnectSession() {
  if (intentionalUnload) return;
  const saved = loadResumeSession();
  const token = saved?.resumeToken || myResumeToken;
  if (!token) return;
  reconnectWithToken(token);
}

function markPlayerDisconnected(playerId) {
  if (!playerId || disconnectedPlayerIds.includes(playerId)) return;
  disconnectedPlayerIds = [...disconnectedPlayerIds, playerId];
}

function markPlayerReconnected(playerId) {
  if (!playerId) return;
  disconnectedPlayerIds = disconnectedPlayerIds.filter((id) => id !== playerId);
}

function renderPauseBanner() {
  if (!pauseBanner) return;
  if (!gamePaused || gameOver) {
    pauseBanner.hidden = true;
    pauseBanner.textContent = "";
    if (pauseBannerTimer) {
      clearInterval(pauseBannerTimer);
      pauseBannerTimer = null;
    }
    return;
  }
  pauseBanner.hidden = false;
  const secondsLeft = disconnectDeadline
    ? Math.max(0, Math.ceil((disconnectDeadline - Date.now()) / 1000))
    : null;
  if (secondsLeft === 0) {
    pauseBanner.textContent =
      "Reconnect window expired — cancelling the game…";
  } else if (secondsLeft != null) {
    pauseBanner.textContent =
      `Game paused — waiting for a player to reconnect (${secondsLeft}s).`;
  } else {
    pauseBanner.textContent = "Game paused — waiting for a player to reconnect.";
  }
  if (disconnectDeadline && !pauseBannerTimer) {
    pauseBannerTimer = setInterval(renderPauseBanner, 1000);
  }
}

/** Return home after leaving or a cancelled game. */
function returnHome(message) {
  clearResumeSession({
    gameId: $("game-view-id")?.textContent,
    displayName: nameInput.value.trim(),
  });
  myPlayerId = null;
  myResumeToken = null;
  gamePlayers = [];
  activePlayerId = null;
  turnPhase = null;
  stateVersion = 0;
  eliminatedPlayerIds = [];
  disconnectedPlayerIds = [];
  gameOver = false;
  gamePaused = false;
  disconnectDeadline = null;
  characterPositions = [];
  legalMoves = [];
  clearMoveUi();
  renderPauseBanner();
  document.body.classList.remove("is-playing");
  gameView.hidden = true;
  gameResult.hidden = true;
  if (endGameDialog.open) endGameDialog.close();
  eliminationNote.hidden = true;
  turnStatus.textContent = "";
  lobbyView.hidden = true;
  homeView.hidden = false;
  if (nameField) nameField.hidden = false;
  if (boards) boards.hidden = false;
  if (message) showError(message);
  else clearError();
}

/** Force a clean socket close on tab close so the server emits PLAYER_DISCONNECTED promptly. */
function signalTabClosing() {
  if (!myPlayerId || gameView.hidden || gameOver) return;
  intentionalUnload = true;
  try {
    socket.io.opts.reconnection = false;
  } catch {
    // ignore
  }
  try {
    socket.disconnect();
  } catch {
    // ignore
  }
}

window.addEventListener("pagehide", (event) => {
  if (event.persisted) return;
  signalTabClosing();
});
window.addEventListener("beforeunload", () => {
  signalTabClosing();
});

function createOfflineOverlay() {
  const overlay = document.createElement("span");
  overlay.className = "token__offline";
  overlay.title = "Disconnected";
  overlay.setAttribute("aria-label", "Disconnected");
  const badge = document.createElement("span");
  badge.className = "token__offline-badge";
  badge.innerHTML = OFFLINE_BADGE_SVG;
  overlay.appendChild(badge);
  return overlay;
}

function createDogToken(characterId, { title, offline = false } = {}) {
  const style = TOKEN_STYLE[characterId] || { short: "?", color: "#444" };
  const token = document.createElement("span");
  token.className = "token";
  token.style.setProperty("--token-color", style.color);
  token.title = title || CHARACTER_NAMES[characterId] || characterId;
  const face = document.createElement("img");
  face.className = "token__face";
  face.src = DOG_TOKEN_SRC;
  face.alt = "";
  face.setAttribute("aria-hidden", "true");
  token.appendChild(face);
  if (offline) {
    token.classList.add("token--offline");
    token.appendChild(createOfflineOverlay());
    token.title = `${token.title} (disconnected)`;
  }
  return token;
}

function renderTokenStrip(players = gamePlayers) {
  if (!tokenStrip) return;
  tokenStrip.replaceChildren();
  const list = players?.length
    ? players
    : Object.keys(CHARACTER_NAMES).map((characterId, index) => ({
        id: `preview-${characterId}`,
        characterId,
        displayName: CHARACTER_NAMES[characterId],
        previewIndex: index,
      }));

  for (const player of list) {
    const item = document.createElement("div");
    item.className = "token-strip__item";
    const isActive = !gameOver && player.id === activePlayerId;
    const isOut = eliminatedPlayerIds.includes(player.id);
    const isOffline = disconnectedPlayerIds.includes(player.id);
    if (isOut) item.classList.add("token-strip__item--out");
    else if (isOffline) item.classList.add("token-strip__item--offline");
    else if (isActive) item.classList.add("token-strip__item--active");
    else if (activePlayerId) item.classList.add("token-strip__item--dim");

    const token = createDogToken(player.characterId, {
      title: CHARACTER_NAMES[player.characterId] || player.characterId,
      offline: isOffline,
    });
    const name = document.createElement("span");
    name.className = "token-strip__name";
    name.textContent = TOKEN_STYLE[player.characterId]?.short || CHARACTER_NAMES[player.characterId] || "?";
    const meta = document.createElement("span");
    meta.className = "token-strip__meta";
    if (player.id === myPlayerId) meta.textContent = "You";
    else if (isActive) meta.textContent = "Turn";
    else if (isOut) meta.textContent = "Out";
    else meta.textContent = player.displayName || "";

    item.append(token, name, meta);
    tokenStrip.appendChild(item);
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

function renderBoard() {
  const tokensByLocation = new Map();
  for (const { characterId, locationId } of characterPositions || []) {
    if (!tokensByLocation.has(locationId)) tokensByLocation.set(locationId, []);
    tokensByLocation.get(locationId).push(characterId);
  }
  const legalByDestination = new Map(
    (legalMoves || [])
      .filter((m) => m.destinationId)
      .map((m) => [m.destinationId, m]),
  );

  boardGrid.replaceChildren();
  for (const cell of BOARD_CELLS) {
    const el = document.createElement("div");

    if (cell.kind === "yard" || cell.kind === "empty") {
      el.className = "board-cell board-cell--marble board-cell--yard";
      el.setAttribute("aria-hidden", "true");
      boardGrid.appendChild(el);
      continue;
    }

    if (cell.kind === "hallway") {
      el.className = "board-cell board-cell--marble board-cell--hallway";
      el.dataset.locationId = cell.locationId;
    } else {
      el.className = "board-cell board-cell--room";
      el.dataset.locationId = cell.locationId;
      if (cell.room) el.dataset.room = cell.room;

      const secretCorner = SECRET_PASSAGE_CORNER[cell.locationId];
      if (secretCorner) {
        const mark = document.createElement("img");
        mark.className = `secret-mark secret-mark--${secretCorner}`;
        mark.src = SECRET_MARK_SRC;
        mark.alt = "Secret passage";
        mark.title = "Secret passage";
        el.appendChild(mark);
      }

      const plaque = document.createElement("div");
      plaque.className = "room-plaque";
      plaque.textContent = cell.title;
      el.appendChild(plaque);
    }

    const tokens = document.createElement("div");
    tokens.className = "board-tokens";
    for (const characterId of tokensByLocation.get(cell.locationId) || []) {
      const owner = gamePlayers.find((p) => p.characterId === characterId);
      const offline = owner ? disconnectedPlayerIds.includes(owner.id) : false;
      const token = createDogToken(characterId, { offline });
      if (owner && !gameOver && activePlayerId && !offline) {
        if (owner.id === activePlayerId) token.classList.add("token--active-turn");
        else token.classList.add("token--waiting");
      }
      tokens.appendChild(token);
    }
    el.appendChild(tokens);

    const move = legalByDestination.get(cell.locationId);
    if (move && !gameOver) {
      el.classList.add("board-cell--legal");
      if (move.moveType === "secret_passage") {
        el.classList.add("board-cell--secret-legal");
      }
      const selected =
        pendingMove &&
        pendingMove.moveType === move.moveType &&
        pendingMove.destinationId === move.destinationId;
      if (selected) el.classList.add("board-cell--selected");
      el.tabIndex = 0;
      el.title = gamePaused
        ? `Legal move to ${locationLabel(cell.locationId)} (game paused)`
        : move.moveType === "secret_passage"
          ? `Select secret passage to ${locationLabel(cell.locationId)}`
          : `Select ${locationLabel(cell.locationId)} (locks in on End Turn)`;
      if (!gamePaused) {
        el.addEventListener("click", (event) => {
          event.preventDefault();
          selectPendingMove(move);
        });
        el.addEventListener("keydown", (event) => {
          if (event.key !== "Enter" && event.key !== " ") return;
          event.preventDefault();
          selectPendingMove(move);
        });
      }
    }

    boardGrid.appendChild(el);
  }
}

/** Graphics preview: show the board with starting tokens without a live game. */
function showBoardPreview() {
  const params = new URLSearchParams(window.location.search);
  const previewBoard = params.get("previewBoard") === "1";
  const previewHud = params.get("previewHud") === "1";
  const previewChecklist = params.get("previewChecklist") === "1";
  const previewAccuse = params.get("previewAccuse") === "1";
  const previewMoves = params.get("previewMoves") === "1";
  if (!previewBoard && !previewHud && !previewChecklist && !previewAccuse && !previewMoves) return;

  document.body.classList.add("is-playing");
  homeView.hidden = true;
  nameField.hidden = true;
  boards.hidden = true;
  lobbyView.hidden = true;
  gameView.hidden = false;
  $("game-view-id").textContent =
    previewHud || previewAccuse || previewChecklist || previewMoves ? "hud-preview" : "preview";
  myPlayerId = "preview-miss_scarlet";
  activePlayerId = "preview-miss_scarlet";
  gamePlayers = Object.keys(CHARACTER_NAMES).map((characterId) => ({
    id: `preview-${characterId}`,
    characterId,
    displayName: CHARACTER_NAMES[characterId],
  }));
  characterPositions = [
    { characterId: "miss_scarlet", locationId: "hallway:hall:lounge" },
    { characterId: "colonel_mustard", locationId: "hallway:dining_room:lounge" },
    { characterId: "mrs_white", locationId: "hallway:ballroom:kitchen" },
    { characterId: "mr_green", locationId: "hallway:ballroom:conservatory" },
    { characterId: "mrs_peacock", locationId: "hallway:conservatory:library" },
    { characterId: "professor_plum", locationId: "hallway:library:study" },
  ];
  legalMoves = [
    { moveType: "adjacent", destinationId: "room:hall" },
    { moveType: "adjacent", destinationId: "room:lounge" },
  ];
  eliminatedPlayerIds = ["preview-mrs_white"];
  disconnectedPlayerIds = previewMoves || previewAccuse ? [] : ["preview-mr_green"];
  // Pause + countdown for disconnect UX screenshots only.
  gamePaused = previewHud && !previewMoves && !previewAccuse && !previewChecklist;
  disconnectDeadline = gamePaused ? Date.now() + 45_000 : null;
  turnStatus.textContent = gamePaused
    ? "Game paused"
    : previewHud || previewChecklist || previewAccuse || previewMoves
      ? "HUD graphics preview — Scarlet's turn"
      : "Board graphics preview";
  buildChecklist();
  // Seed a few notepad marks so screenshots show the grid in use.
  for (const [key, mark] of [
    ["colonel_mustard:preview-miss_scarlet", "x"],
    ["knife:preview-mr_green", "dot"],
    ["dining_room:preview-professor_plum", "x"],
  ]) {
    checklistMarks.set(key, mark);
  }
  buildChecklist();
  renderGamePlayers(gamePlayers);
  renderPauseBanner();
  if (openAccusationBtn) openAccusationBtn.hidden = false;
  if (!gamePaused) renderTurnStatus();
  else renderTokenStrip(gamePlayers);
  // Legal-move highlights should still show in pause preview for brightness shots.
  renderBoard();
  renderHand([
    { id: "miss_scarlet", category: "suspect" },
    { id: "revolver", category: "weapon" },
    { id: "kitchen", category: "room" },
    { id: "rope", category: "weapon" },
    { id: "library", category: "room" },
  ]);
  if (previewChecklist) {
    checklistDialog.showModal();
  }
  if (previewAccuse) {
    openAccusationDialog();
  }
}

/**
 * Event log (Target increment): the server keeps one log per game and sends
 * each entry as event_logged; a reconnecting player gets the whole log in the
 * state snapshot. Entries are data, turned into text here.
 */
let loggedEventSeqs = new Set();
let eventEntries = []; // the entries themselves, for the end screen's per-player notes
let loadingEventLog = false; // true while a whole log is loaded at once

/** One log entry as a sentence. */
function formatEvent(e) {
  switch (e.kind) {
    case "game_started":
      return `Game started. ${playerLabel(e.activePlayerId)} goes first.`;
    case "move":
      return e.moveType === "stay"
        ? `${playerLabel(e.playerId)} stayed in the room.`
        : `${playerLabel(e.playerId)} moved to ${locationLabel(e.destinationId)}.`;
    case "turn":
      return `${playerLabel(e.playerId)} ended their turn. Now it's ${playerLabel(e.activePlayerId)}'s turn.`;
    case "suggestion":
      return `${playerLabel(e.suggesterId)} suggested ${describeSolution(e)}.`;
    case "no_disproval":
      return `No one could disprove ${playerLabel(e.suggesterId)}'s suggestion.`;
    case "disproval":
      return `${playerLabel(e.disproverId)} showed a card to ${playerLabel(e.suggesterId)}.`;
    case "card_shown":
      return `${playerLabel(e.disproverId)} showed you ${cardName({ id: e.cardId })}.`;
    case "accusation_wrong":
      return `${playerLabel(e.playerId)} accused ${describeSolution(e)} and was wrong.`;
    case "won":
      return `${playerLabel(e.playerId)} won! It was ${describeSolution(e.solution)}.`;
    case "no_winner":
      return `Game over: no one solved the case. It was ${describeSolution(e.solution)}.`;
    case "disconnect":
      return `${playerLabel(e.playerId)} disconnected. The game is paused.`;
    case "reconnect":
      return `${playerLabel(e.playerId)} reconnected.`;
    default:
      return "";
  }
}

function formatLogTime(at) {
  return new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

/** Adds one server log entry to the list (skips entries already shown). */
function appendEvent(entry) {
  if (!entry || loggedEventSeqs.has(entry.seq)) return;
  eventEntries.push(entry);
  const text = formatEvent(entry);
  if (!text) return;
  loggedEventSeqs.add(entry.seq);

  const li = document.createElement("li");
  if (entry.private) li.className = "log-private";
  const time = document.createElement("span");
  time.className = "log-time";
  time.textContent = formatLogTime(entry.at);
  const body = document.createElement("span");
  body.textContent = text;
  if (entry.private) {
    const tag = document.createElement("span");
    tag.className = "log-tag";
    tag.textContent = "only you";
    body.append(tag);
  }
  li.append(time, body);
  if (!loadingEventLog) li.classList.add("log-new");
  // Keep the newest entry in view, unless the player scrolled up to read older ones
  const atBottom =
    actionLogList.scrollHeight - actionLogList.scrollTop - actionLogList.clientHeight < 40;
  actionLogList.appendChild(li);
  if (atBottom || loadingEventLog) actionLogList.scrollTop = actionLogList.scrollHeight;
}

function resetActionLog() {
  loggedEventSeqs = new Set();
  eventEntries = [];
  actionLogList.replaceChildren();
}

/** Replaces the list with the full log, e.g. after reconnecting. */
function loadEventLog(entries = []) {
  resetActionLog();
  loadingEventLog = true;
  for (const entry of entries) appendEvent(entry);
  loadingEventLog = false;
}

function checklistColumns() {
  if (gamePlayers.length) {
    return gamePlayers.map((player) => ({
      key: player.id,
      characterId: player.characterId,
      color: TOKEN_STYLE[player.characterId]?.color || "#888",
      title: CHARACTER_NAMES[player.characterId] || player.displayName,
    }));
  }
  return Object.keys(CHARACTER_NAMES).map((characterId) => ({
    key: characterId,
    characterId,
    color: TOKEN_STYLE[characterId]?.color || "#888",
    title: CHARACTER_NAMES[characterId],
  }));
}

function markGlyph(mark) {
  if (mark === "x") return "×";
  if (mark === "dot") return "•";
  return "";
}

function syncNotepadRowStrike(row) {
  const marked = [...row.querySelectorAll(".notepad-cell")].some(
    (cell) => cell.dataset.mark === "x" || cell.dataset.mark === "dot",
  );
  row.classList.toggle("is-struck", marked);
}

function buildChecklist() {
  checklistBody.replaceChildren();
  const columns = checklistColumns();
  checklistBody.style.setProperty("--notepad-cols", String(Math.max(columns.length, 1)));

  const players = document.createElement("div");
  players.className = "notepad__players";
  const spacer = document.createElement("div");
  spacer.className = "notepad__players-spacer";
  players.appendChild(spacer);
  for (const column of columns) {
    const dot = document.createElement("span");
    dot.className = "notepad__player-dot";
    dot.style.setProperty("--token-color", column.color);
    dot.title = column.title;
    players.appendChild(dot);
  }
  checklistBody.appendChild(players);

  const sections = [
    ["Suspects", Object.keys(CHARACTER_NAMES)],
    ["Weapons", WEAPON_IDS],
    ["Rooms", ROOM_IDS],
  ];

  for (const [heading, ids] of sections) {
    const section = document.createElement("section");
    section.className = "notepad-section";
    const h4 = document.createElement("h4");
    h4.textContent = heading;
    section.appendChild(h4);

    for (const id of ids) {
      const row = document.createElement("div");
      row.className = "notepad-row";
      row.dataset.checklistId = id;
      const label = document.createElement("div");
      label.className = "notepad-label";
      label.textContent = cardName({ id });
      label.title = cardName({ id });
      row.appendChild(label);

      for (const column of columns) {
        const key = `${id}:${column.key}`;
        const cell = document.createElement("button");
        cell.type = "button";
        cell.className = "notepad-cell";
        cell.dataset.markKey = key;
        const mark = checklistMarks.get(key) || "";
        cell.dataset.mark = mark;
        cell.textContent = markGlyph(mark);
        cell.title = `${cardName({ id })} — ${column.title}`;
        cell.setAttribute("aria-label", `${cardName({ id })} mark for ${column.title}`);
        cell.addEventListener("click", () => {
          const current = checklistMarks.get(key) || "";
          const next = CHECKLIST_MARKS[(CHECKLIST_MARKS.indexOf(current) + 1) % CHECKLIST_MARKS.length];
          if (next) checklistMarks.set(key, next);
          else checklistMarks.delete(key);
          cell.dataset.mark = next;
          cell.textContent = markGlyph(next);
          syncNotepadRowStrike(row);
        });
        row.appendChild(cell);
      }
      syncNotepadRowStrike(row);
      section.appendChild(row);
    }
    checklistBody.appendChild(section);
  }
}

function playerLabel(playerId) {
  const player = gamePlayers.find((p) => p.id === playerId);
  if (!player) return "another player";
  return CHARACTER_NAMES[player.characterId] || player.displayName;
}

function renderTurnStatus() {
  if (!turnStatus) return;
  turnStatus.classList.remove("is-mine");
  if (gameOver || !activePlayerId) {
    turnStatus.textContent = "";
    renderTokenStrip(gamePlayers);
    syncActionButtons();
    return;
  }
  if (gamePaused) {
    turnStatus.textContent = "Game paused";
    renderTokenStrip(gamePlayers);
    syncActionButtons();
    return;
  }
  const mine = activePlayerId === myPlayerId;
  const who = mine ? "Your turn" : `${playerLabel(activePlayerId)}'s turn`;
  turnStatus.textContent = `${who} (${turnPhase || "—"})`;
  if (mine) turnStatus.classList.add("is-mine");
  renderTokenStrip(gamePlayers);
  syncActionButtons();
}

function pendingMoveEntersRoom() {
  if (!pendingMove) return false;
  if (pendingMove.moveType === "stay") return true;
  return String(pendingMove.destinationId || "").startsWith("room:");
}

function suggestionRoomId() {
  if (pendingMoveEntersRoom() && pendingMove.destinationId) {
    return String(pendingMove.destinationId).replace(/^room:/, "");
  }
  if (pendingMove?.moveType === "stay") {
    const me = gamePlayers.find((p) => p.id === myPlayerId);
    const pos = characterPositions.find((p) => p.characterId === me?.characterId);
    return pos?.locationId?.startsWith("room:")
      ? pos.locationId.replace(/^room:/, "")
      : null;
  }
  const me = gamePlayers.find((p) => p.id === myPlayerId);
  const pos = characterPositions.find((p) => p.characterId === me?.characterId);
  return pos?.locationId?.startsWith("room:")
    ? pos.locationId.replace(/^room:/, "")
    : null;
}

function syncActionButtons() {
  const mine = activePlayerId === myPlayerId;
  const alive = Boolean(mine) && !gameOver && !gamePaused && !eliminatedPlayerIds.includes(myPlayerId);

  if (openAccusationBtn) {
    const canAccuse = alive && turnPhase !== "awaiting_disproval";
    openAccusationBtn.hidden = !canAccuse;
    if (!canAccuse && accuseDialog?.open) accuseDialog.close();
    if (!canAccuse && accuseConfirmDialog?.open) accuseConfirmDialog.close();
  }

  if (openSuggestionBtn) {
    const canSuggest =
      alive &&
      turnPhase !== "awaiting_disproval" &&
      (serverCanSuggest || (turnPhase === "awaiting_move" && pendingMoveEntersRoom()));
    openSuggestionBtn.hidden = !canSuggest;
    if (!canSuggest && suggestDialog?.open) suggestDialog.close();
  }

  syncSuggestionCloseButton();
}

/** Suggestion is mandatory after entering a room — hide Close in that case. */
function suggestionIsMandatory() {
  return (
    serverCanSuggest ||
    turnPhase === "awaiting_suggestion" ||
    (turnPhase === "awaiting_move" && pendingMoveEntersRoom())
  );
}

function syncSuggestionCloseButton() {
  const closeBtn = $("close-suggestion");
  if (!closeBtn) return;
  const mandatory = suggestionIsMandatory() && !gameOver && !gamePaused;
  closeBtn.hidden = mandatory;
  closeBtn.disabled = mandatory;
}

function selectPendingMove(move) {
  if (gamePaused || gameOver || activePlayerId !== myPlayerId) return;
  if (turnPhase !== "awaiting_move") return;
  pendingMove = {
    moveType: move.moveType,
    destinationId: move.destinationId,
  };
  syncMoveChrome();
  renderBoard();
}

function clearPendingMove() {
  pendingMove = null;
  if (pendingMoveHint) {
    pendingMoveHint.hidden = true;
    pendingMoveHint.textContent = "";
  }
}

function syncMoveChrome() {
  const mine = activePlayerId === myPlayerId;
  if (!mine || gameOver || gamePaused) {
    endTurnBtn.hidden = true;
    if (pendingMoveHint) pendingMoveHint.hidden = true;
    syncActionButtons();
    return;
  }

  // Room / stay selections require a suggestion — End Turn only for hallway
  // destinations (or when the server already says canEndTurn).
  const canEnd =
    serverCanEndTurn ||
    (turnPhase === "awaiting_move" &&
      Boolean(pendingMove) &&
      !pendingMoveEntersRoom());
  endTurnBtn.hidden = !canEnd;

  if (pendingMoveHint) {
    if (pendingMove && turnPhase === "awaiting_move") {
      const label =
        pendingMove.moveType === "stay"
          ? "Stay in room"
          : locationLabel(pendingMove.destinationId);
      pendingMoveHint.hidden = false;
      pendingMoveHint.textContent = pendingMoveEntersRoom()
        ? `Selected: ${label}. Suggestion required — open Suggestion to lock it in, or click another highlight to change.`
        : `Selected: ${label}. Click another highlight to change, or End Turn to lock it in.`;
    } else if (turnPhase === "awaiting_suggestion" && serverCanSuggest) {
      pendingMoveHint.hidden = false;
      pendingMoveHint.textContent = "Suggestion required before ending turn.";
    } else {
      pendingMoveHint.hidden = true;
      pendingMoveHint.textContent = "";
    }
  }
  syncActionButtons();
}

function clearMoveUi() {
  moveActions.replaceChildren();
  endTurnBtn.hidden = true;
  turnActions.hidden = true;
  gameActionError.textContent = "";
  legalMoves = [];
  clearPendingMove();
  serverCanEndTurn = false;
  serverCanSuggest = false;
  syncActionButtons();
  if (boardGrid) renderBoard();
}

function renderMoveUi({ legalMoves: moves = [], canEndTurn = false, canSuggest = false } = {}) {
  legalMoves = moves;
  serverCanEndTurn = Boolean(canEndTurn);
  serverCanSuggest = Boolean(canSuggest);

  // Drop a stale selection if the server no longer offers that destination.
  if (pendingMove && turnPhase === "awaiting_move") {
    const stillLegal = legalMoves.some((m) =>
      pendingMove.moveType === "stay"
        ? m.moveType === "stay"
        : m.moveType === pendingMove.moveType &&
          m.destinationId === pendingMove.destinationId,
    );
    if (!stillLegal) clearPendingMove();
  } else if (turnPhase !== "awaiting_move") {
    clearPendingMove();
  }

  renderBoard();

  const mine = activePlayerId === myPlayerId;
  if (!mine || gameOver || gamePaused) {
    clearMoveUi();
    return;
  }

  turnActions.hidden = false;
  gameActionError.textContent = "";
  moveActions.replaceChildren();

  // Stay has no board square — keep an explicit button, still as a pending choice.
  for (const move of legalMoves) {
    if (move.moveType !== "stay") continue;
    const button = document.createElement("button");
    button.className = "btn";
    button.textContent = "Stay in room";
    if (pendingMove?.moveType === "stay") button.classList.add("btn--primary");
    button.addEventListener("click", () => selectPendingMove(move));
    moveActions.appendChild(button);
  }

  syncMoveChrome();
}

function appendCardArt(container, { id, category }) {
  const artClass = container.classList.contains("accuse-card")
    ? "accuse-card__art"
    : "card__art";

  if (category === "suspect") {
    const color = TOKEN_STYLE[id]?.color || "#444";
    container.style.setProperty("--card-accent", color);
    container.style.setProperty(
      "--card-face",
      `radial-gradient(circle at 32% 28%, rgba(255,255,255,0.28), transparent 48%), ${color}`,
    );
    const face = document.createElement("img");
    face.className = artClass;
    face.src = DOG_TOKEN_SRC;
    face.alt = "";
    face.setAttribute("aria-hidden", "true");
    container.appendChild(face);
    return;
  }

  const art =
    category === "weapon"
      ? WEAPON_CARD_ART[id]
      : category === "room"
        ? ROOM_CARD_ART[id]
        : null;
  if (!art) return;

  // Painted photo fills the card; keep a dark fallback under the image layer.
  container.style.setProperty("--card-face", "#1a1520");
  const img = document.createElement("img");
  img.className = artClass;
  img.src = art;
  img.alt = "";
  img.setAttribute("aria-hidden", "true");
  container.appendChild(img);
}

function buildAccuseCardButton({ id, category, selectedId, onSelect }) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = `accuse-card accuse-card--${category}`;
  button.dataset.id = id;
  button.setAttribute("role", "option");
  button.setAttribute("aria-selected", selectedId === id ? "true" : "false");
  if (selectedId === id) button.classList.add("is-selected");
  appendCardArt(button, { id, category });

  const label = document.createElement("span");
  label.className = "accuse-card__label";
  label.textContent = cardName({ id });
  button.appendChild(label);
  button.addEventListener("click", () => onSelect(id));
  return button;
}

function renderAccusationPicker() {
  const suspectRow = $("accuse-suspects");
  const weaponRow = $("accuse-weapons");
  const roomRow = $("accuse-rooms");
  if (!suspectRow || !weaponRow || !roomRow) return;

  suspectRow.replaceChildren(
    ...Object.keys(CHARACTER_NAMES).map((id) =>
      buildAccuseCardButton({
        id,
        category: "suspect",
        selectedId: accuseSelection.suspectId,
        onSelect: (next) => {
          accuseSelection.suspectId = next;
          renderAccusationPicker();
        },
      }),
    ),
  );
  weaponRow.replaceChildren(
    ...WEAPON_IDS.map((id) =>
      buildAccuseCardButton({
        id,
        category: "weapon",
        selectedId: accuseSelection.weaponId,
        onSelect: (next) => {
          accuseSelection.weaponId = next;
          renderAccusationPicker();
        },
      }),
    ),
  );
  roomRow.replaceChildren(
    ...ROOM_IDS.map((id) =>
      buildAccuseCardButton({
        id,
        category: "room",
        selectedId: accuseSelection.roomId,
        onSelect: (next) => {
          accuseSelection.roomId = next;
          renderAccusationPicker();
        },
      }),
    ),
  );
}

function renderSuggestionPicker() {
  const suspectRow = $("suggest-suspects");
  const weaponRow = $("suggest-weapons");
  if (!suspectRow || !weaponRow) return;

  suspectRow.replaceChildren(
    ...Object.keys(CHARACTER_NAMES).map((id) =>
      buildAccuseCardButton({
        id,
        category: "suspect",
        selectedId: suggestSelection.suspectId,
        onSelect: (next) => {
          suggestSelection.suspectId = next;
          renderSuggestionPicker();
        },
      }),
    ),
  );
  weaponRow.replaceChildren(
    ...WEAPON_IDS.map((id) =>
      buildAccuseCardButton({
        id,
        category: "weapon",
        selectedId: suggestSelection.weaponId,
        onSelect: (next) => {
          suggestSelection.weaponId = next;
          renderSuggestionPicker();
        },
      }),
    ),
  );
}

function openSuggestionDialog() {
  const roomId = suggestionRoomId();
  if (!roomId && !serverCanSuggest) {
    gameActionError.textContent = "Select a room destination first.";
    return;
  }
  suggestSelection = { suspectId: "", weaponId: "" };
  if (suggestError) suggestError.textContent = "";
  if (suggestRoomLabel) {
    suggestRoomLabel.textContent = roomId ? cardName({ id: roomId }) : "current room";
  }
  renderSuggestionPicker();
  syncSuggestionCloseButton();
  suggestDialog.showModal();
}

function openAccusationDialog() {
  accuseSelection = { suspectId: "", weaponId: "", roomId: "" };
  if (accuseError) accuseError.textContent = "";
  renderAccusationPicker();
  accuseDialog.showModal();
}

function emitMove(move) {
  return new Promise((resolve) => {
    gameActionError.textContent = "";
    const payload = {
      moveType: move.moveType,
      expectedVersion: stateVersion,
    };
    if (move.destinationId) payload.destinationId = move.destinationId;
    socket.emit(CLIENT.MOVE_PLAYER, payload, (res) => {
      if (!res || !res.ok) {
        gameActionError.textContent = res?.error || "Could not move.";
        resolve(false);
        return;
      }
      if (res.turnPhase) turnPhase = res.turnPhase;
      if (res.stateVersion !== undefined) stateVersion = res.stateVersion;
      console.log("Client: move accepted", res);
      resolve(true);
    });
  });
}

function emitEndTurn() {
  return new Promise((resolve) => {
    gameActionError.textContent = "";
    socket.emit(CLIENT.END_TURN, { expectedVersion: stateVersion }, (res) => {
      if (!res || !res.ok) {
        gameActionError.textContent = res?.error || "Could not end turn.";
        resolve(false);
        return;
      }
      console.log("Client: end turn accepted", res);
      resolve(true);
    });
  });
}

async function commitPendingMoveIfNeeded() {
  if (!pendingMove || turnPhase !== "awaiting_move") return true;
  const move = pendingMove;
  const ok = await emitMove(move);
  if (ok) {
    clearPendingMove();
    // Keep highlights cleared until the next private view update arrives.
    legalMoves = [];
    renderBoard();
  }
  return ok;
}

function showDisproofOverlay({ text, matchingCardIds = [], resetSelection = true } = {}) {
  if (disproofError) disproofError.textContent = "";
  if (resetSelection) disproofSelectionId = "";
  $("disproof-text").textContent = text;
  if (disproofCards) {
    disproofCards.replaceChildren(
      ...matchingCardIds.map((id) => {
        const category = CHARACTER_NAMES[id]
          ? "suspect"
          : WEAPON_IDS.includes(id)
            ? "weapon"
            : "room";
        return buildAccuseCardButton({
          id,
          category,
          selectedId: disproofSelectionId,
          onSelect: (next) => {
            disproofSelectionId = next;
            showDisproofOverlay({
              text,
              matchingCardIds,
              resetSelection: false,
            });
          },
        });
      }),
    );
  }
  disproofSubmit.disabled = !disproofSelectionId;
  if (!disproofOverlay.open) disproofOverlay.showModal();
}

openSuggestionBtn?.addEventListener("click", () => openSuggestionDialog());
$("close-suggestion")?.addEventListener("click", () => {
  if (suggestionIsMandatory()) return;
  suggestDialog.close();
});
suggestDialog?.addEventListener("cancel", (event) => {
  if (suggestionIsMandatory()) event.preventDefault();
});

openAccusationBtn?.addEventListener("click", () => openAccusationDialog());
$("close-accusation")?.addEventListener("click", () => accuseDialog.close());

accuseBtn.addEventListener("click", () => {
  const { suspectId, weaponId, roomId } = accuseSelection;
  if (!suspectId || !weaponId || !roomId) {
    if (accuseError) accuseError.textContent = "Choose a suspect, a weapon, and a room.";
    return;
  }
  if (accuseError) accuseError.textContent = "";
  if (accuseConfirmSummary) {
    accuseConfirmSummary.textContent = describeSolution({ suspectId, weaponId, roomId });
  }
  accuseConfirmDialog.showModal();
});

$("accuse-confirm-back")?.addEventListener("click", () => accuseConfirmDialog.close());
$("accuse-confirm-submit")?.addEventListener("click", () => {
  const { suspectId, weaponId, roomId } = accuseSelection;
  gameActionError.textContent = "";
  socket.emit(CLIENT.MAKE_ACCUSATION, { suspectId, weaponId, roomId }, (res) => {
    if (!res || !res.ok) {
      const message = res?.error || "Could not make the accusation.";
      if (accuseError) accuseError.textContent = message;
      gameActionError.textContent = message;
      accuseConfirmDialog.close();
      return;
    }
    accuseConfirmDialog.close();
    accuseDialog.close();
  });
});

suggestBtn.addEventListener("click", async () => {
  const { suspectId, weaponId } = suggestSelection;
  if (!suspectId || !weaponId) {
    if (suggestError) suggestError.textContent = "Choose a suspect and a weapon.";
    return;
  }
  if (suggestError) suggestError.textContent = "";
  gameActionError.textContent = "";

  const moved = await commitPendingMoveIfNeeded();
  if (!moved) return;

  socket.emit(CLIENT.MAKE_SUGGESTION, { suspectId, weaponId }, (res) => {
    if (!res || !res.ok) {
      const message = res?.error || "Could not make the suggestion.";
      if (suggestError) suggestError.textContent = message;
      gameActionError.textContent = message;
      return;
    }
    suggestDialog.close();
  });
});

disproofSubmit.addEventListener("click", () => {
  if (!disproofSelectionId) {
    if (disproofError) disproofError.textContent = "Choose a card.";
    return;
  }
  if (disproofError) disproofError.textContent = "";
  gameActionError.textContent = "";

  socket.emit(CLIENT.SUBMIT_DISPROVAL, { cardId: disproofSelectionId }, (res) => {
    if (!res || !res.ok) {
      const message = res?.error || "Could not submit the disproof.";
      if (disproofError) disproofError.textContent = message;
      gameActionError.textContent = message;
      return;
    }
    disproofOverlay.close();
    disproofSubmit.disabled = true;
    disproofSelectionId = "";
  });
});

/** "Mr. Green with the Rope in the Kitchen" */
function describeSolution({ suspectId, weaponId, roomId }) {
  return `${cardName({ id: suspectId })} with the ${cardName({ id: weaponId })} in the ${cardName({ id: roomId })}`;
}

/**
 * Ends the game on screen: removes every turn control, shows a short result
 * above the board and opens the end screen.
 * result: { winnerId (null if no one won), solution, hands: { playerId: cards } }
 */
function showGameOver({ winnerId = null, solution, hands = {}, reason = null } = {}) {
  gameOver = true;
  gamePaused = false;
  clearMoveUi();
  eliminationNote.hidden = true;
  turnStatus.textContent = "";

  const youWon = winnerId && winnerId === myPlayerId;
  const title = !winnerId
    ? "No one solved the case"
    : youWon
      ? "You solved the case!"
      : `${playerLabel(winnerId)} solved the case!`;
  const detail = `It was ${describeSolution(solution)}.`;

  $("result-title").textContent = title;
  $("result-detail").textContent = detail;
  gameResult.classList.toggle("game-result--win", Boolean(youWon));
  gameResult.hidden = false;
  renderGamePlayers(gamePlayers);

  renderEndScreen({ winnerId, solution, hands, title, reason });
  // Close any other dialog that was open when the game ended
  for (const d of document.querySelectorAll("dialog[open]")) {
    if (d !== endGameDialog) d.close();
  }
  if (!endGameDialog.open) endGameDialog.showModal();
}

/** Fills the end screen: headline, the three solution cards, and each player's result. */
function renderEndScreen({ winnerId, solution, hands, title, reason = null }) {
  const youWon = winnerId && winnerId === myPlayerId;
  const winner = gamePlayers.find((p) => p.id === winnerId);
  $("end-title").textContent = title;
  $("end-subtitle").textContent = !winnerId
    ? reason === "reconnect_timeout"
      ? "A player did not reconnect in time, so the mystery was never solved."
      : "Every player made a wrong accusation."
    : youWon
      ? "Your accusation was correct."
      : `${winner?.displayName || "They"} made the correct accusation.`;

  const cardsRow = $("end-solution-cards");
  cardsRow.replaceChildren();
  for (const [category, id] of [
    ["suspect", solution?.suspectId],
    ["weapon", solution?.weaponId],
    ["room", solution?.roomId],
  ]) {
    if (!id) continue;
    const card = document.createElement("div");
    card.className = `accuse-card accuse-card--${category}`;
    const cat = document.createElement("span");
    cat.className = "end-card__category";
    cat.textContent = category;
    card.appendChild(cat);
    appendCardArt(card, { id, category });
    const label = document.createElement("span");
    label.className = "accuse-card__label";
    label.textContent = cardName({ id });
    card.appendChild(label);
    cardsRow.appendChild(card);
  }

  // Winner first, then players still in, then those who accused wrong
  const rank = (p) => (p.id === winnerId ? 0 : eliminatedPlayerIds.includes(p.id) ? 2 : 1);
  const players = [...gamePlayers].sort((a, b) => rank(a) - rank(b));
  const list = $("end-player-list");
  list.replaceChildren();
  for (const player of players) {
    const isWinner = player.id === winnerId;
    const isOut = eliminatedPlayerIds.includes(player.id);
    const li = document.createElement("li");
    li.className = "end-player";
    if (isWinner) li.classList.add("end-player--winner");
    else if (isOut) li.classList.add("end-player--out");

    const token = createDogToken(player.characterId);
    const name = document.createElement("div");
    name.className = "end-player__name";
    name.textContent = CHARACTER_NAMES[player.characterId] || player.characterId;
    const who = document.createElement("small");
    who.textContent = player.id === myPlayerId ? `${player.displayName} (you)` : player.displayName;
    name.appendChild(who);

    const status = document.createElement("span");
    status.className = "end-player__status";
    status.textContent = isWinner ? "Solved it" : isOut ? "Wrong accusation" : "Still in";

    const detail = document.createElement("div");
    detail.className = "end-player__detail";
    const suggestions = eventEntries.filter(
      (e) => e.kind === "suggestion" && e.suggesterId === player.id,
    ).length;
    const wrong = eventEntries.find((e) => e.kind === "accusation_wrong" && e.playerId === player.id);
    const note = document.createElement("span");
    note.className = "end-player__note";
    note.textContent =
      `${suggestions} suggestion${suggestions === 1 ? "" : "s"}` +
      (wrong ? ` · Accused ${describeSolution(wrong)}` : "");
    detail.appendChild(note);
    const hand = hands?.[player.id] || [];
    if (hand.length) {
      const label = document.createElement("span");
      label.textContent = "Held:";
      detail.appendChild(label);
      for (const card of hand) {
        const chip = document.createElement("span");
        chip.className = `end-chip end-chip--${card.category}`;
        chip.textContent = cardName(card);
        detail.appendChild(chip);
      }
    }

    li.append(token, name, status, detail);
    list.appendChild(li);
  }
}

/** Leave a finished game: only this player goes home; the others keep their screen. */
function leaveFinishedGame() {
  socket.emit(CLIENT.LEAVE_GAME, {}, () => {});
  returnHome();
}

$("end-view-board").addEventListener("click", () => endGameDialog.close());
$("end-leave").addEventListener("click", leaveFinishedGame);
$("result-leave").addEventListener("click", leaveFinishedGame);
$("show-results").addEventListener("click", () => {
  if (!endGameDialog.open) endGameDialog.showModal();
});

endTurnBtn.addEventListener("click", async () => {
  if (pendingMove && pendingMoveEntersRoom()) {
    gameActionError.textContent = "Suggestion required after entering a room.";
    return;
  }
  const moved = await commitPendingMoveIfNeeded();
  if (!moved) return;
  await emitEndTurn();
});

function applyPublicState(payload) {
  if (payload.activePlayerId !== undefined) activePlayerId = payload.activePlayerId;
  if (payload.turnPhase !== undefined) turnPhase = payload.turnPhase;
  if (payload.stateVersion !== undefined) stateVersion = payload.stateVersion;
  if (payload.characterPositions) {
    characterPositions = payload.characterPositions;
    renderBoard();
  }
  if (payload.eliminatedPlayerIds) eliminatedPlayerIds = payload.eliminatedPlayerIds;
  if (payload.paused !== undefined) gamePaused = Boolean(payload.paused);
  if (payload.disconnectDeadline !== undefined) {
    disconnectDeadline = payload.disconnectDeadline;
  }
  if (Array.isArray(payload.connectedPlayerIds)) {
    const online = new Set(payload.connectedPlayerIds);
    disconnectedPlayerIds = gamePlayers
      .filter((p) => !online.has(p.id))
      .map((p) => p.id);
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
  disconnectedPlayerIds = gamePlayers.filter((p) => p.connected === false).map((p) => p.id);
  showGameScreen(payload.gameId, gamePlayers);
  buildChecklist();
  renderHand(payload.hand || []);
  applyPublicState(payload);
  loadEventLog(payload.eventLog || []);
  if (payload.pendingDisproval) {
    const { suspectId, weaponId, roomId, suggesterId, matchingCardIds } =
      payload.pendingDisproval;
    showDisproofOverlay({
      text:
        `${playerLabel(suggesterId)} made the suggestion: ` +
        `${describeSolution({ suspectId, weaponId, roomId })}. ` +
        "Select one of your matching cards to reveal.",
      matchingCardIds: matchingCardIds || [],
    });
  }
  if (!gameOver && !gamePaused && payload.activePlayerId === myPlayerId) {
    renderMoveUi({
      legalMoves: payload.legalMoves || [],
      canEndTurn: Boolean(payload.canEndTurn),
      canSuggest: Boolean(payload.canSuggest),
    });
  } else {
    clearMoveUi();
  }
  // Refreshed after the game ended: bring the end screen back
  if (gameOver && payload.result) showGameOver(payload.result);
}

$("open-checklist").addEventListener("click", () => checklistDialog.showModal());
$("close-checklist").addEventListener("click", () => checklistDialog.close());
$("dialog-box-close").addEventListener("click", () => privateMessageDialog.close());

/** Shows this player's own cards, grouped by category. */
function renderHand(hand) {
  const order = ["suspect", "weapon", "room"];
  const sorted = [...(hand || [])].sort(
    (a, b) => order.indexOf(a.category) - order.indexOf(b.category),
  );
  const list = $("hand-list");
  if (!list) return;
  list.replaceChildren();
  for (const card of sorted) {
    const li = document.createElement("li");
    li.className = `card card--${card.category}`;
    li.title = `${cardName(card)} (${card.category})`;
    appendCardArt(li, { id: card.id, category: card.category });
    const label = document.createElement("span");
    label.className = "card__label";
    label.textContent = cardName(card);
    li.appendChild(label);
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
    if (res.resumeToken) {
      saveResumeSession({
        gameId: res.gameId,
        playerId: res.playerId,
        resumeToken: res.resumeToken,
        displayName,
      });
    }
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
  resetActionLog();
  checklistMarks.clear();
  legalMoves = [];
  disconnectedPlayerIds = [];
  gamePaused = false;
  disconnectDeadline = null;
  intentionalUnload = false;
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
  buildChecklist();
  renderHand(payload.hand);
  applyPublicState(payload);
  clearMoveUi();
  renderPauseBanner();
});

socket.on(PUBLIC.PLAYER_DISCONNECTED, ({ playerId, displayName, reconnectDeadline } = {}) => {
  markPlayerDisconnected(playerId);
  gamePaused = true;
  if (reconnectDeadline) disconnectDeadline = reconnectDeadline;
  renderPauseBanner();
  clearMoveUi();
  renderTokenStrip(gamePlayers);
  renderBoard();
});

socket.on(PUBLIC.PLAYER_RECONNECTED, ({ playerId, displayName, paused } = {}) => {
  markPlayerReconnected(playerId);
  gamePaused = Boolean(paused);
  if (!paused) disconnectDeadline = null;
  gamePlayers = gamePlayers.map((p) =>
    p.id === playerId ? { ...p, connected: true } : p,
  );
  renderPauseBanner();
  renderTokenStrip(gamePlayers);
  renderBoard();
});

socket.on(PUBLIC.GAME_CANCELLED_DISCONNECT, ({ displayName, reason } = {}) => {
  const why = reason === "disconnected" ? "disconnected" : "left";
  returnHome(`Game cancelled because ${displayName || "a player"} ${why}.`);
});

socket.on(PUBLIC.GAME_STATE_UPDATE, (payload) => {
  console.log("Client: game_state_update", payload);
  applyPublicState(payload);
  if (payload.activePlayerId !== myPlayerId || gamePaused) {
    legalMoves = [];
    renderBoard();
    clearMoveUi();
  }
});

socket.on(PRIVATE.RECONNECT_SUCCESS, (payload) => {
  console.log("Client: reconnect_success", payload);
  intentionalUnload = false;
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
  applyStateSnapshot(payload);
});

socket.on("connect", () => {
  tryReconnectSession();
});

if (socket.connected) {
  tryReconnectSession();
}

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
socket.on(PUBLIC.GAME_WON, ({ winnerId, solution, hands }) => {
  showGameOver({ winnerId, solution, hands });
});

// Loss for everyone: all players accused wrong
socket.on(PUBLIC.GAME_ENDED_NO_WINNER, ({ solution, hands, reason } = {}) => {
  showGameOver({ winnerId: null, solution, hands, reason });
});

socket.on(PRIVATE.PLAYER_VIEW_UPDATE, (payload) => {
  console.log("Client: player_view_update", payload);
  applyPublicState(payload);
  renderMoveUi({
    legalMoves: payload.legalMoves || [],
    canEndTurn: Boolean(payload.canEndTurn),
    canSuggest: Boolean(payload.canSuggest),
  });
});

socket.on(PRIVATE.DISPROVAL_REQUEST, (payload) => {
  console.log("Client: disproval_request", payload);
  const suggesterId = payload.suggesterId || payload.suggestorId;
  showDisproofOverlay({
    text:
      `${playerLabel(suggesterId)} made the suggestion: ` +
      `${describeSolution({
        suspectId: payload.suspectId,
        weaponId: payload.weaponId,
        roomId: payload.roomId,
      })}. ` +
      "Select one of your matching cards to reveal.",
    matchingCardIds: payload.matchingCardIds || [],
  });
});

// The event log shows every game event, including private ones meant only for you
socket.on(PUBLIC.EVENT_LOGGED, (entry) => {
  appendEvent(entry);
});

socket.on(PRIVATE.DISPROVAL_RESULT, (payload) => {
  console.log("Client: disproval_result", payload);
  showDialog(
    "Your suggestion has been disproven by " +
      playerLabel(payload.disproverId) +
      " with their card '" +
      cardName(payload.card) +
      "'",
  );
});

socket.on(PRIVATE.MESSAGE, ({ message }) => {
  console.log(message);
  showDialog(message);
});

buildChecklist();
renderBoard();
showBoardPreview();
// Rules Reference Panel Toggle
const rulesToggleBtn = document.getElementById('rules-toggle-btn');
const rulesPanel     = document.getElementById('rules-reference-panel');
const rulesArrow     = document.getElementById('rules-arrow');

if (rulesToggleBtn && rulesPanel && rulesArrow) {
  rulesToggleBtn.addEventListener('click', () => {
    const isCollapsed = rulesPanel.classList.toggle('collapsed');
    rulesArrow.textContent = isCollapsed ? '▼' : '▲';
    rulesToggleBtn.setAttribute('aria-expanded', String(!isCollapsed));
  });
}