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

/** Short token labels / colors for the simple board. */
const TOKEN_STYLE = {
  miss_scarlet: { short: "SC", color: "#c41e3a" },
  colonel_mustard: { short: "MU", color: "#c9a227" },
  mrs_white: { short: "WH", color: "#6b7280" },
  mr_green: { short: "GR", color: "#2f6b3a" },
  mrs_peacock: { short: "PE", color: "#3b5bdb" },
  professor_plum: { short: "PL", color: "#6b3fa0" },
};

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

/** Classic-style START plaques on hallway start squares (FR-22 / START_POSITIONS). */
const START_LABELS = {
  "hallway:hall:lounge": "Start Miss Scarlet",
  "hallway:dining_room:lounge": "Start Col. Mustard",
  "hallway:ballroom:kitchen": "Start Mrs. White",
  "hallway:ballroom:conservatory": "Start Mr. Green",
  "hallway:conservatory:library": "Start Mrs. Peacock",
  "hallway:library:study": "Start Prof. Plum",
};

const SECRET_MARK_SVG = `
  <svg viewBox="0 0 40 40" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <circle cx="20" cy="20" r="17" fill="#1a1208" stroke="#c9a227" stroke-width="2"/>
    <path d="M20 8 C12 14 12 24 20 32 C28 24 28 14 20 8 Z" fill="none" stroke="#e7c76a" stroke-width="2"/>
    <path d="M12 20 H28" stroke="#e7c76a" stroke-width="2"/>
    <circle cx="20" cy="20" r="3" fill="#e7c76a"/>
  </svg>`;

/** Dense miniature room interiors (viewBox 160×120) — classic Clue diorama style. */
const ROOM_ART = {
  study: `
    <defs>
      <pattern id="studyWood" width="10" height="10" patternUnits="userSpaceOnUse">
        <rect width="10" height="10" fill="#5a4030"/>
        <path d="M0 5 H10" stroke="#4a3426" stroke-width="1"/>
        <path d="M0 0 H10" stroke="#6a5040" stroke-opacity="0.35" stroke-width="0.6"/>
      </pattern>
      <filter id="studyShadow" x="-20%" y="-20%" width="140%" height="140%">
        <feDropShadow dx="1.5" dy="2" stdDeviation="1.2" flood-opacity="0.35"/>
      </filter>
    </defs>
    <rect width="160" height="120" fill="url(#studyWood)"/>
    <rect x="0" y="0" width="160" height="14" fill="#3a281c"/>
    <rect x="0" y="0" width="10" height="120" fill="#3a281c"/>
    <rect x="150" y="0" width="10" height="120" fill="#3a281c"/>
    <rect x="18" y="22" width="124" height="78" fill="#6e1a1f" stroke="#3a1012" stroke-width="2" filter="url(#studyShadow)"/>
    <rect x="26" y="30" width="108" height="62" fill="#8f242c"/>
    <path d="M34 38 H126 M34 50 H126 M34 62 H126 M34 74 H126" stroke="#c9a227" stroke-opacity="0.45" stroke-width="1"/>
    <rect x="6" y="16" width="26" height="88" fill="#2c1d14" stroke="#1a100a" stroke-width="1"/>
    <rect x="10" y="22" width="18" height="7" fill="#c9a66b"/><rect x="10" y="34" width="18" height="7" fill="#8f6a3d"/>
    <rect x="10" y="46" width="18" height="7" fill="#d7b56d"/><rect x="10" y="58" width="18" height="7" fill="#8f6a3d"/>
    <rect x="10" y="70" width="18" height="7" fill="#c9a66b"/><rect x="10" y="82" width="18" height="7" fill="#a67c45"/>
    <g filter="url(#studyShadow)">
      <rect x="52" y="58" width="72" height="30" fill="#241810" stroke="#c9a227" stroke-width="1.5"/>
      <rect x="58" y="50" width="42" height="12" fill="#2f6b3a"/>
      <rect x="104" y="44" width="16" height="14" fill="#e8d9b8"/>
      <rect x="108" y="48" width="8" height="2" fill="#6b5328"/>
    </g>
    <circle cx="138" cy="28" r="8" fill="#e7c76a"/><rect x="136" y="35" width="4" height="32" fill="#6a563c"/>
    <rect x="128" y="88" width="22" height="14" fill="#3d2a1c"/>`,
  hall: `
    <defs>
      <pattern id="hallStone" width="16" height="16" patternUnits="userSpaceOnUse">
        <rect width="16" height="16" fill="#d9c9a8"/>
        <path d="M0 16 H16 M16 0 V16" stroke="#c4b392" stroke-width="1"/>
      </pattern>
      <filter id="hallShadow" x="-15%" y="-15%" width="130%" height="130%">
        <feDropShadow dx="1" dy="2" stdDeviation="1.4" flood-opacity="0.4"/>
      </filter>
    </defs>
    <rect width="160" height="120" fill="url(#hallStone)"/>
    <rect x="0" y="0" width="160" height="12" fill="#b9a888"/>
    <rect x="0" y="0" width="12" height="120" fill="#a89470"/>
    <rect x="148" y="0" width="12" height="120" fill="#a89470"/>
    <g filter="url(#hallShadow)">
      <rect x="14" y="16" width="132" height="88" fill="#7a181e" stroke="#c9a227" stroke-width="3"/>
      <rect x="24" y="26" width="112" height="68" fill="#a8222a"/>
      <path d="M32 36 Q80 52 128 36" fill="none" stroke="#e7c76a" stroke-width="3.5"/>
      <path d="M36 72 Q80 56 124 72" fill="none" stroke="#e7c76a" stroke-width="3.5"/>
      <circle cx="80" cy="54" r="10" fill="#c9a227" stroke="#6b5328" stroke-width="1.5"/>
      <rect x="64" y="48" width="32" height="16" fill="#d4b45a" stroke="#6b5328" stroke-width="1"/>
      <rect x="72" y="42" width="16" height="8" fill="#e7c76a"/>
    </g>
    <rect x="18" y="20" width="10" height="24" fill="#8b7355"/>
    <rect x="132" y="20" width="10" height="24" fill="#8b7355"/>`,
  lounge: `
    <defs>
      <pattern id="loungeParquet" width="14" height="14" patternUnits="userSpaceOnUse">
        <rect width="14" height="14" fill="#8b6a3d"/>
        <path d="M0 0 L14 14 M14 0 L0 14" stroke="#6e522e" stroke-width="1"/>
      </pattern>
      <filter id="loungeShadow" x="-15%" y="-15%" width="130%" height="130%">
        <feDropShadow dx="1" dy="2" stdDeviation="1.2" flood-opacity="0.35"/>
      </filter>
    </defs>
    <rect width="160" height="120" fill="url(#loungeParquet)"/>
    <rect x="0" y="0" width="160" height="12" fill="#6b522e"/>
    <rect x="0" y="0" width="10" height="120" fill="#5a4426"/>
    <rect x="150" y="0" width="10" height="120" fill="#5a4426"/>
    <rect x="18" y="18" width="18" height="22" fill="#3d2a1c" stroke="#c9a227" stroke-width="1"/>
    <rect x="124" y="18" width="18" height="22" fill="#3d2a1c" stroke="#c9a227" stroke-width="1"/>
    <g filter="url(#loungeShadow)">
      <rect x="22" y="28" width="116" height="72" fill="#1e4530" stroke="#142e20" stroke-width="2"/>
      <rect x="30" y="36" width="100" height="56" fill="#2f6b3a"/>
      <path d="M38 44 H122 M38 56 H122 M38 68 H122" stroke="#c9a227" stroke-opacity="0.35" stroke-width="1"/>
      <rect x="34" y="58" width="92" height="30" rx="9" fill="#c9a227" stroke="#6b5328" stroke-width="2"/>
      <rect x="34" y="50" width="18" height="22" rx="6" fill="#d4b45a"/>
      <rect x="108" y="50" width="18" height="22" rx="6" fill="#d4b45a"/>
      <rect x="58" y="42" width="30" height="12" fill="#e8d9b8"/>
    </g>
    <circle cx="132" cy="26" r="7" fill="#e7c76a"/><rect x="130" y="32" width="4" height="22" fill="#5a4632"/>
    <rect x="20" y="88" width="20" height="12" fill="#4a3728"/>`,
  library: `
    <defs>
      <pattern id="libWood" width="12" height="8" patternUnits="userSpaceOnUse">
        <rect width="12" height="8" fill="#6b4d32"/>
        <path d="M0 4 H12" stroke="#5a3f28" stroke-width="1"/>
      </pattern>
      <filter id="libShadow" x="-15%" y="-15%" width="130%" height="130%">
        <feDropShadow dx="1" dy="2" stdDeviation="1.2" flood-opacity="0.4"/>
      </filter>
    </defs>
    <rect width="160" height="120" fill="url(#libWood)"/>
    <rect x="0" y="0" width="160" height="10" fill="#3d2a1c"/>
    <rect x="4" y="8" width="152" height="32" fill="#2c1d14" stroke="#1a100a" stroke-width="1"/>
    <rect x="8" y="12" width="16" height="24" fill="#8f6a3d"/><rect x="28" y="12" width="16" height="24" fill="#c9a66b"/>
    <rect x="48" y="12" width="16" height="24" fill="#8f6a3d"/><rect x="68" y="12" width="16" height="24" fill="#d7b56d"/>
    <rect x="88" y="12" width="16" height="24" fill="#8f6a3d"/><rect x="108" y="12" width="16" height="24" fill="#a67c45"/>
    <rect x="128" y="12" width="24" height="24" fill="#c9a66b"/>
    <g filter="url(#libShadow)">
      <circle cx="80" cy="78" r="36" fill="#6e1a1f" stroke="#c9a227" stroke-width="3"/>
      <circle cx="80" cy="78" r="24" fill="#9b2b32"/>
      <path d="M56 78 Q80 62 104 78 Q80 94 56 78" fill="#c9a227" fill-opacity="0.35"/>
      <rect x="62" y="70" width="36" height="18" fill="#241810" stroke="#c9a227" stroke-width="1"/>
    </g>
    <rect x="6" y="68" width="24" height="44" fill="#2c1d14"/>
    <rect x="10" y="74" width="16" height="6" fill="#c9a66b"/><rect x="10" y="86" width="16" height="6" fill="#8f6a3d"/>
    <rect x="130" y="68" width="24" height="44" fill="#2c1d14"/>
    <rect x="134" y="74" width="16" height="6" fill="#d7b56d"/><rect x="134" y="86" width="16" height="6" fill="#8f6a3d"/>`,
  billiard_room: `
    <defs>
      <pattern id="billiardWood" width="18" height="7" patternUnits="userSpaceOnUse">
        <rect width="18" height="7" fill="#4a3424"/>
        <path d="M0 3.5 H18" stroke="#3a281c" stroke-width="1"/>
      </pattern>
      <filter id="bilShadow" x="-15%" y="-15%" width="130%" height="130%">
        <feDropShadow dx="1.5" dy="2" stdDeviation="1.3" flood-opacity="0.4"/>
      </filter>
    </defs>
    <rect width="160" height="120" fill="url(#billiardWood)"/>
    <rect x="0" y="0" width="160" height="12" fill="#3a281c"/>
    <rect x="0" y="0" width="10" height="120" fill="#322218"/>
    <rect x="150" y="0" width="10" height="120" fill="#322218"/>
    <rect x="14" y="16" width="20" height="16" fill="#2c1d14" stroke="#c9a227" stroke-width="1"/>
    <rect x="126" y="16" width="20" height="16" fill="#2c1d14" stroke="#c9a227" stroke-width="1"/>
    <g filter="url(#bilShadow)">
      <rect x="20" y="36" width="120" height="56" rx="7" fill="#b8922e" stroke="#6b5328" stroke-width="2"/>
      <rect x="26" y="42" width="108" height="44" rx="5" fill="#2f6b3a"/>
      <rect x="30" y="46" width="100" height="36" rx="3" fill="#3f8a4c" fill-opacity="0.35"/>
      <circle cx="46" cy="60" r="5" fill="#f5f5f5"/><circle cx="76" cy="54" r="5" fill="#c41e3a"/>
      <circle cx="102" cy="64" r="5" fill="#202c4c"/><circle cx="118" cy="52" r="5" fill="#c9a227"/>
    </g>
    <rect x="16" y="82" width="9" height="18" fill="#5a4632"/><rect x="135" y="82" width="9" height="18" fill="#5a4632"/>
    <rect x="128" y="18" width="4" height="42" fill="#e8d9b8" transform="rotate(22 130 39)"/>
    <rect x="136" y="20" width="4" height="40" fill="#c9a66b" transform="rotate(14 138 40)"/>
    <rect x="18" y="100" width="28" height="8" fill="#3a281c"/>`,
  dining_room: `
    <defs>
      <pattern id="dinWood" width="20" height="8" patternUnits="userSpaceOnUse">
        <rect width="20" height="8" fill="#7a5733"/>
        <path d="M0 4 H20" stroke="#654828" stroke-width="1"/>
      </pattern>
      <filter id="dinShadow" x="-15%" y="-15%" width="130%" height="130%">
        <feDropShadow dx="1" dy="2" stdDeviation="1.3" flood-opacity="0.4"/>
      </filter>
    </defs>
    <rect width="160" height="120" fill="url(#dinWood)"/>
    <rect x="0" y="0" width="160" height="12" fill="#5a3f24"/>
    <rect x="0" y="0" width="10" height="120" fill="#4a3420"/>
    <rect x="150" y="0" width="10" height="120" fill="#4a3420"/>
    <g filter="url(#dinShadow)">
      <rect x="18" y="20" width="124" height="82" fill="#3a2218" stroke="#1a100a" stroke-width="2"/>
      <rect x="26" y="28" width="108" height="66" fill="#5a3424"/>
      <path d="M34 36 H126 M34 48 H126" stroke="#c9a227" stroke-opacity="0.25" stroke-width="1"/>
      <ellipse cx="80" cy="66" rx="48" ry="26" fill="#241810" stroke="#c9a227" stroke-width="2.5"/>
      <ellipse cx="80" cy="66" rx="36" ry="18" fill="#4a3728"/>
      <circle cx="80" cy="60" r="5" fill="#e7c76a"/><rect x="78" y="48" width="4" height="12" fill="#c9a227"/>
    </g>
    <rect x="28" y="38" width="13" height="15" fill="#5a4632"/><rect x="119" y="38" width="13" height="15" fill="#5a4632"/>
    <rect x="28" y="78" width="13" height="15" fill="#5a4632"/><rect x="119" y="78" width="13" height="15" fill="#5a4632"/>
    <rect x="68" y="34" width="13" height="15" fill="#5a4632"/><rect x="79" y="84" width="13" height="15" fill="#5a4632"/>
    <rect x="14" y="18" width="14" height="18" fill="#2c1d14" stroke="#c9a227" stroke-width="1"/>`,
  conservatory: `
    <defs>
      <pattern id="consStone" width="22" height="16" patternUnits="userSpaceOnUse">
        <rect width="22" height="16" fill="#9aa59a"/>
        <path d="M0 16 Q11 10 22 16" fill="none" stroke="#7f8c7f" stroke-width="1"/>
        <path d="M4 4 Q10 8 16 3" fill="none" stroke="#b8c4b8" stroke-width="1"/>
      </pattern>
      <filter id="consShadow" x="-15%" y="-15%" width="130%" height="130%">
        <feDropShadow dx="1" dy="2" stdDeviation="1.2" flood-opacity="0.35"/>
      </filter>
    </defs>
    <rect width="160" height="120" fill="url(#consStone)"/>
    <rect x="0" y="0" width="160" height="10" fill="#7a8a7a"/>
    <path d="M6 102 L80 14 L154 102 Z" fill="#c5d6c5" stroke="#4a6a4a" stroke-width="2.5"/>
    <path d="M80 14 L80 102 M42 58 L118 58 M28 80 L132 80" stroke="#6a8a6a" stroke-width="1.5"/>
    <g filter="url(#consShadow)">
      <circle cx="80" cy="74" r="30" fill="#c9a227" stroke="#6b5328" stroke-width="3"/>
      <circle cx="80" cy="74" r="20" fill="#2f6b3a"/>
      <circle cx="80" cy="74" r="11" fill="#4caf68"/>
      <circle cx="72" cy="68" r="5" fill="#6bcf7a"/><circle cx="90" cy="72" r="6" fill="#3f8a4c"/>
      <circle cx="80" cy="82" r="4" fill="#7ed68a"/>
    </g>
    <rect x="18" y="88" width="18" height="24" fill="#2f6b3a"/><circle cx="27" cy="82" r="11" fill="#4caf68"/>
    <rect x="124" y="88" width="18" height="24" fill="#2f6b3a"/><circle cx="133" cy="82" r="11" fill="#4caf68"/>
    <rect x="8" y="20" width="14" height="28" fill="#8fb89a" stroke="#4a6a4a" stroke-width="1"/>
    <rect x="138" y="20" width="14" height="28" fill="#8fb89a" stroke="#4a6a4a" stroke-width="1"/>`,
  ballroom: `
    <defs>
      <pattern id="ballDiamond" width="18" height="18" patternUnits="userSpaceOnUse">
        <rect width="18" height="18" fill="#e8d9b8"/>
        <path d="M9 0 L18 9 L9 18 L0 9 Z" fill="#d7c4a0"/>
      </pattern>
      <filter id="ballShadow" x="-15%" y="-15%" width="130%" height="130%">
        <feDropShadow dx="1" dy="2" stdDeviation="1.3" flood-opacity="0.35"/>
      </filter>
    </defs>
    <rect width="160" height="120" fill="url(#ballDiamond)"/>
    <rect x="0" y="0" width="160" height="12" fill="#c9b896"/>
    <rect x="0" y="0" width="10" height="120" fill="#b9a888"/>
    <rect x="150" y="0" width="10" height="120" fill="#b9a888"/>
    <rect x="16" y="16" width="16" height="20" fill="#8b7355" stroke="#c9a227" stroke-width="1"/>
    <rect x="128" y="16" width="16" height="20" fill="#8b7355" stroke="#c9a227" stroke-width="1"/>
    <ellipse cx="80" cy="86" rx="52" ry="24" fill="#efe4cc" stroke="#c9a227" stroke-width="2"/>
    <g filter="url(#ballShadow)" transform="translate(46 26) rotate(-16)">
      <rect x="0" y="26" width="74" height="20" rx="5" fill="#e7c76a" stroke="#6b5328" stroke-width="1.5"/>
      <path d="M10 26 C10 6 32 2 40 26" fill="none" stroke="#e7c76a" stroke-width="7"/>
      <circle cx="10" cy="26" r="6" fill="#d4b45a"/>
      <rect x="54" y="16" width="20" height="12" fill="#c9a227"/>
      <circle cx="74" cy="22" r="5" fill="#e7c76a"/>
      <rect x="28" y="48" width="14" height="10" fill="#8b7355"/>
    </g>
    <rect x="18" y="40" width="10" height="36" fill="#8b7355"/>
    <rect x="132" y="40" width="10" height="36" fill="#8b7355"/>
    <circle cx="80" cy="18" r="6" fill="#e7c76a"/>`,
  kitchen: `
    <defs>
      <pattern id="kitchenBrick" width="12" height="7" patternUnits="userSpaceOnUse">
        <rect width="12" height="7" fill="#b85a45"/>
        <path d="M0 7 H12 M6 0 V7" stroke="#9a4636" stroke-width="1"/>
      </pattern>
      <filter id="kitShadow" x="-15%" y="-15%" width="130%" height="130%">
        <feDropShadow dx="1" dy="2" stdDeviation="1.2" flood-opacity="0.35"/>
      </filter>
    </defs>
    <rect width="160" height="120" fill="url(#kitchenBrick)"/>
    <rect x="0" y="0" width="160" height="10" fill="#9a4636"/>
    <g filter="url(#kitShadow)">
      <rect x="8" y="12" width="144" height="30" fill="#efe6d6" stroke="#9a9080" stroke-width="1.5"/>
      <rect x="14" y="18" width="24" height="18" fill="#d7cfc2"/>
      <rect x="42" y="18" width="24" height="18" fill="#d7cfc2"/>
      <rect x="70" y="18" width="24" height="18" fill="#a8bfd4"/>
      <rect x="98" y="18" width="24" height="18" fill="#d7cfc2"/>
      <rect x="126" y="18" width="20" height="18" fill="#c9c2b6"/>
      <circle cx="82" cy="27" r="3" fill="#6a7684"/><circle cx="90" cy="27" r="3" fill="#6a7684"/>
      <rect x="34" y="52" width="92" height="46" fill="#f4ebe0" stroke="#8a8070" stroke-width="2"/>
      <rect x="42" y="60" width="76" height="30" fill="#d7c4a3"/>
      <circle cx="58" cy="75" r="3.5" fill="#6a7684"/><circle cx="80" cy="75" r="3.5" fill="#6a7684"/>
      <circle cx="102" cy="75" r="3.5" fill="#6a7684"/>
    </g>
    <rect x="10" y="72" width="20" height="36" fill="#8d9aa8" stroke="#6a7684" stroke-width="1"/>
    <rect x="130" y="72" width="20" height="36" fill="#8d9aa8" stroke="#6a7684" stroke-width="1"/>
    <rect x="14" y="78" width="12" height="8" fill="#c5d0da"/><rect x="134" y="78" width="12" height="8" fill="#c5d0da"/>
    <rect x="8" y="48" width="16" height="12" fill="#c9a66b"/>`,
};

function roomArtSvg(roomId) {
  const body = ROOM_ART[roomId];
  if (!body) return "";
  return `<svg viewBox="0 0 160 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${body}</svg>`;
}

let myPlayerId = null;
let gamePlayers = [];
let activePlayerId = null;
let turnPhase = null;
let stateVersion = 0;
let eliminatedPlayerIds = [];
let gameOver = false;
let characterPositions = [];
let legalMoves = [];
let actionLog = [];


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
  const list = $("game-player-list");
  list.replaceChildren();
  for (const player of players) {
    const li = document.createElement("li");
    const you = player.id === myPlayerId ? " (you)" : "";
    const active = !gameOver && player.id === activePlayerId ? " — active" : "";
    const out = eliminatedPlayerIds.includes(player.id) ? " (eliminated)" : "";
    li.textContent = `${CHARACTER_NAMES[player.characterId]} - ${player.displayName}${you}${active}${out}`;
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
      const startText = START_LABELS[cell.locationId];
      if (startText) {
        const start = document.createElement("div");
        start.className = "start-label";
        start.textContent = startText;
        el.appendChild(start);
      }
    } else {
      el.className = "board-cell board-cell--room";
      el.dataset.locationId = cell.locationId;
      if (cell.room) el.dataset.room = cell.room;

      const secretCorner = SECRET_PASSAGE_CORNER[cell.locationId];
      if (secretCorner) {
        const mark = document.createElement("div");
        mark.className = `secret-mark secret-mark--${secretCorner}`;
        mark.title = "Secret passage";
        mark.innerHTML = SECRET_MARK_SVG;
        el.appendChild(mark);
      }

      if (cell.room) {
        const art = document.createElement("div");
        art.className = "room-art";
        art.innerHTML = roomArtSvg(cell.room);
        el.appendChild(art);
      }

      const plaque = document.createElement("div");
      plaque.className = "room-plaque";
      plaque.textContent = cell.title;
      el.appendChild(plaque);
    }

    const tokens = document.createElement("div");
    tokens.className = "board-tokens";
    for (const characterId of tokensByLocation.get(cell.locationId) || []) {
      const style = TOKEN_STYLE[characterId] || { short: "?", color: "#444" };
      const token = document.createElement("span");
      token.className = "token";
      token.textContent = style.short;
      token.title = CHARACTER_NAMES[characterId] || characterId;
      token.style.background = style.color;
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
  if (params.get("previewBoard") !== "1") return;

  homeView.hidden = true;
  nameField.hidden = true;
  boards.hidden = true;
  lobbyView.hidden = true;
  gameView.hidden = false;
  $("game-view-id").textContent = "preview";
  turnStatus.textContent = "Board graphics preview";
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
  renderBoard();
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

function buildChecklist() {
  checklistBody.replaceChildren();
  const sections = [
    ["Who", Object.keys(CHARACTER_NAMES)],
    ["What", WEAPON_IDS],
    ["Where", ROOM_IDS],
  ];
  for (const [heading, ids] of sections) {
    const section = document.createElement("div");
    section.className = "checklist-section";
    const h4 = document.createElement("h4");
    h4.textContent = heading;
    section.appendChild(h4);
    for (const id of ids) {
      const label = document.createElement("label");
      const input = document.createElement("input");
      input.type = "checkbox";
      input.dataset.checklistId = id;
      label.append(input, document.createTextNode(cardName({ id })));
      section.appendChild(label);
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
  buildChecklist();
  legalMoves = [];
  showGameScreen(payload.gameId, payload.players);
  renderHand(payload.hand);
  applyPublicState(payload);
  clearMoveUi();
  appendActionLog("Game started.");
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