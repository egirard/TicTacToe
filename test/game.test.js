import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LINES,
  canMove,
  canRematch,
  findWinner,
  firstMover,
  hasJoined,
  reduce,
  seatOf,
} from '../game.js';

const ALICE = 1; // room creator
const BOB = 2;
const CAROL = 3;

const join = (u, a) => ({ t: 'join', u, a });
const move = (u, c, g = 0) => ({ t: 'move', u, g, c });
const rematch = (u, g = 0) => ({ t: 'rematch', u, g });

const seated = [join(ALICE, 'Alice'), join(BOB, 'Bob')];
const play = (...actions) => reduce([...seated, ...actions], ALICE);

// X wins game 0 on the top row.
const X_WINS = [
  move(ALICE, 0),
  move(BOB, 3),
  move(ALICE, 1),
  move(BOB, 4),
  move(ALICE, 2),
];

// Full board, no line: X O X / X O O / O X X
const DRAW = [
  move(ALICE, 0),
  move(BOB, 1),
  move(ALICE, 2),
  move(BOB, 4),
  move(ALICE, 3),
  move(BOB, 5),
  move(ALICE, 7),
  move(BOB, 6),
  move(ALICE, 8),
];

test('findWinner detects every line for both marks', () => {
  for (const mark of ['X', 'O']) {
    for (const line of LINES) {
      const board = Array(9).fill(null);
      for (const i of line) board[i] = mark;
      assert.deepEqual(findWinner(board), { mark, line });
    }
  }
});

test('findWinner returns null for empty, partial and drawn boards', () => {
  assert.equal(findWinner(Array(9).fill(null)), null);
  assert.equal(findWinner(['X', 'X', null, 'O', 'O', null, null, null, null]), null);
  assert.equal(findWinner(['X', 'O', 'X', 'X', 'O', 'O', 'O', 'X', 'X']), null);
});

test('firstMover alternates, starting with X', () => {
  assert.deepEqual([0, 1, 2, 3].map(firstMover), ['X', 'O', 'X', 'O']);
});

test('empty or malformed logs give a waiting game', () => {
  for (const log of [[], undefined, null, 'nope', [null, 7, {}, { t: 'move' }]]) {
    const s = reduce(log, ALICE);
    assert.equal(s.status, 'waiting');
    assert.deepEqual(s.players, { X: null, O: null });
    assert.deepEqual(s.board, Array(9).fill(null));
  }
});

test('creator is X, the next person is O, and the game starts', () => {
  let s = reduce([join(ALICE, 'Alice')], ALICE);
  assert.equal(s.status, 'waiting');
  assert.equal(seatOf(s, ALICE), 'X');

  s = play();
  assert.equal(s.status, 'playing');
  assert.equal(s.players.X.alias, 'Alice');
  assert.equal(s.players.O.alias, 'Bob');
  assert.equal(s.turn, 'X');
});

test('creator gets X even when someone else joins first', () => {
  const s = reduce([join(BOB, 'Bob'), join(ALICE, 'Alice')], ALICE);
  assert.equal(seatOf(s, ALICE), 'X');
  assert.equal(seatOf(s, BOB), 'O');
  assert.equal(s.status, 'playing');
});

test('nobody but the creator can take X', () => {
  const s = reduce([join(BOB, 'Bob'), join(CAROL, 'Carol')], ALICE);
  assert.equal(s.players.X, null);
  assert.equal(seatOf(s, BOB), 'O');
  assert.equal(seatOf(s, CAROL), null);
  assert.equal(s.status, 'waiting');
});

test('third and later joiners spectate and cannot move', () => {
  const s = play(join(CAROL, 'Carol'), join(4, 'Dan'), move(CAROL, 0));
  assert.deepEqual(
    s.spectators.map((p) => p.alias),
    ['Carol', 'Dan']
  );
  assert.equal(seatOf(s, CAROL), null);
  assert.ok(hasJoined(s, CAROL));
  assert.ok(!hasJoined(s, 99));
  assert.equal(canMove(s, CAROL, 0), false);
  assert.deepEqual(s.board, Array(9).fill(null));
});

test('duplicate joins are ignored', () => {
  const s = play(join(ALICE, 'Alice again'), join(BOB, 'Bob again'));
  assert.equal(s.players.X.alias, 'Alice');
  assert.equal(s.players.O.alias, 'Bob');
  assert.equal(s.spectators.length, 0);
});

test('missing alias falls back to a default name', () => {
  const s = reduce([{ t: 'join', u: ALICE }], ALICE);
  assert.equal(s.players.X.alias, 'Player');
});

test('moves before both players are seated are ignored', () => {
  const s = reduce([join(ALICE, 'Alice'), move(ALICE, 0)], ALICE);
  assert.deepEqual(s.board, Array(9).fill(null));
  assert.equal(canMove(s, ALICE, 0), false);
});

test('turns alternate and out-of-turn moves are ignored', () => {
  let s = play(move(BOB, 0));
  assert.deepEqual(s.board, Array(9).fill(null));
  assert.equal(s.turn, 'X');

  s = play(move(ALICE, 0), move(ALICE, 1));
  assert.equal(s.board[0], 'X');
  assert.equal(s.board[1], null);
  assert.equal(s.turn, 'O');

  s = play(move(ALICE, 0), move(BOB, 1));
  assert.equal(s.board[1], 'O');
  assert.equal(s.turn, 'X');
});

test('occupied and out-of-range cells are rejected', () => {
  const s = play(
    move(ALICE, 4),
    move(BOB, 4),
    move(BOB, 9),
    move(BOB, -1),
    move(BOB, 1.5),
    move(BOB, '2')
  );
  assert.equal(s.board[4], 'X');
  assert.equal(s.board.filter(Boolean).length, 1);
  assert.equal(s.turn, 'O');
  assert.equal(canMove(s, BOB, 4), false);
  assert.equal(canMove(s, BOB, 0), true);
  assert.equal(canMove(s, ALICE, 0), false);
});

test('a completed line wins, records the line and scores', () => {
  const s = play(...X_WINS);
  assert.equal(s.status, 'won');
  assert.equal(s.winner, 'X');
  assert.deepEqual(s.line, [0, 1, 2]);
  assert.deepEqual(s.score, { X: 1, O: 0, draws: 0 });
});

test('O can win too', () => {
  const s = play(
    move(ALICE, 0),
    move(BOB, 2),
    move(ALICE, 1),
    move(BOB, 4),
    move(ALICE, 8),
    move(BOB, 6)
  );
  assert.equal(s.winner, 'O');
  assert.deepEqual(s.line, [2, 4, 6]);
  assert.deepEqual(s.score, { X: 0, O: 1, draws: 0 });
});

test('a full board with no line is a draw', () => {
  const s = play(...DRAW);
  assert.equal(s.status, 'draw');
  assert.equal(s.winner, null);
  assert.deepEqual(s.score, { X: 0, O: 0, draws: 1 });
});

test('a win on the ninth move is a win, not a draw', () => {
  // X O X / O O X / X X O ... build one where the last cell completes a line.
  const s = play(
    move(ALICE, 0),
    move(BOB, 1),
    move(ALICE, 2),
    move(BOB, 4),
    move(ALICE, 7),
    move(BOB, 3),
    move(ALICE, 5),
    move(BOB, 6),
    move(ALICE, 8)
  );
  assert.equal(s.board.every(Boolean), true);
  assert.equal(s.status, 'won');
  assert.equal(s.winner, 'X');
  assert.deepEqual(s.line, [2, 5, 8]);
});

test('no moves are accepted after the game ends', () => {
  const s = play(...X_WINS, move(BOB, 5), move(ALICE, 6));
  assert.equal(s.board[5], null);
  assert.equal(s.board[6], null);
  assert.equal(s.status, 'won');
});

test('rematch is only available to players once the game is over', () => {
  let s = play(move(ALICE, 0));
  assert.equal(canRematch(s, ALICE), false);
  s = play(move(ALICE, 0), rematch(ALICE));
  assert.equal(s.game, 0);
  assert.equal(s.board[0], 'X');

  s = play(...X_WINS, join(CAROL, 'Carol'));
  assert.equal(canRematch(s, ALICE), true);
  assert.equal(canRematch(s, BOB), true);
  assert.equal(canRematch(s, CAROL), false);
  s = play(...X_WINS, join(CAROL, 'Carol'), rematch(CAROL));
  assert.equal(s.game, 0);
  assert.equal(s.status, 'won');
});

test('rematch clears the board, keeps marks and score, and swaps who goes first', () => {
  let s = play(...X_WINS, rematch(BOB));
  assert.equal(s.game, 1);
  assert.equal(s.status, 'playing');
  assert.deepEqual(s.board, Array(9).fill(null));
  assert.equal(s.winner, null);
  assert.equal(s.line, null);
  assert.equal(s.first, 'O');
  assert.equal(s.turn, 'O');
  assert.equal(seatOf(s, ALICE), 'X');
  assert.equal(seatOf(s, BOB), 'O');
  assert.deepEqual(s.score, { X: 1, O: 0, draws: 0 });

  // Alice (X) may not open game 1; Bob (O) may.
  s = play(...X_WINS, rematch(BOB), move(ALICE, 0, 1));
  assert.deepEqual(s.board, Array(9).fill(null));
  s = play(...X_WINS, rematch(BOB), move(BOB, 0, 1));
  assert.equal(s.board[0], 'O');
  assert.equal(s.turn, 'X');
});

test('a second rematch swaps the opener back to X', () => {
  const s = play(
    ...X_WINS,
    rematch(ALICE, 0),
    move(BOB, 0, 1),
    move(ALICE, 3, 1),
    move(BOB, 1, 1),
    move(ALICE, 4, 1),
    move(BOB, 2, 1),
    rematch(BOB, 1)
  );
  assert.equal(s.game, 2);
  assert.equal(s.first, 'X');
  assert.deepEqual(s.score, { X: 1, O: 1, draws: 0 });
});

test('both players pressing rematch at once starts only one new game', () => {
  const s = play(...X_WINS, rematch(ALICE, 0), rematch(BOB, 0));
  assert.equal(s.game, 1);
  assert.equal(s.first, 'O');
});

test('moves stamped with a stale game number are ignored', () => {
  const s = play(...X_WINS, rematch(ALICE, 0), move(BOB, 0, 0));
  assert.deepEqual(s.board, Array(9).fill(null));
  assert.equal(s.turn, 'O');
});

test('reduce does not mutate the log and is deterministic', () => {
  const log = [...seated, ...DRAW, rematch(ALICE)];
  const copy = JSON.parse(JSON.stringify(log));
  const a = reduce(log, ALICE);
  const b = reduce(log, ALICE);
  assert.deepEqual(log, copy);
  assert.deepEqual(a, b);
});
