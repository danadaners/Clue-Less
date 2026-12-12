import {describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { beforeEach } from 'node:test'
import { Board, START_POSITIONS} from '../../../src/server/game/board.js'

describe('board', () => {
    let board;
    beforeEach(() => {
        board = new Board();
        board.placeTokens();
    })

    it("Check starting positions", () => {
        for (const [characterId, locationId] of Object.entries(START_POSITIONS)) {
            assert.equal(board.getTokenLocation(characterId), locationId);
        }
    })
})

describe('suggestion', () => {
    
})