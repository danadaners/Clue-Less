/**
 * Multiplayer play simulation (3–6 seats) against a running server.
 * Usage: node scripts/play-simulation.mjs
 * Env: CLUE_URL=http://localhost:3002
 */
import { io } from "socket.io-client";
import { CLIENT, PRIVATE, PUBLIC } from "../src/shared/messages.js";
import { SUSPECT_IDS, WEAPON_IDS, ROOM_IDS } from "../src/server/game/catalog.js";

const URL = process.env.CLUE_URL || "http://localhost:3002";
const CHARACTERS = [...SUSPECT_IDS];
const NAMES = ["Alpha", "Bravo", "Charlie", "Delta", "Echo", "Foxtrot"];

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

function once(socket, event, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`Timeout waiting for ${event}`)), timeoutMs);
    socket.once(event, (payload) => {
      clearTimeout(t);
      resolve(payload);
    });
  });
}

function emitAck(socket, event, payload = {}, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`Timeout on ${event} ack`)), timeoutMs);
    socket.emit(event, payload, (res) => {
      clearTimeout(t);
      resolve(res);
    });
  });
}

function connectPlayer(name) {
  const socket = io(URL, { transports: ["websocket"], forceNew: true });
  const state = {
    name,
    socket,
    playerId: null,
    gameId: null,
    hand: [],
    legalMoves: [],
    canEndTurn: false,
    canSuggest: false,
    activePlayerId: null,
    turnPhase: null,
    characterPositions: [],
    won: false,
    endedNoWinner: false,
    lastDisproof: null,
    pendingDisproval: null,
  };

  socket.on(PRIVATE.GAME_STARTED, (payload) => {
    state.hand = payload.hand || [];
    state.gameId = payload.gameId;
  });
  socket.on(PUBLIC.GAME_STATE_UPDATE, (payload) => {
    state.activePlayerId = payload.activePlayerId;
    state.turnPhase = payload.turnPhase;
    state.characterPositions = payload.characterPositions || [];
  });
  socket.on(PRIVATE.PLAYER_VIEW_UPDATE, (payload) => {
    state.legalMoves = payload.legalMoves || [];
    state.canEndTurn = Boolean(payload.canEndTurn);
    state.canSuggest = Boolean(payload.canSuggest);
    state.activePlayerId = payload.activePlayerId;
    state.turnPhase = payload.turnPhase;
  });
  socket.on(PRIVATE.DISPROVAL_REQUEST, (payload) => {
    state.pendingDisproval = payload;
  });
  socket.on(PRIVATE.DISPROVAL_RESULT, (payload) => {
    state.lastDisproof = payload;
  });
  socket.on(PUBLIC.GAME_WON, () => {
    state.won = true;
  });
  socket.on(PUBLIC.GAME_ENDED_NO_WINNER, () => {
    state.endedNoWinner = true;
  });

  return new Promise((resolve, reject) => {
    socket.on("connect", () => resolve(state));
    socket.on("connect_error", reject);
  });
}

function closeAll(players) {
  for (const p of players) {
    try {
      p.socket.close();
    } catch {
      // ignore
    }
  }
}

async function setupGame(playerCount) {
  assert(playerCount >= 3 && playerCount <= 6, "playerCount must be 3-6");
  const players = [];
  for (let i = 0; i < playerCount; i++) {
    players.push(await connectPlayer(NAMES[i]));
  }
  const host = players[0];

  const created = await emitAck(host.socket, CLIENT.CREATE_GAME, {
    displayName: host.name,
  });
  assert(created?.ok, `create failed: ${created?.error}`);
  host.playerId = created.playerId;
  host.gameId = created.gameId;

  for (let i = 0; i < players.length; i++) {
    const player = players[i];
    if (i > 0) {
      const joined = await emitAck(player.socket, CLIENT.JOIN_GAME, {
        displayName: player.name,
        gameId: host.gameId,
      });
      assert(joined?.ok, `${player.name} join failed: ${joined?.error}`);
      player.playerId = joined.playerId;
      player.gameId = joined.gameId;
    }
    const sel = await emitAck(player.socket, CLIENT.SELECT_CHARACTER, {
      characterId: CHARACTERS[i],
    });
    assert(sel?.ok, `${player.name} select failed: ${sel?.error}`);
  }

  const startedWait = Promise.all(players.map((p) => once(p.socket, PRIVATE.GAME_STARTED)));
  const start = await emitAck(host.socket, CLIENT.START_GAME, {});
  assert(start?.ok, `start failed: ${start?.error}`);
  await startedWait;
  await sleep(250);

  const totalCards = players.reduce((n, p) => n + (p.hand?.length || 0), 0);
  assert(totalCards === 18, `expected 18 dealt cards, got ${totalCards}`);
  for (const p of players) {
    assert(p.hand.length > 0, `${p.name} got an empty hand`);
  }

  return players;
}

function activePlayer(players) {
  const id = players.find((p) => p.activePlayerId)?.activePlayerId;
  return players.find((p) => p.playerId === id) || null;
}

async function waitForActiveView(player, timeoutMs = 4000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (player.activePlayerId === player.playerId) {
      if (player.legalMoves?.length || player.canEndTurn || player.canSuggest) {
        return;
      }
    }
    await sleep(100);
  }
}

async function playOneTurn(players) {
  const actor = activePlayer(players);
  assert(actor, "no active player");
  await waitForActiveView(actor);

  // Move when possible.
  if (actor.legalMoves?.length) {
    const move = actor.legalMoves[0];
    const res = await emitAck(actor.socket, CLIENT.MOVE_PLAYER, {
      moveType: move.moveType,
      destinationId: move.destinationId,
    });
    assert(res?.ok, `${actor.name} move failed: ${res?.error}`);
    await sleep(200);
  }

  // Suggest when allowed (in a room after moving in).
  if (actor.canSuggest) {
    const suspectId =
      SUSPECT_IDS.find((id) => id !== CHARACTERS[players.indexOf(actor)]) || SUSPECT_IDS[0];
    const weaponId = WEAPON_IDS[players.indexOf(actor) % WEAPON_IDS.length];
    const disproofWaiters = players.map((p) => {
      p.pendingDisproval = null;
      return p;
    });
    const suggest = await emitAck(actor.socket, CLIENT.MAKE_SUGGESTION, {
      suspectId,
      weaponId,
    });
    assert(suggest?.ok, `${actor.name} suggestion failed: ${suggest?.error}`);
    await sleep(300);

    const disprover = disproofWaiters.find((p) => p.pendingDisproval);
    if (disprover) {
      const cardId = disprover.pendingDisproval.matchingCardIds[0];
      const shown = await emitAck(disprover.socket, CLIENT.SUBMIT_DISPROVAL, { cardId });
      assert(shown?.ok, `${disprover.name} disproval failed: ${shown?.error}`);
      await sleep(200);
      assert(actor.lastDisproof?.card?.id === cardId, "suggester did not receive shown card");
    }
  }

  // End turn when allowed.
  await waitForActiveView(actor, 2000);
  if (actor.activePlayerId === actor.playerId) {
    const end = await emitAck(actor.socket, CLIENT.END_TURN, {});
    assert(end?.ok, `${actor.name} end_turn failed: ${end?.error}`);
    await sleep(200);
  }

  return actor.playerId;
}

async function simulatePlayerCount(playerCount) {
  const players = await setupGame(playerCount);
  const seenActive = new Set();
  const turns = Math.max(playerCount + 2, 5);

  for (let i = 0; i < turns; i++) {
    const before = activePlayer(players)?.playerId;
    const who = await playOneTurn(players);
    seenActive.add(who);
    const after = activePlayer(players)?.playerId;
    assert(after && after !== before, `turn did not advance after ${who}`);
  }

  // Wrong accusation should eliminate without crashing.
  const accuser = activePlayer(players);
  await waitForActiveView(accuser, 3000);
  if (accuser.legalMoves?.length) {
    const move = accuser.legalMoves[0];
    await emitAck(accuser.socket, CLIENT.MOVE_PLAYER, {
      moveType: move.moveType,
      destinationId: move.destinationId,
    });
    await sleep(150);
  }
  // Pick an accusation that is almost certainly wrong (fixed combo).
  const wrong = await emitAck(accuser.socket, CLIENT.MAKE_ACCUSATION, {
    suspectId: ROOM_IDS[0] ? SUSPECT_IDS[5] : SUSPECT_IDS[0],
    weaponId: WEAPON_IDS[5],
    roomId: ROOM_IDS[8],
  });
  assert(wrong?.ok, `accusation ack failed: ${wrong?.error}`);
  assert(wrong.correct === false, "unexpected instant win on fixed accusation");
  await sleep(250);

  // Game should still have an active player (someone else), unless everyone somehow lost.
  const stillGoing = players.some((p) => p.activePlayerId) || players.some((p) => p.endedNoWinner);
  assert(stillGoing, "game stalled after wrong accusation");

  closeAll(players);
  return {
    playerCount,
    turns,
    distinctActives: seenActive.size,
    hands: players.map((p) => p.hand.length),
  };
}

async function run() {
  console.log(`Play simulation against ${URL}\n`);
  const summary = [];
  for (const n of [3, 4, 5, 6]) {
    try {
      const result = await simulatePlayerCount(n);
      summary.push({ n, ok: true, ...result });
      console.log(
        `PASS  ${n}-player: ${result.turns} turns, actives=${result.distinctActives}, hands=[${result.hands.join(",")}]`,
      );
    } catch (err) {
      summary.push({ n, ok: false, error: String(err?.message || err) });
      console.error(`FAIL  ${n}-player: ${err?.message || err}`);
    }
  }

  const failed = summary.filter((s) => !s.ok);
  console.log("");
  if (failed.length) {
    console.error(`${failed.length}/${summary.length} simulations failed`);
    process.exitCode = 1;
  } else {
    console.log(`All ${summary.length} simulations passed (3–6 players).`);
  }
}

run().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
