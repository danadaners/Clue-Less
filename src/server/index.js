import path from "node:path";
import http from "node:http";
import express from "express";
import { Server } from "socket.io";
import { randomInt } from "crypto";
import { CLIENT, PRIVATE, PUBLIC, ERROR_CODES } from "../shared/messages.js";
import { admitPlayer } from "./session/admitPlayer.js";
import {
  bindResumeToken,
  buildStateSnapshot,
  clearGameSessions,
  pauseForDisconnect,
  resumePlayer,
  unbindResumeToken,
} from "./session/reconnect.js";
import { SUSPECT_IDS } from "./game/catalog.js";
import { Lobby } from "./game/Lobby.js";
import {
  beginPlay,
  canEndTurn,
  canSuggest,
  declareNoWinner,
  endTurn,
  listLegalMovesForPlayer,
  movePlayer,
  getActivePlayerId,
} from "./game/play.js";
import { createDeck, createSolution, dealCards } from "./game/cards.js";
import { GAME_PHASE, TURN_PHASE } from "./game/turn.js";
import { makeSuggestion, submitDisproval, makeAccusation } from "./game/suggestion.js";
import { recordEvent, eventsVisibleTo, toClient } from "./game/eventLog.js";
import { pathToFileURL } from "node:url";

  export const PORT = Number(process.env.PORT) || 3000;
// Default 0.0.0.0 for deploy (Render). For local Windows port conflicts with
// Cursor owning 127.0.0.1, override: $env:HOST="127.0.0.1"; npm start
const HOST = process.env.HOST || "0.0.0.0";
export const games = new Map();
export const sessionsByToken = new Map();
export const app = express();

// run only when launched directly
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {

  app.use(express.static(path.join(import.meta.dirname, "..", "client")));
  app.use(
    "/shared",
    express.static(path.join(import.meta.dirname, "..", "shared")),
  );

  startGameServer(PORT);
}

export function createGameServer() {
  const server = http.createServer(app);
  const io = new Server(server);

  function gameList() {
    return [...games.entries()].map(([gameId, game]) => {
      const host =
        game.players.get(game.hostId) ?? [...game.players.values()][0];
      return {
        gameId,
        host: host?.displayName ?? "Unknown",
        playerCount: game.players.size,
      };
    });
  }

  // Keeps the games list up to date
  function broadcastGameList() {
    io.emit("gameList", gameList());
  }

  // Sends a PUBLIC.LOBBY_UPDATE to all players in a given gameId.
  function sendPlayers(gameId) {
    const game = games.get(gameId);
    if (!game || game.started) {
      return;
    }
    const players = [...game.players.values()].map((player) => ({
      id: player.id,
      displayName: player.displayName,
      characterId: player.characterId ?? null,
      isHost: player.id === game.hostId,
    }));

    const taken = new Set(players.map((p) => p.characterId).filter(Boolean));
    const availableCharacters = SUSPECT_IDS.filter((c) => !taken.has(c));
    const canStart = game.lobby.canStart(players.length);
    io.to(gameId).emit(PUBLIC.LOBBY_UPDATE, { gameId, players, availableCharacters, canStart });
  }

  function sendMessageToPlayer(gameId, playerId, message) {
    const game = games.get(gameId);
    const player = game?.players.get(playerId);
    player?.socket?.emit(PRIVATE.MESSAGE, { message });
  }

  function clearSocketGame(socket) {
    if (!socket) return;
    const gameId = socket.data.gameId;
    if (gameId) {
      socket.leave(gameId);
    }
    delete socket.data.gameId;
    delete socket.data.playerId;
  }

  /** Cancel an in-progress game (intentional leave, or reconnect grace expired). */
  function cancelInProgressGame(gameId, playerId, { reason = "left", displayName } = {}) {
    const game = games.get(gameId);
    if (!game) return { removed: false };

    const name = displayName ?? game.players.get(playerId)?.displayName ?? "a player";
    for (const p of game.players.values()) {
      if (p.reconnectTimer) {
        clearTimeout(p.reconnectTimer);
        p.reconnectTimer = null;
      }
    }
    clearGameSessions(sessionsByToken, game.players);
    io.to(gameId).emit(PUBLIC.GAME_CANCELLED_DISCONNECT, {
      gameId,
      playerId,
      displayName: name,
      reason,
    });
    for (const p of game.players.values()) {
      clearSocketGame(p.socket);
    }
    games.delete(gameId);
    broadcastGameList();
    console.log(`Server: game ${gameId} cancelled (${name} ${reason})`);
    return { removed: true, cancelled: true };
  }

  /**
   * Leave lobby or abandon an in-progress game.
   * Lobby: remove this seat.
   * In progress (intentional leave): cancel for everyone.
   * Mid-game tab close uses handleInGameDisconnect instead (60s grace).
   */
  function removePlayerFromGame(gameId, playerId, { reason = "left" } = {}) {
    const game = games.get(gameId);
    if (!game) {
      return { removed: false };
    }

    const player = game.players.get(playerId);
    if (!player) {
      return { removed: false };
    }

    const displayName = player.displayName;

    if (game.started) {
      return cancelInProgressGame(gameId, playerId, { reason, displayName });
    }

    unbindResumeToken(sessionsByToken, player.resumeToken);
    if (player.reconnectTimer) {
      clearTimeout(player.reconnectTimer);
      player.reconnectTimer = null;
    }
    game.players.delete(playerId);
    game.lobby.removePlayer(playerId);
    clearSocketGame(player.socket);

    if (game.players.size === 0) {
      games.delete(gameId);
      broadcastGameList();
      console.log(`Server: lobby ${gameId} closed (empty after ${displayName} ${reason})`);
      return { removed: true, closed: true };
    }

    if (game.hostId === playerId) {
      const remainingIds = [...game.players.keys()];
      game.lobby.reassignHost(remainingIds);
      game.hostId = game.lobby.hostPlayerId;
      console.log(`Server: host left ${gameId}; new host is ${game.hostId}`);
    }

    sendPlayers(gameId);
    broadcastGameList();
    console.log(`Server: ${displayName} ${reason} lobby ${gameId}`);
    return { removed: true };
  }

  /** Mid-game disconnect: pause and give 60s to reconnect (UC-12). */
  function handleInGameDisconnect(gameId, playerId) {
    const game = games.get(gameId);
    if (!game?.started) return;
    if (game.phase === GAME_PHASE.ENDED) return;

    const player = game.players.get(playerId);
    if (!player || player.connected === false) return;

    const { deadline } = pauseForDisconnect(game, playerId, (expiredPlayerId) => {
      const still = games.get(gameId);
      if (!still?.started) return;
      if (still.phase === GAME_PHASE.ENDED) return;
      const seat = still.players.get(expiredPlayerId);
      if (!seat || seat.connected) return;
      // Target acceptance: grace expiry ends without a winner (not lobby cancel).
      for (const p of still.players.values()) {
        if (p.reconnectTimer) {
          clearTimeout(p.reconnectTimer);
          p.reconnectTimer = null;
        }
      }
      still.paused = false;
      still.disconnectDeadline = null;
      still.phase = GAME_PHASE.ENDED;
      const ended = declareNoWinner(still, "reconnect_timeout");
      logEvent(gameId, { kind: "no_winner", solution: ended.solution, reason: "reconnect_timeout" });
      io.to(gameId).emit(PUBLIC.GAME_ENDED_NO_WINNER, {
        solution: ended.solution,
        reason: "reconnect_timeout",
        displayName: seat.displayName,
        playerId: expiredPlayerId,
      });
      broadcastGameState(gameId);
      console.log(
        `Server: game ${gameId} ended with no winner (${seat.displayName} reconnect grace expired)`,
      );
    });

    io.to(gameId).emit(PUBLIC.PLAYER_DISCONNECTED, {
      gameId,
      playerId,
      displayName: player.displayName,
      reconnectDeadline: deadline,
    });
    broadcastGameState(gameId, {
      paused: true,
      disconnectDeadline: deadline,
      lastAction: { kind: "disconnect", playerId, displayName: player.displayName },
    });
    logEvent(gameId, { kind: "disconnect", playerId });
    console.log(
      `Server: ${player.displayName} disconnected from ${gameId}; paused until ${new Date(deadline).toISOString()}`,
    );
  }

  function snapshotHelpers() {
    return {
      getActivePlayerId,
      listLegalMovesForPlayer,
      canEndTurn,
      canSuggest,
      TURN_PHASE,
      GAME_PHASE,
    };
  }

  /** Public in-progress snapshot for game_state_update. */
  function publicGameState(gameId, game) {
    return {
      gameId,
      activePlayerId: getActivePlayerId(game),
      turnPhase: game.turnPhase,
      stateVersion: game.stateVersion ?? 0,
      characterPositions: game.board.getCharacterPositions(),
      phase: game.phase,
      paused: game.paused === true,
      disconnectDeadline: game.disconnectDeadline ?? null,
      eliminatedPlayerIds: game.turnOrder.filter((e) => e.eliminated).map((e) => e.playerId),
      connectedPlayerIds: [...game.players.values()]
        .filter((p) => p.connected !== false)
        .map((p) => p.id),
    };
  }

  /** Private event to one player in a game. */
  /**
   * Add an entry to the game's event log and send it out:
   * to everyone in the game, or only to visibleTo for a private entry.
   */
  function logEvent(gameId, entry, { visibleTo } = {}) {
    const game = games.get(gameId);
    if (!game) return;
    const stored = recordEvent(game, entry, { visibleTo });
    if (visibleTo) {
      sendTo(game, visibleTo, PUBLIC.EVENT_LOGGED, toClient(stored));
    } else {
      io.to(gameId).emit(PUBLIC.EVENT_LOGGED, toClient(stored));
    }
  }

  function sendTo(game, playerId, event, payload) {
    game.players.get(playerId)?.socket?.emit(event, payload);
  }

  /**
   * Runs a Game Logic call for this socket's in-progress game.
   * Rule errors go back to the sender instead of crashing the server.
   */
  function withGame(socket, callback, fn) {
    const reply = typeof callback === "function" ? callback : () => {};
    const { gameId, playerId } = socket.data;
    const game = games.get(gameId);
    if (!game?.started || !game.board) {
      return reply({ ok: false, code: ERROR_CODES.ACTION_NOT_ALLOWED, error: "Game is not in progress." });
    }
    try {
      fn(game, gameId, playerId, reply);
    } catch (err) {
      if (!err.code) console.error(err); // a bug, not a rule violation
      reply({ ok: false, code: err.code ?? ERROR_CODES.ACTION_NOT_ALLOWED, error: err.message });
    }
  }

  function broadcastGameState(gameId, extra = {}) {
    const game = games.get(gameId);
    if (!game?.board) {
      return;
    }
    const state = { ...publicGameState(gameId, game), ...extra };
    io.to(gameId).emit(PUBLIC.GAME_STATE_UPDATE, state);

    // Active player also gets their current legal moves privately (not while paused).
    if (
      game.phase === GAME_PHASE.IN_PROGRESS &&
      !game.paused &&
      state.activePlayerId
    ) {
      const active = game.players.get(state.activePlayerId);
      if (active?.socket) {
        active.socket.emit(PRIVATE.PLAYER_VIEW_UPDATE, {
          gameId,
          activePlayerId: state.activePlayerId,
          turnPhase: state.turnPhase,
          stateVersion: state.stateVersion,
          legalMoves:
            state.turnPhase === TURN_PHASE.AWAITING_MOVE
            ? listLegalMovesForPlayer(game, state.activePlayerId)
            : [],
          // after moving, or when blocked with no legal move (loses the move)
          canEndTurn: canEndTurn(game, state.activePlayerId),
          canSuggest: canSuggest(game, state.activePlayerId)
        });
      }
    }
  }

  // Set up io information
  io.on("connection", (socket) => {
    socket.emit("gameList", gameList());
    socket.on(CLIENT.CREATE_GAME, ({ displayName }, callback) => {
      displayName = String(displayName || "")
        .trim()
        .slice(0, 24);

      if (!displayName) {
        return callback({ ok: false, error: "Name is required." });
      }
      if (socket.data.gameId) {
        return callback({ ok: false, error: "You are already in a game. Leave it first." });
      }

      const gameId = generateGameId();
      console.log(
        `Communication: calling Session.admitPlayer for ${displayName} in game ${gameId}`,
      );
      const { playerId, resumeToken } = admitPlayer({ gameId, displayName });

      const players = new Map();
      players.set(playerId, {
        id: playerId,
        displayName,
        socket,
        resumeToken,
        connected: true,
      });
      games.set(gameId, { hostId: playerId, players, lobby: new Lobby(playerId), started: false });
      bindResumeToken(sessionsByToken, resumeToken, gameId, playerId);

      socket.data.gameId = gameId;
      socket.data.playerId = playerId;
      socket.join(gameId);

      callback({ ok: true, gameId, playerId, displayName, resumeToken });
      console.log(`Server: Game ${gameId} created by ${displayName}`);
      sendPlayers(gameId);
      broadcastGameList();
    });

    socket.on(CLIENT.JOIN_GAME, ({ displayName, gameId } = {}, callback) => {
      displayName = String(displayName || "")
        .trim()
        .slice(0, 24);
      gameId = String(gameId || "")
        .trim()
        .toUpperCase();

      if (!displayName) {
        return callback({ ok: false, error: "Name is required." });
      }
      if (!gameId) {
        return callback({ ok: false, error: "Game ID is required." });
      }
      if (socket.data.gameId) {
        return callback({ ok: false, error: "You are already in a game." });
      }

      const game = games.get(gameId);
      if (!game) {
        return callback({ ok: false, error: "Game not found." });
      }
      if (game.started) {
        return callback({ ok: false, error: "That game has already started." });
      }
      if (game.players.size >= 6)
      {
        return callback({ ok: false, error: "That game already has the maximum number of players."});
      }

      console.log(
        `Communication: calling Session.admitPlayer for ${displayName} in game ${gameId}`,
      );
      const { playerId, resumeToken } = admitPlayer({ gameId, displayName });
      game.players.set(playerId, {
        id: playerId,
        displayName,
        socket,
        resumeToken,
        connected: true,
      });
      bindResumeToken(sessionsByToken, resumeToken, gameId, playerId);
      socket.data.gameId = gameId;
      socket.data.playerId = playerId;
      socket.join(gameId);

      callback({ ok: true, gameId, playerId, resumeToken });
      console.log(`Server: ${displayName} joined game ${gameId}`);
      sendPlayers(gameId);

      const message = `${displayName} has joined your game!`
      sendMessageToPlayer(gameId, game.hostId, message);
      broadcastGameList();
    });

    socket.on(CLIENT.LEAVE_GAME, (_payload, callback) => {
      const { gameId, playerId } = socket.data;
      if (!gameId || !playerId) {
        return callback?.({ ok: false, error: "You are not in a game." });
      }
      const result = removePlayerFromGame(gameId, playerId, { reason: "left" });
      clearSocketGame(socket);
      callback?.({ ok: true, ...result });
    });

    // UC-12: reclaim a mid-game seat with the private resumeToken.
    socket.on(CLIENT.RECONNECT_SESSION, ({ resumeToken } = {}, callback) => {
      const reply = typeof callback === "function" ? callback : () => {};
      resumeToken = String(resumeToken || "").trim();
      if (!resumeToken) {
        return reply({
          ok: false,
          code: ERROR_CODES.BAD_REQUEST,
          error: "resumeToken is required.",
        });
      }
      if (socket.data.gameId) {
        return reply({
          ok: false,
          code: ERROR_CODES.ALREADY_JOINED,
          error: "You are already in a game.",
        });
      }

      const seat = sessionsByToken.get(resumeToken);
      if (!seat) {
        return reply({
          ok: false,
          code: ERROR_CODES.SESSION_EXPIRED,
          error: "That session expired or was never started.",
        });
      }

      const game = games.get(seat.gameId);
      const player = game?.players.get(seat.playerId);
      if (
        !game?.started ||
        !game.board ||
        !player ||
        player.resumeToken !== resumeToken ||
        game.phase === GAME_PHASE.ENDED
      ) {
        unbindResumeToken(sessionsByToken, resumeToken);
        return reply({
          ok: false,
          code: ERROR_CODES.SESSION_EXPIRED,
          error: "That game is no longer available to resume.",
        });
      }

      const resumed = resumePlayer(game, seat.playerId, socket);
      if (!resumed.ok) {
        return reply({ ok: false, code: resumed.code, error: resumed.error });
      }

      socket.data.gameId = seat.gameId;
      socket.data.playerId = seat.playerId;
      socket.join(seat.gameId);

      const snapshot = buildStateSnapshot(
        game,
        seat.gameId,
        seat.playerId,
        snapshotHelpers(),
      );

      reply({ ok: true, gameId: seat.gameId, playerId: seat.playerId });
      socket.emit(PRIVATE.RECONNECT_SUCCESS, {
        gameId: seat.gameId,
        playerId: seat.playerId,
        paused: snapshot.paused,
        disconnectDeadline: snapshot.disconnectDeadline,
      });
      snapshot.eventLog = eventsVisibleTo(game, seat.playerId);
      socket.emit(PRIVATE.STATE_SNAPSHOT, snapshot);

      io.to(seat.gameId).emit(PUBLIC.PLAYER_RECONNECTED, {
        gameId: seat.gameId,
        playerId: seat.playerId,
        displayName: player.displayName,
        paused: resumed.paused,
      });
      broadcastGameState(seat.gameId, {
        lastAction: {
          kind: "reconnect",
          playerId: seat.playerId,
          displayName: player.displayName,
        },
      });
      logEvent(seat.gameId, { kind: "reconnect", playerId: seat.playerId });
      console.log(`Server: ${player.displayName} reconnected to ${seat.gameId}`);
    });

    socket.on("disconnect", () => {
      const { gameId, playerId } = socket.data;
      if (!gameId || !playerId) {
        return;
      }
      const game = games.get(gameId);
      if (!game) return;

      // Another tab may have already taken this seat — don't treat that as leave.
      const player = game.players.get(playerId);
      if (player?.socket && player.socket.id !== socket.id) {
        return;
      }

      if (game.started) {
        handleInGameDisconnect(gameId, playerId);
        return;
      }
      // Lobby: drop the seat so refresh does not leave a ghost player.
      removePlayerFromGame(gameId, playerId, { reason: "disconnected" });
    });

    socket.on(CLIENT.SELECT_CHARACTER, ({ characterId } = {}, callback) => {
      const { gameId, playerId } = socket.data;
      const game = games.get(gameId);
      if (!game) {
        return callback({ ok: false, error: "Join a game first." });
      }
      if (game.started) {
        return callback({ ok: false, error: "The game has already started." });
      }
      if (!SUSPECT_IDS.includes(characterId)) {
        return callback({ ok: false, error: "Unknown character." });
      }

      console.log(`Communication: calling Lobby.selectCharacter(${characterId}) in game ${gameId}`);
      try {
        game.lobby.selectCharacter(playerId, characterId);
      } catch (err) {
        return callback({ ok: false, error: err.message });
      }
      game.players.get(playerId).characterId = characterId;

      callback({ ok: true, characterId });
      console.log(`Server: ${game.players.get(playerId).displayName} selected ${characterId}`);
      sendPlayers(gameId);
    });

    // Host start: lobby checks, board + turn order (beginPlay), then deal cards.
    socket.on(CLIENT.START_GAME, (_payload, callback) => {
      const { gameId, playerId } = socket.data;
      const game = games.get(gameId);
      if (!game) {
        return callback({ ok: false, error: "Join a game first." });
      }
      if (playerId !== game.hostId) {
        return callback({ ok: false, code: ERROR_CODES.NOT_HOST, error: "Only the host can start the game." });
      }
      if (!game.lobby.canStart(game.players.size)) {
        return callback({
          ok: false,
          code: ERROR_CODES.START_NOT_READY,
          error: "Need 3-6 players, and everyone must choose a character.",
        });
      }

      let play;
      try {
        play = beginPlay(game);
      } catch (err) {
        return callback({ ok: false, code: err.code, error: err.message });
      }

      game.started = true;
      callback({ ok: true });
      console.log(
        `Server: game ${gameId} started; activePlayer=${play.activePlayerId}`,
      );

      // Deal in turn order (set by beginPlay)
      const players = game.turnOrder.map(({ playerId }) => game.players.get(playerId));
      
      const { solution, rest } = createSolution(createDeck());
      game.solution = solution; // stays on the server, never sent to clients
      dealCards(rest, players);

      // Everyone sees how many cards each player has, but not which cards
      const publicPlayers = players.map(({ id, displayName, characterId, hand }) => ({
        id,
        displayName,
        characterId,
        cardCount: hand.length,
      }));

      // game_started is private (SRS B.4): each player gets only their own hand
      for (const player of players) {
        player.socket.emit(PRIVATE.GAME_STARTED, {
          gameId,
          players: publicPlayers,
          activePlayerId: play.activePlayerId,
          turnPhase: play.turnPhase,
          characterPositions: play.characterPositions,
          stateVersion: game.stateVersion ?? 0,
          hand: player.hand,
        });
      }
      logEvent(gameId, { kind: "game_started", activePlayerId: play.activePlayerId });
      broadcastGameState(gameId);
      broadcastGameList();
    });

    socket.on(CLIENT.MOVE_PLAYER, (payload = {}, callback) => {
      const { gameId, playerId } = socket.data;
      const game = games.get(gameId);
      if (!game?.started || !game.board) {
        return callback?.({ ok: false, error: "Game is not in progress." });
      }

      try {
        const result = movePlayer(game, playerId, {
          moveType: payload.moveType,
          destinationId: payload.destinationId,
        });
        callback?.({ ok: true, ...result });
        console.log(
          `Server: ${game.players.get(playerId).displayName} moved (${payload.moveType})`,
        );
        broadcastGameState(gameId, {
          lastAction: {
            kind: "move",
            playerId,
            moveType: payload.moveType,
            destinationId: payload.destinationId,
          },
        });
      logEvent(gameId, {
        kind: "move",
        playerId,
        moveType: payload.moveType,
        destinationId: payload.destinationId,
      });
      } catch (err) {
        return callback?.({
          ok: false,
          code: err.code || ERROR_CODES.ACTION_NOT_ALLOWED,
          error: err.message,
        });
      }
    });

    socket.on(CLIENT.END_TURN, (_payload, callback) => {
      const { gameId, playerId } = socket.data;
      const game = games.get(gameId);
      if (!game?.started || !game.board) {
        return callback?.({ ok: false, error: "Game is not in progress." });
      }

      try {
        const result = endTurn(game, playerId);
        callback?.({ ok: true, ...result });
        console.log(
          `Server: ${game.players.get(playerId).displayName} ended turn; active=${result.activePlayerId}`,
        );
        broadcastGameState(gameId, {
          lastAction: { kind: "turn", playerId, activePlayerId: result.activePlayerId },
        });
      logEvent(gameId, { kind: "turn", playerId, activePlayerId: result.activePlayerId });
      } catch (err) {
        return callback?.({
          ok: false,
          code: err.code || ERROR_CODES.ACTION_NOT_ALLOWED,
          error: err.message,
        });
      }
    });

    // UC-06: suggestion. Everyone sees what was suggested; only the asked player
    // learns which of their cards match.
    socket.on(CLIENT.MAKE_SUGGESTION, (payload, callback) => {
      withGame(socket, callback, (game, gameId, playerId, reply) => {
        console.log(`Communication: calling makeSuggestion for ${playerId} in game ${gameId}`);
        const { suggestion, disprover, matchingCardIds } = makeSuggestion(game, playerId, payload);
        reply({ ok: true });

        broadcastGameState(gameId, {
          lastAction: { kind: "suggestion", ...suggestion, askedPlayerId: disprover?.id ?? null },
        });
      logEvent(gameId, {
        kind: "suggestion",
        suggesterId: suggestion.suggesterId,
        suspectId: suggestion.suspectId,
        weaponId: suggestion.weaponId,
        roomId: suggestion.roomId,
      });
        if (disprover) {
          sendTo(game, disprover.id, PRIVATE.DISPROVAL_REQUEST, { ...suggestion, matchingCardIds });
        } else {
          io.to(gameId).emit(PUBLIC.DISPROVAL_PUBLIC, { suggesterId: playerId, disproverId: null });
        logEvent(gameId, { kind: "no_disproval", suggesterId: playerId });
        }
      });
    });

    // UC-07/08: the asked player shows one card, privately, to the suggester.
    socket.on(CLIENT.SUBMIT_DISPROVAL, (payload, callback) => {
      withGame(socket, callback, (game, gameId, playerId, reply) => {
        console.log(`Communication: calling submitDisproval for ${playerId} in game ${gameId}`);
        const { suggestion, disproverId, card } = submitDisproval(game, playerId, payload);
        reply({ ok: true });

        sendTo(game, suggestion.suggesterId, PRIVATE.DISPROVAL_RESULT, { disproverId, card });
        // everyone sees who disproved, not which card
        io.to(gameId).emit(PUBLIC.DISPROVAL_PUBLIC, { suggesterId: suggestion.suggesterId, disproverId });
      logEvent(gameId, { kind: "disproval", suggesterId: suggestion.suggesterId, disproverId });
      // only the suggester's log says which card was shown
      logEvent(
        gameId,
        { kind: "card_shown", disproverId, cardId: card.id, category: card.category },
        { visibleTo: suggestion.suggesterId },
      );
        broadcastGameState(gameId);
      });
    });

    // UC-09: accusation. Correct wins; wrong eliminates the player.
    socket.on(CLIENT.MAKE_ACCUSATION, (payload, callback) => {
      withGame(socket, callback, (game, gameId, playerId, reply) => {
        console.log(`Communication: calling makeAccusation for ${playerId} in game ${gameId}`);
        const result = makeAccusation(game, playerId, payload);
        reply({ ok: true, correct: result.correct });

        if (result.correct) {
          io.to(gameId).emit(PUBLIC.GAME_WON, { winnerId: playerId, solution: result.solution });
        logEvent(gameId, { kind: "won", playerId, solution: result.solution });
          return;
        }
        const { suspectId, weaponId, roomId } = payload;
        io.to(gameId).emit(PUBLIC.ACCUSATION_RESULT, { playerId, correct: false, suspectId, weaponId, roomId });
      logEvent(gameId, { kind: "accusation_wrong", playerId, suspectId, weaponId, roomId });
        if (result.everyoneEliminated) {
          io.to(gameId).emit(PUBLIC.GAME_ENDED_NO_WINNER, { solution: result.solution });
        logEvent(gameId, { kind: "no_winner", solution: result.solution });
        } else {
          broadcastGameState(gameId, { lastAction: { kind: "accusation", playerId, correct: false } });
        }
      });
    });
  });
  return {server, io};
}

export function startGameServer(port) {
  const {server, io} = createGameServer();
    server.on("error", (err) => {
  if (err.code === "EADDRINUSE") {
    console.error(
      `Port ${PORT} on ${HOST} is already in use.\n` +
        `Free the listener, or pick another port, e.g.:\n` +
        `  PowerShell:  $env:PORT=3002; npm start\n` +
        `  cmd.exe:     set PORT=3002&& npm start`,
    );
    process.exit(1);
  }
  throw err;
});

server.listen(port, HOST, () => {
  const urlHost = HOST === "0.0.0.0" || HOST === "::" ? "localhost" : HOST;
    console.log(`Server running at http://${urlHost}:${port}`);
  });

  return { server, io };
}


/**
 * Helpers
 */


// Leaves out characters that are easy to mix up: 0/O, 1/I/L
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function generateGameId() {
  let id;
  do {
    id = "";
    for (let i = 0; i < 4; i++) {
      id += ALPHABET[randomInt(ALPHABET.length)];
    }
  } while (games.has(id)); // try again if it's already taken
  return id;
}