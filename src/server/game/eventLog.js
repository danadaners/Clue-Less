
/**
 * Add an entry to the game's log.
 * @param {object} game
 * @param {{ kind: string }} entry e.g. { kind: "move", playerId, destinationId }
 * @param {{ visibleTo?: string }} [options] playerId for a private entry
 * @returns {object} the stored entry, with seq and at added
 */
export function recordEvent(game, entry, { visibleTo } = {}) {
  if (!game.eventLog) game.eventLog = [];
  const stored = {
    seq: game.eventLog.length + 1,
    at: Date.now(),
    ...entry,
    ...(visibleTo ? { visibleTo } : {}),
  };
  game.eventLog.push(stored);
  return stored;
}

/**
 * The log as one player may see it: every public entry plus their own private ones.
 * @param {object} game
 * @param {string} playerId
 */
export function eventsVisibleTo(game, playerId) {
  return (game.eventLog ?? [])
    .filter((e) => !e.visibleTo || e.visibleTo === playerId)
    .map(toClient);
}

/** Copy of an entry to send to a client */
export function toClient(entry) {
  const { visibleTo, ...rest } = entry;
  return visibleTo ? { ...rest, private: true } : rest;
}