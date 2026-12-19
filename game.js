// Pure tic-tac-toe rules. No DOM, no network: the whole game is a
// deterministic function of the room's ordered action log, so every client
// that sees the same log computes the same game.
//
// Actions (appended to the log through Lobby's ordered state):
//   { t: 'join',    u: userId, a: alias }
//   { t: 'move',    u: userId, g: gameNumber, c: cell 0..8 }
//   { t: 'rematch', u: userId, g: gameNumber }
// Anything invalid (wrong turn, taken cell, stale game number, unknown
// shape) is skipped, identically on every client.

export const LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

/** Returns { mark, line } for a completed line, or null. */
export function findWinner(board) {
  for (const line of LINES) {
    const [a, b, c] = line;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return { mark: board[a], line };
    }
  }
  return null;
}

/** X opens even-numbered games, O opens odd-numbered ones. */
export function firstMover(gameNumber) {
  return gameNumber % 2 === 0 ? 'X' : 'O';
}

export function initialState() {
  return {
    players: { X: null, O: null }, // { userId, alias } once seated
    spectators: [], // [{ userId, alias }]
    game: 0, // game number within the room, starting at 0
    board: Array(9).fill(null),
    first: 'X',
    turn: 'X',
    status: 'waiting', // 'waiting' | 'playing' | 'won' | 'draw'
    winner: null, // 'X' | 'O' | null
    line: null, // winning cells
    score: { X: 0, O: 0, draws: 0 },
  };
}

/** 'X', 'O', or null (spectator / not in the room). */
export function seatOf(state, userId) {
  if (state.players.X && state.players.X.userId === userId) return 'X';
  if (state.players.O && state.players.O.userId === userId) return 'O';
  return null;
}

export function hasJoined(state, userId) {
  return (
    seatOf(state, userId) !== null ||
    state.spectators.some((s) => s.userId === userId)
  );
}

export function canMove(state, userId, cell) {
  return (
    state.status === 'playing' &&
    Number.isInteger(cell) &&
    cell >= 0 &&
    cell < 9 &&
    state.board[cell] === null &&
    seatOf(state, userId) === state.turn
  );
}

export function canRematch(state, userId) {
  return (
    (state.status === 'won' || state.status === 'draw') &&
    seatOf(state, userId) !== null
  );
}

function isUserId(value) {
  return typeof value === 'number' || typeof value === 'string';
}

function applyJoin(state, action, creatorId) {
  if (hasJoined(state, action.u)) return;
  const person = {
    userId: action.u,
    alias: typeof action.a === 'string' && action.a ? action.a : 'Player',
  };
  // X is reserved for the room's creator; the first other person gets O.
  if (action.u === creatorId) {
    state.players.X = person;
  } else if (!state.players.O) {
    state.players.O = person;
  } else {
    state.spectators.push(person);
  }
  if (state.status === 'waiting' && state.players.X && state.players.O) {
    state.status = 'playing';
  }
}

function applyMove(state, action) {
  if (action.g !== state.game) return;
  if (!canMove(state, action.u, action.c)) return;
  state.board[action.c] = state.turn;
  const won = findWinner(state.board);
  if (won) {
    state.status = 'won';
    state.winner = won.mark;
    state.line = won.line;
    state.score[won.mark] += 1;
  } else if (state.board.every((cell) => cell !== null)) {
    state.status = 'draw';
    state.score.draws += 1;
  } else {
    state.turn = state.turn === 'X' ? 'O' : 'X';
  }
}

function applyRematch(state, action) {
  if (action.g !== state.game) return;
  if (!canRematch(state, action.u)) return;
  state.game += 1;
  state.board = Array(9).fill(null);
  state.first = firstMover(state.game);
  state.turn = state.first;
  state.status = 'playing';
  state.winner = null;
  state.line = null;
}

/**
 * Replays the action log into the current game state.
 * `creatorId` is the user id of the room's creator, who always plays X.
 */
export function reduce(actions, creatorId) {
  const state = initialState();
  if (!Array.isArray(actions)) return state;
  for (const action of actions) {
    if (!action || typeof action !== 'object' || !isUserId(action.u)) continue;
    if (action.t === 'join') applyJoin(state, action, creatorId);
    else if (action.t === 'move') applyMove(state, action);
    else if (action.t === 'rematch') applyRematch(state, action);
  }
  return state;
}
