import {before, after, describe, test, mock, afterEach } from 'node:test'
import http from "node:http";
import assert from 'node:assert/strict'
import express from "express";
import { beforeEach } from 'node:test'
import { admitPlayer } from "../../../src/server/session/admitPlayer.js"
import { games, createGameServer, generateGameId, sessionsByToken } from "../../../src/server/index.js"
import { Server } from "socket.io";
import { io as Client} from "socket.io-client"
import { Lobby } from "../../../src/server/game/Lobby.js";
import { CLIENT, PRIVATE, PUBLIC, ERROR_CODES } from "../../../src/shared/messages.js";
import { ROOM_IDS, SUSPECT_IDS, WEAPON_IDS } from '../../../src/server/game/catalog.js';
import { GAME_PHASE, TURN_PHASE, getActivePlayerId } from '../../../src/server/game/turn.js';
import { START_POSITIONS } from '../../../src/server/game/board.js';
import { listLegalMovesForPlayer } from '../../../src/server/game/play.js';
import e from 'express';

describe("Game Setup", () => {
    let io, serverSocket, hostSocket, server;
    let clients = []; // Store any additional players

    before(async () => {
        ({server, io} = createGameServer());
        io.on("connection", (socket) => { serverSocket = socket; });

        await new Promise((resolve) => {
            server.listen(0, () => {
                const url = `http://localhost:${server.address().port}`;
                hostSocket = Client(url);
                hostSocket.on("connect", resolve);
            });
        });

    });
    
    beforeEach( () => {
        clients = [];
        // gameId = generateGameId();
        // players = new Map();
        // const {playerId} = admitPlayer({gameId:gameId, displayName:"player1"});
        // players.set(playerId, { id: playerId, displayName: "player1", socket: clientSocket });
    });

    afterEach( () => {
        for(const c of clients) c.disconnect();
    })

    after(async () => {
        io.close();
        hostSocket?.disconnect();
        server.closeAllConnections();
        await new Promise((resolve) => server.close(resolve));
    })

    test("UC-01 Create game", async () => {
        const res = await emitAck(hostSocket, CLIENT.CREATE_GAME, {displayName: "host"});

        assert(res);
        assert(res.ok);
        assert.equal(typeof res.gameId, "string");
        assert.equal(res.gameId.length, 4);
        assert.equal(res.displayName, "host"); 

        assert(games.has(res.gameId));
        const game = games.get(res.gameId);
        assert.equal(game.players.size, 1);
        assert(game.players.has(res.playerId));
        assert.equal(game.hostId, res.playerId);
        assert.equal(game.started, false);
        assert.ok(game.lobby instanceof Lobby);

        const leave_game = await emitAck(hostSocket, CLIENT.LEAVE_GAME);
        assert(res.ok);

    });

    test("EF-01A Create game rejects empty name", async() => {
        const res = await emitAck(hostSocket, CLIENT.CREATE_GAME, {displayName: " "});
        assert.equal(res.ok, false);
    })
});

describe("Joining and starting a Game", () => {
    let game, gameId, hostId;
    let io, serverSocket, hostSocket, server;
    let clients = []; // Store any additional players

    before(async () => {
        ({server, io} = createGameServer());
        io.on("connection", (socket) => { serverSocket = socket; });

        await new Promise((resolve) => {
            server.listen(0, () => {
                const url = `http://localhost:${server.address().port}`;
                hostSocket = Client(url);
                hostSocket.on("connect", resolve);
            });
        });

        mock.method(console, "log", () => {}); // Suppress console logging since all the admitting of players makes it tough to read.

    });
    
    beforeEach( async () => {
        clients = [];

        // Host creates the game
        const res = await emitAck(hostSocket, CLIENT.CREATE_GAME, {displayName: "host"});
        assert(res.ok, `Failed to have host create and join game. ${res.error}`);
        gameId = res.gameId;
        game = games.get(res.gameId);
        hostId = res.playerId;
    });

    afterEach( async () => {
        for(const c of clients)
        {
            const disc = await emitAck(c, CLIENT.LEAVE_GAME);
            // assert(disc.ok, `Client failed to leave game. ${disc.error}`);
            c.disconnect();
        }
        const disc = await emitAck(hostSocket, CLIENT.LEAVE_GAME);
        // assert(disc.ok, `Host failed to leave game. ${disc.error}`);
    })

    after(async () => {
        io.close();
        hostSocket?.disconnect();
        server.closeAllConnections();
        await new Promise((resolve) => server.close(resolve));

        mock.restoreAll?.();
    })

    async function joinPlayer(i=0)
    {
        const c = Client(`http://localhost:${server.address().port}`);
        await waitFor(c, "connect");
        clients.push(c);
        
        const joined = await emitAck(c, CLIENT.JOIN_GAME, {displayName: `player${i}`, gameId});
        assert(joined.ok, `Player ${i} failed to join. ${joined.error}`);
        if(!joined.ok)
        {
            clients.pop().disconnect();
        }
        return c;
    }

    test("UC-02 Five players can join a game", async () => {
    // Players join
        for (let i = 2; i <= 6; i++)
        {
            await joinPlayer(i);
        }
        assert.equal(game.players.size, 6);
    });

    test("EF-02A Players cannot join with an invalid lobby ID.", async () => {
        const c = Client(`http://localhost:${server.address().port}`);
        await waitFor(c, "connect");
        
        const joined = await emitAck(c, CLIENT.JOIN_GAME, {displayName: `player2`, gameId: "0000"}); // Zeros are not part of the alphabet, so this is never a valid gameId.
        assert.equal(joined.ok, false,  "Player should be unable to join a game with an invalid Id.");
        c.disconnect();
    })

    test("EF-02B Players cannot join once the game already has six players", async () => {
        // Players join
        for (let i = 2; i <= 6; i++)
        {
            await joinPlayer(i);
        }
        assert.equal(game.players.size, 6);

        // Connect one more player, confirm it is a failure.
        const player7 = Client(`http://localhost:${server.address().port}`);
        await waitFor(player7, "connect");

        const joined = await emitAck(player7, CLIENT.JOIN_GAME, {displayName: `player7`, gameId});
        assert.equal(joined.ok, false, "Player 7 should be unable to join.");
        assert.equal(game.players.size, 6);

        player7.disconnect(); // Need to close or else the test hangs.
    });

    test("UC-03 Players can select characters.", async () => {
        // Select a character as the host.
        let resp = await emitAck(hostSocket, CLIENT.SELECT_CHARACTER, {characterId: SUSPECT_IDS[0]});
        assert(resp.ok, "Host failed to select character.");

        // Join a player, have them select a character.
        const p2 = await joinPlayer(2);
        resp = await emitAck(p2, CLIENT.SELECT_CHARACTER, {characterId: SUSPECT_IDS[1]});
        assert(resp.ok, "Player 2 failed to select a character.");
    })

    test("AF-03 Player can change their character", async () => {
        // Select a character as the host.
        let resp = await emitAck(hostSocket, CLIENT.SELECT_CHARACTER, {characterId: SUSPECT_IDS[0]});
        assert(resp.ok, "Host failed to select character.");
        
        // Host changes their character
        resp = await emitAck(hostSocket, CLIENT.SELECT_CHARACTER, {characterId: SUSPECT_IDS[1]});
        assert(resp.ok, "Host failed to select character.");

        // Join a player, have them select a character.
        const p2 = await joinPlayer(2);
        resp = await emitAck(p2, CLIENT.SELECT_CHARACTER, {characterId: SUSPECT_IDS[3]});
        assert(resp.ok, "Player 2 failed to select a character.");

        // Have player2 change their character (to the character that player 1 originally was!)
        resp = await emitAck(p2, CLIENT.SELECT_CHARACTER, {characterId: SUSPECT_IDS[0]});
        assert(resp.ok, "Player 2 failed to select a character.");
    })

    test("EF-03 Player selects character that is already taken.", async () => {
        // Select a character as the host.
        let resp = await emitAck(hostSocket, CLIENT.SELECT_CHARACTER, {characterId: SUSPECT_IDS[0]});
        assert(resp.ok, "Host failed to select character.");

        // Join a player, have them select the same character as player 1
        const p2 = await joinPlayer(2);
        resp = await emitAck(p2, CLIENT.SELECT_CHARACTER, {characterId: SUSPECT_IDS[0]});
        assert.equal(resp.ok, false, "Player 2 should be unable to select the same character as the host.");
    });
    
    test("UC-04 Game can be started after players join", async () => {
        // Players join
        for (let i = 2; i <= 6; i++)
        {
            await joinPlayer(i);
        }

        // Players select characters
        const everyone = [hostSocket, ...clients];
        for (let i = 0; i < everyone.length; i++)
        {
            const select = await emitAck(everyone[i], CLIENT.SELECT_CHARACTER, { characterId: SUSPECT_IDS[i]});
        }
        
        // Set up listeners
        const startedPromises = everyone.map((c) => waitFor(c, PRIVATE.GAME_STARTED));

        // Host starts game
        const res = await emitAck(hostSocket, CLIENT.START_GAME);
        assert(res.ok, `Host failed to start game. ${res.error}`);

        // Check on payloads sent to each player
        const payloads = await Promise.all(startedPromises);
        for(const p of payloads)
        {
            assert.equal(p.gameId, gameId);
            assert(Array.isArray(p.hand));
            assert(p.hand.length > 0);
            assert.equal(p.players.length, 6);
            assert.equal(p.activePlayerId, hostId); // Host was suspect_id[0], which is Miss Scarlet, who goes first 
            assert.equal(p.turnPhase, TURN_PHASE.AWAITING_MOVE);
        }
    });

    test("Game cannot be started with 2 or fewer players", async () => {
        // Host selects character
        let resp = await emitAck(hostSocket, CLIENT.SELECT_CHARACTER, {characterId: SUSPECT_IDS[0]});
        assert(resp.ok, "Host failed to select character.");

        // Attempt to start game with just host
        resp = await emitAck(hostSocket, CLIENT.START_GAME);
        assert.equal(resp.ok, false, "Host was able to start game while alone in lobby.");

        // Join player 2, attempt to start game
        const p2 = await joinPlayer(2);
        resp = await emitAck(p2, CLIENT.SELECT_CHARACTER, {characterId: SUSPECT_IDS[1]});
        assert(resp.ok, "Player 2 failed to select a character.");
        resp = await emitAck(hostSocket, CLIENT.START_GAME);
        assert.equal(resp.ok, false, "Host was able to start game with only one other player.");

        // Join player 3, attempt to start game
        const p3 = await joinPlayer(3);
        resp = await emitAck(p3, CLIENT.SELECT_CHARACTER, {characterId: SUSPECT_IDS[2]});
        assert(resp.ok, "Player 3 failed to select a character.");
        resp = await emitAck(hostSocket, CLIENT.START_GAME);
        assert(resp.ok, "Host should be able to start game after players have joined.");
    })

    test("EF-04A Game cannot be started if players do not select characters.", async() => {
        
        // Players join
        const p2 = await joinPlayer(2);
        const p3 = await joinPlayer(3);
        
        // Hos should be unable to start game
        let resp = await emitAck(hostSocket, CLIENT.START_GAME);
        assert.equal(resp.ok, false, "Host should be unable to start the game as no one has selected a character.");
        
        // Players select characters
        resp = await emitAck(hostSocket, CLIENT.SELECT_CHARACTER, {characterId: SUSPECT_IDS[0]});
        assert(resp.ok, "Host failed to select character.");
        resp = await emitAck(p2, CLIENT.SELECT_CHARACTER, {characterId: SUSPECT_IDS[1]});
        assert(resp.ok, "Player 2 failed to select a character.");
        resp = await emitAck(p3, CLIENT.SELECT_CHARACTER, {characterId: SUSPECT_IDS[2]});
        assert(resp.ok, "Player 3 failed to select a character.");

        // Game should be able to start
        resp = await emitAck(hostSocket, CLIENT.START_GAME);
        assert(resp.ok, "Host should be able to start game after players have joined.");

    });
});

describe("Playing a Game", () => {
    let game, gameId, hostId, everyone;
    let io, serverSocket, hostSocket, server;
    let clients = []; // Store any additional players

    before(async () => {
        ({server, io} = createGameServer());
        io.on("connection", (socket) => { serverSocket = socket; });

        await new Promise((resolve) => {
            server.listen(0, () => {
                const url = `http://localhost:${server.address().port}`;
                hostSocket = Client(url);
                hostSocket.on("connect", resolve);
            });
        });

    });
    
    // Before each test, a game is joined by six players, and then started
    beforeEach( async () => {
        clients = [];
        mock.method(console, "log", () => {}); // Suppress console logging since all the admitting of players makes it tough to read.
        
        // Host creates the game
        const res = await emitAck(hostSocket, CLIENT.CREATE_GAME, {displayName: "host"});
        assert(res.ok, `Failed to have host create and join game. ${res.error}`);
        gameId = res.gameId;
        game = games.get(res.gameId);
        hostId = res.playerId;

        // Host selects character
        let resp = await emitAck(hostSocket, CLIENT.SELECT_CHARACTER, {characterId: SUSPECT_IDS[0]});
        assert(resp.ok, "Host failed to select character.");

        // Join 5 players and select characters
        for(let i = 1; i < 6; i++)
        {
            const c = Client(`http://localhost:${server.address().port}`);
            await waitFor(c, "connect");
            
            const joined = await emitAck(c, CLIENT.JOIN_GAME, {displayName: `player${i}`, gameId});
            assert(joined.ok, `Player ${i} failed to join. ${joined.error}`);
            clients.push({
                socket: c,
                playerId: joined.playerId,
                resumeToken: joined.resumeToken
            });

            const selectedPlayer = await emitAck(c, CLIENT.SELECT_CHARACTER, {characterId: SUSPECT_IDS[i]});
            assert(selectedPlayer.ok, `Player${i} failed to select character. ${selectedPlayer.error}`);
        };

        everyone = [hostSocket, ...(clients.map(o => o.socket))];

        // Start game
        const start = await emitAck(hostSocket, CLIENT.START_GAME);
        assert(start.ok, `Failed to start game. ${start.error}`);

        // Clear everything out of the queue.
        for (const socket of everyone)
        {
                await flushSocket(socket);
        }

    });

    // All players leave game
    afterEach( async () => {
        for(const c of clients)
        {
            const disc = await emitAck(c.socket, CLIENT.LEAVE_GAME);
            // assert(disc.ok, `Client failed to leave game. ${disc.error}`);
            c.socket.disconnect();
        }
        const disc = await emitAck(hostSocket, CLIENT.LEAVE_GAME);
        // assert(disc.ok, `Host failed to leave game. ${disc.error}`);
        mock.restoreAll?.();
    })

    after(async () => {
        io.close();
        hostSocket?.disconnect();
        server.closeAllConnections();
        await new Promise((resolve) => server.close(resolve));

    })

    function socketForPlayer(playerId) {
        if (playerId === hostId) return hostSocket;
        return clients.find((c) => c.playerId === playerId)?.socket;
    }

    /** After a room entry, suggest (and disprove if needed) then end turn. */
    async function suggestThenEndTurn(activeSocket) {
        if (game.turnPhase === TURN_PHASE.AWAITING_SUGGESTION) {
            const blocked = await emitAck(activeSocket, CLIENT.END_TURN);
            assert.equal(blocked.ok, false, "End turn must fail while awaiting suggestion");

            const sug = await emitAck(activeSocket, CLIENT.MAKE_SUGGESTION, {
                suspectId: SUSPECT_IDS[1],
                weaponId: WEAPON_IDS[0],
            });
            assert(sug.ok, `Failed to make suggestion. ${sug.error}`);

            if (game.turnPhase === TURN_PHASE.AWAITING_DISPROVAL && game.pendingSuggestion) {
                const { askedPlayerId, matchingCardIds } = game.pendingSuggestion;
                const sock = socketForPlayer(askedPlayerId);
                assert(sock, "Missing disprover socket");
                const dis = await emitAck(sock, CLIENT.SUBMIT_DISPROVAL, {
                    cardId: matchingCardIds[0],
                });
                assert(dis.ok, `Failed to submit disproval. ${dis.error}`);
            }
        }

        const end = await emitAck(activeSocket, CLIENT.END_TURN);
        assert(end.ok, `Failed to end turn. ${end.error}`);
    }

    async function moveThenSuggestThenEnd(activeSocket, move) {
        const resp = await emitAck(activeSocket, CLIENT.MOVE_PLAYER, {
            moveType: move.moveType,
            destinationId: move.destinationId,
            expectedVersion: game.stateVersion,
        });
        assert(resp.ok, `Failed to move. ${resp.error}`);
        await suggestThenEndTurn(activeSocket);
    }

    test("UC-05 Player can move when it is their turn", async () => {

        // Listen for gamestate update
        const gameStateUpdatePromises = clients.map((c) => waitFor(c.socket, PUBLIC.GAME_STATE_UPDATE, 500));
        const hostPromise = waitFor(hostSocket, PRIVATE.PLAYER_VIEW_UPDATE);

        // Host (player1) moves
        const resp = await emitAck(hostSocket, CLIENT.MOVE_PLAYER, {moveType: "adjacent", destinationId: 'room:hall', expectedVersion: game.stateVersion});
        assert(resp.ok, `Host failed to move. ${resp.error}`);

        // Check that game state has been updated
        const hostPayload = await hostPromise;
        assert.equal(hostPayload.gameId, gameId);
        assert.equal(hostPayload.activePlayerId, hostId); // Player should still be able to suggest after this
        assert.equal(hostPayload.turnPhase, TURN_PHASE.AWAITING_SUGGESTION); // Player should be able to suggest after entering room
        assert(hostPayload.canSuggest);
        assert.equal(hostPayload.canEndTurn, false);

        // Check game board state
        assert.equal(game.board.tokenLocations.get(SUSPECT_IDS[0]), 'room:hall');
        for(let i = 1; i < 6; i++)
        {
            // Check other players are in starting locations
            assert.equal(game.board.tokenLocations.get(SUSPECT_IDS[i]), Object.entries(START_POSITIONS)[i][1]);
        }

        // Check that everyone got the update
        const payloads = await Promise.all(gameStateUpdatePromises);
        for (const p of payloads)
        {
            assert.equal(p.gameId, gameId);
            assert.equal(p.activePlayerId, hostId);
            assert.equal(p.turnPhase, TURN_PHASE.AWAITING_SUGGESTION);
            assert.equal(p.phase, GAME_PHASE.IN_PROGRESS);
        }

        // Suggestion required before ending turn
        await suggestThenEndTurn(hostSocket);
    })

    test("AF-05A Player in room moves", async () => {
        // Host moves into a room, must suggest, then end turn
        let resp = await emitAck(hostSocket, CLIENT.MOVE_PLAYER, {moveType: "adjacent", destinationId: 'room:hall', expectedVersion: game.stateVersion});
        assert(resp.ok, `Host failed to move. ${resp.error}`);
        await suggestThenEndTurn(hostSocket);

        // All other players move (into rooms from start hallways) then suggest/end
        for(let i = 1; i < 6; i++)
        {
            let moves = listLegalMovesForPlayer(game, getActivePlayerId(game));
            await moveThenSuggestThenEnd(clients[i-1].socket, moves[0]);
        }

        // Clean out host socket.
        await flushSocket(hostSocket, 25);

        // Listen for host private update
        const hostPromise = waitFor(hostSocket, PRIVATE.PLAYER_VIEW_UPDATE, 500);

        // Host (player1) moves from a room into a hallway — no suggestion required
        resp = await emitAck(hostSocket, CLIENT.MOVE_PLAYER, {moveType: "adjacent", destinationId: 'hallway:hall:lounge', expectedVersion: game.stateVersion});
        assert(resp.ok, `Host failed to move. ${resp.error}`);
        assert.equal(game.board.tokenLocations.get(SUSPECT_IDS[0]), 'hallway:hall:lounge');

        // Confirm that host has been given a proper update
        const hostPayload = await hostPromise;
        assert.equal(hostPayload.canSuggest, false);
        assert.equal(hostPayload.turnPhase, TURN_PHASE.TURN_COMPLETE);
    });

    test("EF-05B Players cannot move out of turn", async () => {
        // Another player (besides the host) moves
        const resp = await emitAck(clients[0].socket, CLIENT.MOVE_PLAYER, {moveType: "adjacent", destinationId: 'room:hall', expectedVersion: game.stateVersion});
        assert.equal(resp.ok, false, `Player was able to move when they should not be able to.`);
    })

    test("Players can move using secret passageways", async () => {
        // Host moves into lounge, must suggest, then end turn
        let resp = await emitAck(hostSocket, CLIENT.MOVE_PLAYER, {moveType: "adjacent", destinationId: 'room:lounge', expectedVersion: game.stateVersion});
        assert(resp.ok, `Host failed to move. ${resp.error}`);
        await suggestThenEndTurn(hostSocket);

        // All players (except professor plum) move/suggest/end
        for(let i = 1; i < 5; i++)
        {
            let moves = listLegalMovesForPlayer(game, getActivePlayerId(game));
            await moveThenSuggestThenEnd(clients[i-1].socket, moves[0]);
        }

        // Player 5 (Professor Plum) moves into study
        resp = await emitAck(clients[4].socket, CLIENT.MOVE_PLAYER, {moveType: "adjacent", destinationId: 'room:study', expectedVersion: game.stateVersion});
        assert(resp.ok, `Player 5 failed to move. ${resp.error}`);
        await suggestThenEndTurn(clients[4].socket);

        // Host uses secret passage to conservatory
        resp = await emitAck(hostSocket, CLIENT.MOVE_PLAYER, {moveType: "secret_passage", destinationId: 'room:conservatory', expectedVersion: game.stateVersion});
        assert(resp.ok, `Host failed to move. ${resp.error}`);
        await suggestThenEndTurn(hostSocket);

        // All players (except professor plum) move/suggest/end
        for(let i = 1; i < 5; i++)
        {
            let moves = listLegalMovesForPlayer(game, getActivePlayerId(game));
            await moveThenSuggestThenEnd(clients[i-1].socket, moves[0]);
        }

        // Player 5 uses secret passage to kitchen
        resp = await emitAck(clients[4].socket, CLIENT.MOVE_PLAYER, {moveType: "secret_passage", destinationId: 'room:kitchen', expectedVersion: game.stateVersion});
        assert(resp.ok, `Player 5 failed to move. ${resp.error}`);
        await suggestThenEndTurn(clients[4].socket);

        // Confirm game state has been updated
        assert.equal(game.board.tokenLocations.get(SUSPECT_IDS[0]), 'room:conservatory');
        assert.equal(game.board.tokenLocations.get(SUSPECT_IDS[5]), 'room:kitchen');
    })

    test("UC-06 Players can make suggestions from rooms", async () => {
        // Host moves to hall
        let resp = await emitAck(hostSocket, CLIENT.MOVE_PLAYER, {moveType: "adjacent", destinationId: 'room:hall', expectedVersion: game.stateVersion});
        assert(resp.ok, `Host failed to move. ${resp.error}`);
        assert.equal(game.board.tokenLocations.get(SUSPECT_IDS[0]), 'room:hall');

        await flushSocket(hostSocket);
        // Host makes a suggestion
        resp = await emitAck(hostSocket, CLIENT.MAKE_SUGGESTION, { suspectId: SUSPECT_IDS[0], weaponId: WEAPON_IDS[0] });
        assert(resp.ok, `Failed to make suggestion. ${resp.error}`);
    });

    test("Player cannot end turn before suggesting if they enter a room", async () => {    
        // Host moves to hall
        let resp = await emitAck(hostSocket, CLIENT.MOVE_PLAYER, {moveType: "adjacent", destinationId: 'room:hall', expectedVersion: game.stateVersion});
        assert(resp.ok, `Host failed to move. ${resp.error}`);
        assert.equal(game.board.tokenLocations.get(SUSPECT_IDS[0]), 'room:hall');

        // Host attempts to end turn
        const end = await emitAck(hostSocket, CLIENT.END_TURN);
        assert.equal(end.ok, false, `Turn ended when it should not have been allowed.`);
        assert.equal(game.turnPhase, TURN_PHASE.AWAITING_SUGGESTION);
        assert.equal(game.phase, GAME_PHASE.IN_PROGRESS);
        // Suggest, then end turn.
        await suggestThenEndTurn(hostSocket);
    });

    test("Suggestions move the suggested player", async () => {
        // Host moves to hall
        let resp = await emitAck(hostSocket, CLIENT.MOVE_PLAYER, {moveType: "adjacent", destinationId: 'room:hall', expectedVersion: game.stateVersion});
        assert(resp.ok, `Host failed to move. ${resp.error}`);
        assert.equal(game.board.tokenLocations.get(SUSPECT_IDS[0]), 'room:hall');

        await flushSocket(hostSocket);
        // Host makes a suggestion
        resp = await emitAck(hostSocket, CLIENT.MAKE_SUGGESTION, { suspectId: SUSPECT_IDS[1], weaponId: WEAPON_IDS[0] });
        assert(resp.ok, `Failed to make suggestion. ${resp.error}`);

        assert(game.board.tokenLocations.get(SUSPECT_IDS[1], 'room:hall'));
    });

    test("UC-07, UC-08 Players can disprove suggestions", async() => {
        // Host moves to hall
        let resp = await emitAck(hostSocket, CLIENT.MOVE_PLAYER, {moveType: "adjacent", destinationId: 'room:hall', expectedVersion: game.stateVersion});
        assert(resp.ok, `Host failed to move. ${resp.error}`);
        assert.equal(game.board.tokenLocations.get(SUSPECT_IDS[0]), 'room:hall');

        await flushSocket(hostSocket);
        let disproveRequest = null;
        
        // This is where we test UC-08 - players who do not have the card must be skipped.
        for (const client of clients)
        {
            await flushSocket(client.socket);
            const hand = game.players.get(client.playerId).hand
            if(!disproveRequest && hand.some(card => (card.id === SUSPECT_IDS[0] || card.id === WEAPON_IDS[0] || card.id === "hall")))
            {
                disproveRequest = {client, promise: waitFor(client.socket, PRIVATE.DISPROVAL_REQUEST)};
                break;
            }
            game.players.get()
        }

        // Host makes a suggestion
        resp = await emitAck(hostSocket, CLIENT.MAKE_SUGGESTION, { suspectId: SUSPECT_IDS[0], weaponId: WEAPON_IDS[0] });
        assert(resp.ok, `Failed to make suggestion. ${resp.error}`);

        // Check for disproval request
        if(disproveRequest != null)
        {
            const disproveResp = await disproveRequest.promise;
            assert.equal(disproveResp.suggesterId, hostId);
            assert.equal(disproveResp.suspectId, SUSPECT_IDS[0]);
            assert.equal(disproveResp.weaponId, WEAPON_IDS[0]);
            assert(disproveResp.matchingCardIds.length > 0);

            // Set up suggestor to wait for result
            let disproof = waitFor(hostSocket, PRIVATE.DISPROVAL_RESULT);
            // Set up client ot wait for public disproval
            let publicDisproof = waitFor(clients[0].socket, PUBLIC.DISPROVAL_PUBLIC);

            // Send disproof result
            resp = await emitAck(disproveRequest.client.socket, CLIENT.SUBMIT_DISPROVAL, {cardId: disproveResp.matchingCardIds[0]});
            assert(resp.ok);

            // Read disproof result
            disproof = await disproof;
            assert.equal(disproof.disproverId, disproveRequest.client.playerId);
            assert.equal(disproof.card.id, disproveResp.matchingCardIds[0]);

            // Read public disproof
            publicDisproof = await publicDisproof;
            assert.equal(publicDisproof.disproverId, disproveRequest.client.playerId);
            assert.equal(publicDisproof.suggesterId, hostId);
            assert(publicDisproof.card == null);
        }
    });

    test("EF-07A Player disconnecting during disproof is acceptable.", async() => {
        // Host moves to hall
        let resp = await emitAck(hostSocket, CLIENT.MOVE_PLAYER, {moveType: "adjacent", destinationId: 'room:hall', expectedVersion: game.stateVersion});
        assert(resp.ok, `Host failed to move. ${resp.error}`);
        assert.equal(game.board.tokenLocations.get(SUSPECT_IDS[0]), 'room:hall');

        await flushSocket(hostSocket);
        let disproveRequest = null;
        
        for (const client of clients)
        {
            await flushSocket(client.socket);
            const hand = game.players.get(client.playerId).hand
            if(!disproveRequest && hand.some(card => (card.id === SUSPECT_IDS[0] || card.id === WEAPON_IDS[0] || card.id === "hall")))
            {
                disproveRequest = {client, promise: waitFor(client.socket, PRIVATE.DISPROVAL_REQUEST)};
                break;
            }
            game.players.get()
        }

        // Host makes a suggestion
        resp = await emitAck(hostSocket, CLIENT.MAKE_SUGGESTION, { suspectId: SUSPECT_IDS[0], weaponId: WEAPON_IDS[0] });
        assert(resp.ok, `Failed to make suggestion. ${resp.error}`);

        // Check for disproval request
        if(disproveRequest)
        {
            const disproveResp = await disproveRequest.promise;
            assert.equal(disproveResp.suggesterId, hostId);
            assert.equal(disproveResp.suspectId, SUSPECT_IDS[0]);
            assert.equal(disproveResp.weaponId, WEAPON_IDS[0]);
            assert(disproveResp.matchingCardIds.length > 0);

            // Have disprover disconnect.
            disproveRequest.client.socket.disconnect();

            await sleep(500);
            
            // Have disproover reconnect
            disproveRequest.client.socket.connect();
            let reconnect = await emitAck(disproveRequest.client.socket, CLIENT.RECONNECT_SESSION, {resumeToken: disproveRequest.client.resumeToken});
            assert(reconnect.ok, "Disprover failed to reconnect.");

            // Set up suggestor to wait for result
            let disproof = waitFor(hostSocket, PRIVATE.DISPROVAL_RESULT);
            // Set up client ot wait for public disproval
            let publicDisproof = waitFor(clients[0].socket, PUBLIC.DISPROVAL_PUBLIC);

            // Send disproof result
            resp = await emitAck(disproveRequest.client.socket, CLIENT.SUBMIT_DISPROVAL, {cardId: disproveResp.matchingCardIds[0]});
            assert(resp.ok, "Disproof was rejected");

            // Read disproof result
            disproof = await disproof;
            assert.equal(disproof.disproverId, disproveRequest.client.playerId);
            assert.equal(disproof.card.id, disproveResp.matchingCardIds[0]);

            // Read public disproof
            publicDisproof = await publicDisproof;
            assert.equal(publicDisproof.disproverId, disproveRequest.client.playerId);
            assert.equal(publicDisproof.suggesterId, hostId);
            assert(publicDisproof.card == null);
        }
    });

    test("UC-09 Players can make an accusation", async () =>
    {
        const gameWonPromises = [];
        for(const client of clients)
        {
            gameWonPromises.push(waitFor(client.socket, PUBLIC.GAME_WON));    
        }

        // Host makes accusation
        let resp = await emitAck(hostSocket, CLIENT.MAKE_ACCUSATION, {suspectId: game.solution.suspect.id, weaponId: game.solution.weapon.id, roomId: game.solution.room.id});
        assert(resp.ok, `Host failed to make accusation. ${resp.error}`);
        console.log(resp);

        for(const promise of gameWonPromises)
        {
            const payload = await promise;
            assert.equal(payload.winnerId, hostId);
            assert.equal(payload.solution.roomId, game.solution.room.id);
            assert.equal(payload.solution.suspectId, game.solution.suspect.id);
            assert.equal(payload.solution.weaponId, game.solution.weapon.id);
        }
        assert(game.phase, GAME_PHASE.ENDED);
        assert.equal(game.winnerPlayerId, hostId);
    });

    test("AF-09A Players can make a false accusation", async () =>
    {
        const accusationResultPromises = [];
        for(const client of clients)
        {
            accusationResultPromises.push(waitFor(client.socket, PUBLIC.ACCUSATION_RESULT));    
        }

        // Get false accusation
        let suspectId, weaponId, roomId;
        if(game.solution.suspect.id != SUSPECT_IDS[0])
        {
            suspectId = SUSPECT_IDS[0];
        }
        else
        {
            suspectId = SUSPECT_IDS[1];
        }

        if(game.solution.weapon.id != WEAPON_IDS[0])
        {
            weaponId = WEAPON_IDS[0];
        }
        else
        {
            weaponId = WEAPON_IDS[1];
        }
        if(game.solution.room.id != ROOM_IDS[0])
        {
            roomId = ROOM_IDS[0];
        }
        else
        {
            roomId = ROOM_IDS[1];
        }

        // Host makes false accusation
        let resp = await emitAck(hostSocket, CLIENT.MAKE_ACCUSATION, {suspectId, weaponId, roomId});
        assert(resp.ok, `Host failed to make accusation (${suspectId}, ${weaponId}, ${roomId}). ${resp.error}`);
        assert.equal(resp.correct, false);

        for(const promise of accusationResultPromises)
        {
            const payload = await promise;
            assert.equal(payload.correct, false);
            assert.equal(payload.playerId, hostId);
            assert.equal(payload.suspectId, suspectId);
            assert.equal(payload.weaponId, weaponId);
            assert.equal(payload.roomId, roomId);
        }
        assert(game.players.get(hostId).eliminated, "Failed accuser was not eliminated");
        assert(game.turnPhase, TURN_PHASE.AWAITING_MOVE);
        assert(game.phase, GAME_PHASE.IN_PROGRESS);
    });

    test("EF-09A All players make false accusations, ending the game", async () => {
        
        // Get false accusation
        let suspectId, weaponId, roomId;
        if(game.solution.suspect.id != SUSPECT_IDS[0])
        {
            suspectId = SUSPECT_IDS[0];
        }
        else
        {
            suspectId = SUSPECT_IDS[1];
        }

        if(game.solution.weapon.id != WEAPON_IDS[0])
        {
            weaponId = WEAPON_IDS[0];
        }
        else
        {
            weaponId = WEAPON_IDS[1];
        }
        if(game.solution.room.id != ROOM_IDS[0])
        {
            roomId = ROOM_IDS[0];
        }
        else
        {
            roomId = ROOM_IDS[1];
        }
        
        // Host makes false accusation
        let resp = await emitAck(hostSocket, CLIENT.MAKE_ACCUSATION, {suspectId, weaponId, roomId});
        assert(resp.ok, `Host failed to make accusation (${suspectId}, ${weaponId}, ${roomId}). ${resp.error}`);
        assert.equal(resp.correct, false);
        assert(game.players.get(hostId).eliminated, "Failed accuser was not eliminated");

        // Listen for game_ended_no_winner
        flushSocket(hostSocket);
        let gameEnd = waitFor(hostSocket, PUBLIC.GAME_ENDED_NO_WINNER);

        // All other clients make false accusations
        for(let i = 0; i < 5; i++)
        {
            let resp = await emitAck(clients[i].socket, CLIENT.MAKE_ACCUSATION, {suspectId, weaponId, roomId});
            assert(resp.ok, `Host failed to make accusation (${suspectId}, ${weaponId}, ${roomId}). ${resp.error}`);
            assert.equal(resp.correct, false);
            assert(game.players.get(clients[i].playerId).eliminated, "Failed accuser was not eliminated");
        }
        
        // Confirm we received gameEnd
        gameEnd = await gameEnd;
        assert(gameEnd);
        assert.equal(game.phase, GAME_PHASE.ENDED);
        assert(!game.phase.winnerId);
    })

    test("UC-12 Players can reconnect", async () =>
    {
        const client = clients[0];
        client.socket.disconnect();

        await sleep(1000);

        console.log(sessionsByToken);
        client.socket.connect();
        let reconnect = await emitAck(client.socket, CLIENT.RECONNECT_SESSION, {resumeToken: client.resumeToken});
        assert(reconnect.ok);
        assert.equal(reconnect.gameId, gameId);
        assert.equal(reconnect.playerId, client.playerId);
    });

    test("AF-12A Player cannot rejoin after session expires", async () => {
        const previousGrace = process.env.RECONNECT_GRACE_MS;
        process.env.RECONNECT_GRACE_MS = "1000";

        try {
            const client = clients[0];
            const endedPromise = waitFor(clients[1].socket, PUBLIC.GAME_ENDED_NO_WINNER, 8000);

            // Disable client auto-reconnect so the seat stays offline for the grace window.
            client.socket.io.opts.reconnection = false;
            client.socket.disconnect();

            const payload = await endedPromise;
            assert.equal(payload.reason, "reconnect_timeout");
            assert.ok(payload.solution);
            assert.equal(game.phase, GAME_PHASE.ENDED);
            assert.equal(game.endReason, "reconnect_timeout");
            assert.equal(game.winnerPlayerId, null);

            client.socket.connect();
            await waitFor(client.socket, "connect", 3000);
            const reconnect = await emitAck(client.socket, CLIENT.RECONNECT_SESSION, {
                resumeToken: client.resumeToken,
            });
            assert.equal(reconnect.ok, false);
        } finally {
            if (previousGrace === undefined) delete process.env.RECONNECT_GRACE_MS;
            else process.env.RECONNECT_GRACE_MS = previousGrace;
        }
    })
});

describe("Helpers", () => {
    test("GameIDs are always 4 characters", () => {
        for (let i = 0; i < 100; i++)
        {
            let id = generateGameId();
            assert(id.length == 4);
        }
    });

    test("GameIDs are Unique", () => {
        const ids = new Set();
        for (let i = 0; i < 100; i++)
        {
            let id = generateGameId();
            assert(ids.has(id) == false);
            ids.add(id);
        }
    });
});

function waitFor(socket, event, ms = 1000) {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`timed out waiting for "${event}"`)), ms);
        socket.once(event, (...args) => {
            clearTimeout(timer);
            resolve(args.length === 1 ? args[0] : args);
        });
    });
}

function emitAck(socket, event, payload, ms = 1000) {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`timed out waiting for ack of "${event}"`)), ms);
        socket.emit(event, payload, (res) => {
            clearTimeout(timer);
            resolve(res);
        });
    });
}

async function flushSocket(socket, ms = 25)
{
    const absorbed = [];
    const handler = (...args) => absorbed.push(args);
    socket.onAny(handler);
    await new Promise((r) => setTimeout(r, ms));  // let queued packets dispatch
    socket.offAny(handler);
    return absorbed;
}

async function sleep(ms)
{
    await new Promise((r) => setTimeout(r, ms));
}