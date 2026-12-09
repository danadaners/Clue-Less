/**
 * Session Management: create a player identity and private resume credential.
 *
 * Communication calls admitPlayer when a player creates or joins a game.
 * The returned playerId is that player's identity for this connection.
 * The resumeToken lets the client reclaim the same seat after a disconnect
 * (Target WBS 6.3 / UC-12).
 */

import { randomUUID } from "node:crypto";

export function admitPlayer({ gameId, displayName }) {
  const playerId = randomUUID();
  const resumeToken = randomUUID();
  console.log(
    `Session: admitPlayer returned ${playerId} for ${displayName} in game ${gameId}`,
  );
  return { playerId, resumeToken };
}
