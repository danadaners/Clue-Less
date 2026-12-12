import {before, after, describe, test, mock, afterEach } from 'node:test'
import http from "node:http";
import assert from 'node:assert/strict'
import express from "express";
import { beforeEach } from 'node:test'
import { admitPlayer } from "../../../src/server/session/admitPlayer.js"
import { games, createGameServer, generateGameId } from "../../../src/server/index.js"
import { Server } from "socket.io";
import { io as Client} from "socket.io-client"
import { Lobby } from "../../../src/server/game/Lobby.js";
import { CLIENT, PRIVATE, PUBLIC, ERROR_CODES } from "../../../src/shared/messages.js";

describe("Game Setup", () => {
    let io, serverSocket, clientSocket, server;
    let clients = []; // Store any additional players

    before(async () => {
        ({server, io} = createGameServer());
        io.on("connection", (socket) => { serverSocket = socket; });

        await new Promise((resolve) => {
            server.listen(0, () => {
                const url = `http://localhost:${server.address().port}`;
                clientSocket = Client(url);
                clientSocket.on("connect", resolve);
            });
        });

    });
    
    beforeEach( () => {
        clients = [];
        // gameId = generateGameId();
        // players = new Map();
        // const {playerId} = admitPlayer({gameId:gameId, displayName:"player1"});
        // players.set(playerId, { id: playerId, displayName: "player1", socket: clientSocket });
        // game = { hostId: playerId, players, lobby: new Lobby(playerId), started: false };
    });

    afterEach( () => {
        for(const c of clients) c.disconnect();
    })

    after(async () => {
        io.close();
        clientSocket?.disconnect();
        server.closeAllConnections();
        await new Promise((resolve) => server.close(resolve));
    })

    test("Create game", async () => {
        const res = await emitAck(clientSocket, CLIENT.CREATE_GAME, {displayName: "host"});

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

    });

    test("Create game rejects empty name", async() => {
        const res = await emitAck(clientSocket, CLIENT.CREATE_GAME, {displayName: " "});
        assert.equal(res.ok, false);
    })
});

describe("Joining a Game", () => {
    let game, gameId, players;
    let io, serverSocket, clientSocket, server;
    let clients = []; // Store any additional players

    before(async () => {
        ({server, io} = createGameServer());
        io.on("connection", (socket) => { serverSocket = socket; });

        await new Promise((resolve) => {
            server.listen(0, () => {
                const url = `http://localhost:${server.address().port}`;
                clientSocket = Client(url);
                clientSocket.on("connect", resolve);
            });
        });

        mock.method(console, "log", () => {}); // Suppress console logging since all the admitting of players makes it tough to read.

    });
    
    beforeEach( async () => {
        clients = [];
        // Host creates the game
        const res = await emitAck(clientSocket, CLIENT.CREATE_GAME, {displayName: "host"});
        assert(res.ok);
        gameId = res.gameId;
        game = games.get(res.gameId);
    });

    afterEach( () => {
        for(const c of clients) c.disconnect();
    })

    after(async () => {
        io.close();
        clientSocket?.disconnect();
        server.closeAllConnections();
        await new Promise((resolve) => server.close(resolve));

        mock.restoreAll?.();
    })

    test("5 players can join games", async () => {
        // Players joins
        for (let i = 2; i <= 6; i++)
        {
            const c = Client(`http://localhost:${server.address().port}`);
            clients.push(c);
            await waitFor(c, "connect");

            const joined = await emitAck(c, CLIENT.JOIN_GAME, {displayName: `player${i}`, gameId});
            assert(joined.ok, `Player ${i} failed to join. ${joined.error}`);
        }
        assert.equal(game.players.size, 6);
    });

    test("Players cannot join once the game already has six players", async () => {
         // Host creates the game
        const res = await emitAck(clientSocket, CLIENT.CREATE_GAME, {displayName: "host"});
        assert(res.ok);

        // Players joins
        for (let i = 2; i <= 6; i++)
        {
            const c = Client(`http://localhost:${server.address().port}`);
            clients.push(c);
            await waitFor(c, "connect");

            const joined = await emitAck(c, CLIENT.JOIN_GAME, {displayName: `player${i}`, gameId});
            assert(joined.ok, `Player ${i} failed to join. ${joined.error}`);
        }
        assert.equal(game.players.size, 6);

        // Connect one more player, confirm it is a failure.
        const c = Client(`http://localhost:${server.address().port}`);
        clients.push(c);
        await waitFor(c, "connect");

        const joined = await emitAck(c, CLIENT.JOIN_GAME, {displayName: `player7`, gameId});
        assert.equal(joined.ok, false, "Player 7 should be unable to join.");
        assert.equal(game.players.size, 6);
    });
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