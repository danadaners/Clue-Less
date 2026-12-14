/**
 * Smoke-test mid-game reconnection against a running server.
 * Usage: node scripts/reconnect-smoke.mjs
 */
import { io } from "socket.io-client";
import { CLIENT, PRIVATE, PUBLIC } from "../src/shared/messages.js";

const URL = process.env.CLUE_URL || "http://localhost:3000";
const CHARACTERS = ["miss_scarlet", "colonel_mustard", "mrs_white"];

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function once(socket, event, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(
      () => reject(new Error(`Timeout waiting for ${event}`)),
      timeoutMs,
    );
    socket.once(event, (payload) => {
      clearTimeout(t);
      resolve(payload);
    });
  });
}

function emitAck(socket, event, payload = {}, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(
      () => reject(new Error(`Timeout on ${event} ack`)),
      timeoutMs,
    );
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
    resumeToken: null,
    gameId: null,
    hand: null,
    legalMoves: [],
    paused: false,
    cancelled: false,
    lastError: null,
  };

  socket.on(PRIVATE.GAME_STARTED, (payload) => {
    state.hand = payload.hand;
    state.gameId = payload.gameId;
  });
  socket.on(PUBLIC.GAME_STATE_UPDATE, (payload) => {
    state.paused = Boolean(payload.paused);
  });
  socket.on(PRIVATE.PLAYER_VIEW_UPDATE, (payload) => {
    state.legalMoves = payload.legalMoves || [];
    state.paused = Boolean(payload.paused);
  });
  socket.on(PRIVATE.STATE_SNAPSHOT, (payload) => {
    state.hand = payload.hand;
    state.legalMoves = payload.legalMoves || [];
    state.paused = Boolean(payload.paused);
    state.gameId = payload.gameId;
  });
  socket.on(PUBLIC.GAME_CANCELLED_DISCONNECT, () => {
    state.cancelled = true;
  });
  socket.on(PRIVATE.ERROR, (err) => {
    state.lastError = err;
  });

  return new Promise((resolve, reject) => {
    socket.on("connect", () => resolve(state));
    socket.on("connect_error", reject);
  });
}

async function reconnectPlayer(prev) {
  const socket = io(URL, { transports: ["websocket"], forceNew: true });
  const state = {
    ...prev,
    socket,
    cancelled: false,
    lastError: null,
    legalMoves: [],
  };

  socket.on(PUBLIC.GAME_STATE_UPDATE, (payload) => {
    state.paused = Boolean(payload.paused);
  });
  socket.on(PRIVATE.PLAYER_VIEW_UPDATE, (payload) => {
    state.legalMoves = payload.legalMoves || [];
    state.paused = Boolean(payload.paused);
  });
  socket.on(PRIVATE.STATE_SNAPSHOT, (payload) => {
    state.hand = payload.hand;
    state.legalMoves = payload.legalMoves || [];
    state.paused = Boolean(payload.paused);
    state.gameId = payload.gameId;
  });
  socket.on(PUBLIC.GAME_CANCELLED_DISCONNECT, () => {
    state.cancelled = true;
  });

  await new Promise((resolve, reject) => {
    socket.on("connect", resolve);
    socket.on("connect_error", reject);
  });

  const snapshotWait = once(socket, PRIVATE.STATE_SNAPSHOT, 8000);
  const res = await emitAck(socket, CLIENT.RECONNECT_SESSION, {
    resumeToken: prev.resumeToken,
  });
  if (!res?.ok) {
    socket.close();
    throw new Error(`reconnect failed for ${prev.name}: ${res?.error || "unknown"}`);
  }
  await snapshotWait;
  state.playerId = res.playerId;
  return state;
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

const results = [];

function pass(name) {
  results.push({ name, ok: true });
  console.log(`PASS  ${name}`);
}

function fail(name, err) {
  results.push({ name, ok: false, error: String(err?.message || err) });
  console.error(`FAIL  ${name}: ${err?.message || err}`);
}

async function setupGame() {
  const host = await connectPlayer("Alpha");
  const p2 = await connectPlayer("Bravo");
  const p3 = await connectPlayer("Charlie");

  const created = await emitAck(host.socket, CLIENT.CREATE_GAME, {
    displayName: host.name,
  });
  assert(created?.ok, `create failed: ${created?.error}`);
  host.playerId = created.playerId;
  host.resumeToken = created.resumeToken;
  host.gameId = created.gameId;

  for (const [player, characterId] of [
    [host, CHARACTERS[0]],
    [p2, CHARACTERS[1]],
    [p3, CHARACTERS[2]],
  ]) {
    if (player !== host) {
      const joined = await emitAck(player.socket, CLIENT.JOIN_GAME, {
        displayName: player.name,
        gameId: host.gameId,
      });
      assert(joined?.ok, `${player.name} join failed: ${joined?.error}`);
      player.playerId = joined.playerId;
      player.resumeToken = joined.resumeToken;
      player.gameId = joined.gameId;
    }
    const sel = await emitAck(player.socket, CLIENT.SELECT_CHARACTER, {
      characterId,
    });
    assert(sel?.ok, `${player.name} select failed: ${sel?.error}`);
  }

  const startedWait = Promise.all([
    once(host.socket, PRIVATE.GAME_STARTED),
    once(p2.socket, PRIVATE.GAME_STARTED),
    once(p3.socket, PRIVATE.GAME_STARTED),
  ]);
  const start = await emitAck(host.socket, CLIENT.START_GAME, {});
  assert(start?.ok, `start failed: ${start?.error}`);
  await startedWait;

  assert(host.resumeToken && p2.resumeToken && p3.resumeToken, "missing resume tokens");
  return { host, p2, p3, gameId: host.gameId };
}

async function moveIfPossible(player) {
  await sleep(200);
  const view = await new Promise((resolve) => {
    const onView = (payload) => {
      player.socket.off(PRIVATE.PLAYER_VIEW_UPDATE, onView);
      resolve(payload);
    };
    player.socket.on(PRIVATE.PLAYER_VIEW_UPDATE, onView);
    // Nudge: request may already have been sent; also try end-turn path later
    setTimeout(() => resolve({ legalMoves: player.legalMoves || [] }), 800);
  });
  const moves = view.legalMoves || player.legalMoves || [];
  if (!moves.length) return false;
  const move = moves[0];
  const res = await emitAck(player.socket, CLIENT.MOVE_PLAYER, {
    moveType: move.moveType,
    destinationId: move.destinationId,
  });
  return Boolean(res?.ok);
}

async function run() {
  console.log(`Connecting to ${URL}...\n`);

  // --- Case 1: disconnect + reconnect same seat ---
  try {
    const { host, p2, p3 } = await setupGame();
    await sleep(300);

    // Disconnect non-host mid-game
    const token = p2.resumeToken;
    const id = p2.playerId;
    p2.socket.close();
    await sleep(400);

    const pausedSeen = await new Promise((resolve) => {
      const onState = (payload) => {
        if (payload.paused) {
          host.socket.off(PUBLIC.GAME_STATE_UPDATE, onState);
          resolve(true);
        }
      };
      host.socket.on(PUBLIC.GAME_STATE_UPDATE, onState);
      setTimeout(() => resolve(host.paused === true), 2000);
    });
    assert(pausedSeen, "host never saw paused=true after disconnect");

    // Actions while paused should fail
    const moveWhilePaused = await emitAck(host.socket, CLIENT.MOVE_PLAYER, {
      moveType: "adjacent",
      destinationId: "room:hall",
    });
    assert(
      !moveWhilePaused?.ok,
      "expected move during pause to be rejected",
    );

    const p2b = await reconnectPlayer({
      name: p2.name,
      resumeToken: token,
      playerId: id,
      gameId: p2.gameId,
    });
    assert(p2b.playerId === id, "reconnected with different playerId");
    await sleep(400);
    assert(p2b.cancelled === false, "game cancelled after successful reconnect");

    // Host should unpause once everyone is back
    await sleep(300);
    assert(
      host.paused === false || p2b.paused === false,
      "game still paused after all players reconnected",
    );

    host.socket.close();
    p3.socket.close();
    p2b.socket.close();
    pass("disconnect then reconnect restores seat and unpauses");
  } catch (err) {
    fail("disconnect then reconnect restores seat and unpauses", err);
  }

  // --- Case 2: play a move, then reconnect active player ---
  try {
    const { host, p2, p3 } = await setupGame();
    await sleep(400);

    // Scarlet (host) is first — try a move
    await moveIfPossible(host);
    await sleep(200);

    const token = host.resumeToken;
    const id = host.playerId;
    host.socket.close();
    await sleep(400);

    const host2 = await reconnectPlayer({
      name: host.name,
      resumeToken: token,
      playerId: id,
      gameId: host.gameId,
    });
    assert(Array.isArray(host2.hand), "snapshot missing hand");
    assert(host2.hand.length > 0, "reconnected hand empty");
    assert(host2.playerId === id, "active player id changed");

    // After reconnect, if still their turn and not paused, moves should work again
    await sleep(500);
    if (!host2.paused && (host2.legalMoves?.length || 0) >= 0) {
      // just ensure emit doesn't crash server
      const end = await emitAck(host2.socket, CLIENT.END_TURN, {});
      // may or may not be allowed depending on phase — must not hang/crash
      assert(end !== undefined, "end_turn returned nothing");
    }

    host2.socket.close();
    p2.socket.close();
    p3.socket.close();
    pass("reconnect after move keeps hand/seat; server stays up");
  } catch (err) {
    fail("reconnect after move keeps hand/seat; server stays up", err);
  }

  // --- Case 3: double disconnect, reconnect one, then the other ---
  try {
    const { host, p2, p3 } = await setupGame();
    await sleep(300);

    const t2 = p2.resumeToken;
    const t3 = p3.resumeToken;
    const id2 = p2.playerId;
    const id3 = p3.playerId;
    p2.socket.close();
    p3.socket.close();
    await sleep(500);

    const p2b = await reconnectPlayer({
      name: p2.name,
      resumeToken: t2,
      playerId: id2,
      gameId: host.gameId,
    });
    assert(p2b.paused === true, "expected still paused while Charlie missing");

    const p3b = await reconnectPlayer({
      name: p3.name,
      resumeToken: t3,
      playerId: id3,
      gameId: host.gameId,
    });
    await sleep(400);
    assert(
      p3b.paused === false && p2b.paused === false,
      "expected unpaused after both return",
    );

    host.socket.close();
    p2b.socket.close();
    p3b.socket.close();
    pass("two disconnects; sequential reconnects unpause only when all back");
  } catch (err) {
    fail("two disconnects; sequential reconnects unpause only when all back", err);
  }

  // --- Case 4: bad token / leave then reconnect should fail ---
  try {
    const { host, p2, p3 } = await setupGame();
    await sleep(200);

    const bad = await emitAck(host.socket, CLIENT.RECONNECT_SESSION, {
      resumeToken: "not-a-real-token",
    });
    assert(!bad?.ok, "bad token should fail");

    const leave = await emitAck(p2.socket, CLIENT.LEAVE_GAME, {});
    assert(leave?.ok, `leave failed: ${leave?.error}`);
    await sleep(300);
    assert(host.cancelled === true, "expected cancel after intentional mid-game leave");

    const ghost = io(URL, { transports: ["websocket"], forceNew: true });
    await new Promise((resolve, reject) => {
      ghost.on("connect", resolve);
      ghost.on("connect_error", reject);
    });
    const again = await emitAck(ghost, CLIENT.RECONNECT_SESSION, {
      resumeToken: p2.resumeToken,
    });
    assert(!again?.ok, "resume after leave/cancel should fail");
    ghost.close();
    host.socket.close();
    p3.socket.close();
    pass("bad token and post-leave resume are rejected");
  } catch (err) {
    fail("bad token and post-leave resume are rejected", err);
  }

  // --- Case 5: reconnect while another player still connected (no cascade) ---
  try {
    const { host, p2, p3 } = await setupGame();
    await sleep(300);
    const token = p3.resumeToken;
    const id = p3.playerId;
    p3.socket.close();
    await sleep(400);

    const p3b = await reconnectPlayer({
      name: p3.name,
      resumeToken: token,
      playerId: id,
      gameId: host.gameId,
    });
    await sleep(300);
    assert(host.socket.connected, "host socket dropped during p3 reconnect");
    assert(p2.socket.connected, "p2 socket dropped during p3 reconnect");
    assert(p3b.socket.connected, "reconnector not connected");
    assert(!host.cancelled && !p2.cancelled, "game cancelled unexpectedly");

    host.socket.close();
    p2.socket.close();
    p3b.socket.close();
    pass("single-player reconnect does not drop other seats");
  } catch (err) {
    fail("single-player reconnect does not drop other seats", err);
  }

  // --- Case 6: after reconnect, active player can still take a turn ---
  try {
    const { host, p2, p3 } = await setupGame();
    await sleep(300);

    const token = host.resumeToken;
    const id = host.playerId;
    host.socket.close();
    await sleep(400);
    const host2 = await reconnectPlayer({
      name: host.name,
      resumeToken: token,
      playerId: id,
      gameId: host.gameId,
    });
    await sleep(500);
    assert(host2.paused === false, "still paused after sole disconnect returned");

    // Wait briefly for player_view_update after unpause broadcast
    await sleep(300);
    let moved = await moveIfPossible(host2);
    if (!moved && host2.legalMoves?.length) {
      moved = await moveIfPossible(host2);
    }
    // If Scarlet had zero legal moves, ending turn is the valid play.
    if (!moved) {
      const end = await emitAck(host2.socket, CLIENT.END_TURN, {});
      assert(end?.ok, `could not move or end turn after reconnect: ${end?.error}`);
    }

    // Non-disconnected peers still in game
    assert(p2.socket.connected && p3.socket.connected, "peers lost during post-reconnect play");
    assert(!p2.cancelled && !p3.cancelled, "game cancelled during post-reconnect play");

    host2.socket.close();
    p2.socket.close();
    p3.socket.close();
    pass("after reconnect, active player can move or end turn");
  } catch (err) {
    fail("after reconnect, active player can move or end turn", err);
  }

  // --- Case 7: grace expiry ends without a winner (requires short RECONNECT_GRACE_MS) ---
  try {
    const graceMs = Number(process.env.RECONNECT_GRACE_MS) || 60_000;
    if (graceMs > 8_000) {
      console.log(
        `SKIP  grace expiry ends without winner (set RECONNECT_GRACE_MS<=5000 to run; current=${graceMs})`,
      );
    } else {
      const { host, p2, p3 } = await setupGame();
      await sleep(200);
      const endedWait = once(host.socket, PUBLIC.GAME_ENDED_NO_WINNER, graceMs + 5000);
      p2.socket.close();
      const ended = await endedWait;
      assert(ended?.reason === "reconnect_timeout", "expected reconnect_timeout no-winner end");
      assert(ended?.solution, "expected solution reveal on grace expiry");
      host.socket.close();
      p3.socket.close();
      pass("grace expiry ends without winner");
    }
  } catch (err) {
    fail("grace expiry ends without winner", err);
  }

  const failed = results.filter((r) => !r.ok);
  console.log(
    `\n${results.length - failed.length}/${results.length} passed` +
      (failed.length ? `, ${failed.length} failed` : ""),
  );
  process.exit(failed.length ? 1 : 0);
}

run().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
