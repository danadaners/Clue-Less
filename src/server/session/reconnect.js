/**
 * In-progress reconnection helpers (Design §3.5 / UC-12).
 *
 * Lobby disconnects still drop the seat. Mid-game disconnects pause the game
 * and start a 60s grace; reconnect with a valid resumeToken resumes play.
 */

/** Override with RECONNECT_GRACE_MS (milliseconds) for tests / local smoke. */
export function getReconnectGraceMs() {
  return Math.max(1_000, Number(process.env.RECONNECT_GRACE_MS) || 60_000);
}

/** Snapshot at module load (smoke scripts may still import this name). */
export const RECONNECT_GRACE_MS = getReconnectGraceMs();

/**
 * Register or refresh the resume-token → seat mapping.
 * @param {Map<string, { gameId: string, playerId: string }>} sessionsByToken
 */
export function bindResumeToken(sessionsByToken, resumeToken, gameId, playerId) {
  sessionsByToken.set(resumeToken, { gameId, playerId });
}

/**
 * @param {Map<string, { gameId: string, playerId: string }>} sessionsByToken
 */
export function unbindResumeToken(sessionsByToken, resumeToken) {
  if (resumeToken) sessionsByToken.delete(resumeToken);
}

/**
 * Drop every resume token that points at seats in this game.
 * @param {Map<string, { gameId: string, playerId: string }>} sessionsByToken
 * @param {Map<string, object>} players
 */
export function clearGameSessions(sessionsByToken, players) {
  for (const player of players.values()) {
    unbindResumeToken(sessionsByToken, player.resumeToken);
  }
}

/**
 * Pause play after a mid-game disconnect and schedule cancel if they don't return.
 *
 * @returns {{ paused: boolean, deadline: number }}
 */
export function pauseForDisconnect(game, playerId, onGraceExpired) {
  const player = game.players.get(playerId);
  if (!player) return { paused: game.paused === true, deadline: game.disconnectDeadline ?? null };

  player.connected = false;
  player.socket = null;

  game.paused = true;
  const deadline = Date.now() + getReconnectGraceMs();
  game.disconnectDeadline = Math.max(game.disconnectDeadline ?? 0, deadline);

  if (player.reconnectTimer) {
    clearTimeout(player.reconnectTimer);
  }
  // Fire against this seat's own grace window (not a shared max deadline).
  const seatDeadline = deadline;
  const delayMs = Math.max(0, seatDeadline - Date.now());
  player.reconnectTimer = setTimeout(() => {
    player.reconnectTimer = null;
    // Only cancel if this seat is still disconnected.
    if (player.connected) return;
    onGraceExpired(playerId);
  }, delayMs);

  return { paused: true, deadline: game.disconnectDeadline };
}

/**
 * Re-attach a socket to an existing mid-game seat.
 * @returns {{ ok: true } | { ok: false, code: string, error: string }}
 */
export function resumePlayer(game, playerId, socket) {
  const player = game.players.get(playerId);
  if (!player) {
    return { ok: false, code: "SESSION_EXPIRED", error: "That session is no longer in the game." };
  }
  if (player.reconnectTimer) {
    clearTimeout(player.reconnectTimer);
    player.reconnectTimer = null;
  }

  // Point the seat at the new socket first so the old socket's disconnect
  // handler sees a different socket id and does not re-pause this seat.
  const previousSocket = player.socket;
  player.socket = socket;
  player.connected = true;

  if (previousSocket && previousSocket.id !== socket.id) {
    try {
      previousSocket.emit("error", {
        code: "SESSION_EXPIRED",
        error: "You reconnected from another tab.",
      });
      previousSocket.disconnect(true);
    } catch {
      // Old socket may already be gone.
    }
  }

  const anyoneGone = [...game.players.values()].some((p) => !p.connected);
  if (!anyoneGone) {
    game.paused = false;
    game.disconnectDeadline = null;
  }

  return { ok: true, paused: game.paused === true, disconnectDeadline: game.disconnectDeadline };
}

/**
 * Private snapshot so a reconnected client can rebuild the full game view.
 */
export function buildStateSnapshot(game, gameId, playerId, {
  getActivePlayerId,
  listLegalMovesForPlayer,
  canEndTurn,
  canSuggest,
  TURN_PHASE,
  GAME_PHASE,
}) {
  const player = game.players.get(playerId);
  const players = game.turnOrder.map(({ playerId: id }) => {
    const p = game.players.get(id);
    return {
      id,
      displayName: p.displayName,
      characterId: p.characterId,
      cardCount: p.hand?.length ?? 0,
      connected: p.connected !== false,
    };
  });

  const activePlayerId = getActivePlayerId(game);
  const mine = activePlayerId === playerId && !game.paused;
  const pending = game.pendingSuggestion;
  const awaitingMyDisproof =
    pending &&
    game.turnPhase === TURN_PHASE.AWAITING_DISPROVAL &&
    pending.askedPlayerId === playerId;

  return {
    gameId,
    players,
    hand: player?.hand ?? [],
    activePlayerId,
    turnPhase: game.turnPhase,
    characterPositions: game.board.getCharacterPositions(),
    stateVersion: game.stateVersion ?? 0,
    phase: game.phase,
    paused: game.paused === true,
    disconnectDeadline: game.disconnectDeadline ?? null,
    eliminatedPlayerIds: game.turnOrder
      .filter((e) => e.eliminated)
      .map((e) => e.playerId),
    legalMoves: mine && game.turnPhase === TURN_PHASE.AWAITING_MOVE
      ? listLegalMovesForPlayer(game, playerId)
      : [],
    canEndTurn: mine ? canEndTurn(game, playerId) : false,
    canSuggest: mine ? canSuggest(game, playerId) : false,
    pendingDisproval: awaitingMyDisproof
      ? {
          suggesterId: pending.suggesterId,
          suspectId: pending.suspectId,
          weaponId: pending.weaponId,
          roomId: pending.roomId,
          matchingCardIds: pending.matchingCardIds ?? [],
        }
      : null,
    gameEnded: game.phase === GAME_PHASE.ENDED,
  };
}
