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
const actionLogDialog = $("action-log-dialog");
const actionLogList = $("action-log-list");
const checklistDialog = $("checklist-dialog");
const checklistBody = $("checklist-body");
const tokenStrip = $("token-strip");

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
let gamePlayers = [];
let activePlayerId = null;
let turnPhase = null;
let stateVersion = 0;
let eliminatedPlayerIds = [];
/** Player ids currently shown as disconnected on the token strip / board. */
let disconnectedPlayerIds = [];
let gameOver = false;
let characterPositions = [];
let legalMoves = [];
let actionLog = [];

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
  socket.emit(CLIENT.JOIN_GAME, { displayName, gameId }, (res) => {
    if (!res || !res.ok) {
      showError(res?.error || "Could not join the game.");
      return;
    }

    myPlayerId = res.playerId;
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
  // Token strip is the in-game player/turn HUD; no bottom text list.
  renderTokenStrip(players);
}

function markPlayerDisconnected(playerId) {
  if (!playerId || disconnectedPlayerIds.includes(playerId)) return;
  disconnectedPlayerIds = [...disconnectedPlayerIds, playerId];
}

function markPlayerReconnected(playerId) {
  if (!playerId) return;
  disconnectedPlayerIds = disconnectedPlayerIds.filter((id) => id !== playerId);
}

function createOfflineOverlay() {
  const overlay = document.createElement("span");
  overlay.className = "token__offline";
  overlay.title = "Disconnected";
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
    else if (isActive) item.classList.add("token-strip__item--active");
    else if (activePlayerId) item.classList.add("token-strip__item--dim");
    if (isOffline) item.classList.add("token-strip__item--offline");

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
      if (owner && !gameOver && activePlayerId) {
        if (owner.id === activePlayerId) token.style.filter = "none";
        else token.style.filter = "brightness(0.55) saturate(0.8)";
      }
      tokens.appendChild(token);
    }
    el.appendChild(tokens);

    const move = legalByDestination.get(cell.locationId);
    if (move && !gameOver) {
      el.classList.add("board-cell--legal");
      el.title = `Move to ${locationLabel(cell.locationId)}`;
      el.addEventListener("click", () => sendMove(move));
    }

    boardGrid.appendChild(el);
  }
}

/** Graphics preview: show the board with starting tokens without a live game. */
function showBoardPreview() {
  const params = new URLSearchParams(window.location.search);
  const previewBoard = params.get("previewBoard") === "1";
  const previewHud = params.get("previewHud") === "1";
  if (!previewBoard && !previewHud) return;

  homeView.hidden = true;
  nameField.hidden = true;
  boards.hidden = true;
  lobbyView.hidden = true;
  gameView.hidden = false;
  $("game-view-id").textContent = previewHud ? "hud-preview" : "preview";
  turnStatus.textContent = previewHud ? "HUD graphics preview — Scarlet's turn" : "Board graphics preview";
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
  disconnectedPlayerIds = ["preview-mr_green"];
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
  renderTurnStatus();
  renderBoard();
  if (previewHud) {
    checklistDialog.showModal();
  }
}

function appendActionLog(message) {
  if (!message) return;
  actionLog.push(message);
  const li = document.createElement("li");
  li.textContent = message;
  actionLogList.appendChild(li);
  actionLogList.parentElement.scrollTop = actionLogList.parentElement.scrollHeight;
}

function resetActionLog() {
  actionLog = [];
  actionLogList.replaceChildren();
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

function logPublicAction(payload) {
  const action = payload?.lastAction;
  if (!action?.kind) return;
  if (action.kind === "move") {
    appendActionLog(
      `${playerLabel(action.playerId)} moved to ${locationLabel(action.destinationId)}.`,
    );
  } else if (action.kind === "turn") {
    appendActionLog(
      `${playerLabel(action.playerId)} ended their turn` +
        (action.activePlayerId ? ` — now ${playerLabel(action.activePlayerId)}.` : "."),
    );
  } else if (action.kind === "suggestion") {
    appendActionLog(
      `${playerLabel(action.suggesterId)} suggested ${describeSolution({
        suspectId: action.suspectId,
        weaponId: action.weaponId,
        roomId: action.roomId,
      })}.`,
    );
  }
  // Wrong accusations are logged from ACCUSATION_RESULT (includes the claim).
}

function playerLabel(playerId) {
  const player = gamePlayers.find((p) => p.id === playerId);
  if (!player) return "another player";
  return CHARACTER_NAMES[player.characterId] || player.displayName;
}

function renderTurnStatus() {
  if (gameOver || !activePlayerId) {
    turnStatus.textContent = "";
    renderTokenStrip(gamePlayers);
    return;
  }
  const mine = activePlayerId === myPlayerId;
  const who = mine ? "Your turn" : `${playerLabel(activePlayerId)}'s turn`;
  turnStatus.textContent = `${who} (${turnPhase || "—"})`;
  renderTokenStrip(gamePlayers);
}

function clearMoveUi() {
  moveActions.replaceChildren();
  endTurnBtn.hidden = true;
  accusePanel.hidden = true;
  suggestPanel.hidden = true;
  turnActions.hidden = true;
  gameActionError.textContent = "";
  legalMoves = [];
  if (boardGrid) renderBoard();
}

function renderMoveUi({ legalMoves: moves = [], canEndTurn = false, canSuggest = false } = {}) {
  legalMoves = moves;
  renderBoard();

  const mine = activePlayerId === myPlayerId;
  if (!mine || gameOver) {
    clearMoveUi();
    return;
  }

  turnActions.hidden = false;
  gameActionError.textContent = "";
  moveActions.replaceChildren();

  // Board clicks handle adjacent/secret destinations; keep buttons for stay
  // and as a backup list for hallways/rooms.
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
  if (!cardId) {
    gameActionError.textContent = "Choose a card.";
    return;
  }
  gameActionError.textContent = "";

  socket.emit(CLIENT.SUBMIT_DISPROVAL, { cardId }, (res) => {
    if (!res || !res.ok) {
      gameActionError.textContent = res?.error || "Could not submit the disproof.";
      return;
    }
    disproofOverlay.close();
    disproofSubmit.disabled = true;
  });
});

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
  if (payload.characterPositions) {
    characterPositions = payload.characterPositions;
    renderBoard();
  }
  if (payload.eliminatedPlayerIds) eliminatedPlayerIds = payload.eliminatedPlayerIds;
  renderTurnStatus();
  renderGamePlayers(gamePlayers);
}

$("open-action-log").addEventListener("click", () => actionLogDialog.showModal());
$("close-action-log").addEventListener("click", () => actionLogDialog.close());
$("open-checklist").addEventListener("click", () => checklistDialog.showModal());
$("close-checklist").addEventListener("click", () => checklistDialog.close());
$("dialog-box-close").addEventListener("click", () => privateMessageDialog.close());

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
  showGameScreen(payload.gameId, payload.players);
  buildChecklist();
  renderHand(payload.hand);
  applyPublicState(payload);
  clearMoveUi();
  appendActionLog("Game started.");
});

socket.on(PUBLIC.PLAYER_DISCONNECTED, ({ playerId } = {}) => {
  markPlayerDisconnected(playerId);
  renderTokenStrip(gamePlayers);
  renderBoard();
  if (playerId) {
    appendActionLog(`${playerLabel(playerId)} disconnected.`);
  }
});

socket.on(PUBLIC.PLAYER_RECONNECTED, ({ playerId } = {}) => {
  markPlayerReconnected(playerId);
  renderTokenStrip(gamePlayers);
  renderBoard();
  if (playerId) {
    appendActionLog(`${playerLabel(playerId)} reconnected.`);
  }
});

socket.on(PUBLIC.GAME_STATE_UPDATE, (payload) => {
  console.log("Client: game_state_update", payload);
  applyPublicState(payload);
  logPublicAction(payload);
  if (payload.activePlayerId !== myPlayerId) {
    legalMoves = [];
    renderBoard();
    clearMoveUi();
  }
});

// A wrong accusation: that player is out; the game goes on
socket.on(PUBLIC.ACCUSATION_RESULT, ({ playerId, suspectId, weaponId, roomId }) => {
  const who = playerId === myPlayerId ? "You" : playerLabel(playerId);
  console.log(`Client: ${who} accused ${describeSolution({ suspectId, weaponId, roomId })} and was wrong`);
  appendActionLog(
    `${playerLabel(playerId)} accused ${describeSolution({ suspectId, weaponId, roomId })} and was wrong.`,
  );
  if (!eliminatedPlayerIds.includes(playerId)) eliminatedPlayerIds.push(playerId);
  if (playerId === myPlayerId) {
    eliminationNote.hidden = false;
    clearMoveUi();
  }
  renderGamePlayers(gamePlayers);
});

// Win: a correct accusation
socket.on(PUBLIC.GAME_WON, ({ winnerId, solution }) => {
  const youWon = winnerId === myPlayerId;
  appendActionLog(
    `${playerLabel(winnerId)} won. It was ${describeSolution(solution)}.`,
  );
  showGameOver({
    title: youWon ? "You win!" : `${playerLabel(winnerId)} wins!`,
    detail: `It was ${describeSolution(solution)}.`,
    win: youWon,
  });
});

// Loss for everyone: all players accused wrong
socket.on(PUBLIC.GAME_ENDED_NO_WINNER, ({ solution }) => {
  appendActionLog(`Game ended with no winner. It was ${describeSolution(solution)}.`);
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
    canSuggest: Boolean(payload.canSuggest),
  });
});

socket.on(PRIVATE.DISPROVAL_REQUEST, (payload) => {
  console.log("Client: disproval_request", payload);
  const list = $("disproof-select");
  list.replaceChildren();
  for (const card of payload.matchingCardIds || []) {
    list.add(new Option(cardName({ id: card }), card));
  }
  const suspectId = payload.suspectId;
  const weaponId = payload.weaponId;
  const roomId = payload.roomId;
  const suggesterId = payload.suggesterId || payload.suggestorId;
  $("disproof-text").textContent =
    `${playerLabel(suggesterId)} made the suggestion: ` +
    `${describeSolution({ suspectId, weaponId, roomId })}. ` +
    "Select a card to disprove their suggestion.";
  disproofOverlay.show();
  disproofSubmit.disabled = false;
});

socket.on(PUBLIC.DISPROVAL_PUBLIC, ({ suggesterId, disproverId }) => {
  if (!disproverId) {
    appendActionLog(`${playerLabel(suggesterId)}'s suggestion could not be disproved.`);
    return;
  }
  appendActionLog(
    `${playerLabel(disproverId)} showed a card to ${playerLabel(suggesterId)}.`,
  );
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