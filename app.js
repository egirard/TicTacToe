/* global lobby */
import { canMove, canRematch, reduce, seatOf, hasJoined } from './game.js';

const SERVER_URL = 'https://lobby.serializer.ca';
const SCOPES = ['profile', 'rooms'];
const ROOM_LIST_REFRESH_MS = 5000;
const PRESENCE_POLL_MS = 1000;

// Rooms are scoped to this game's base URL: the page's folder, so that
// ".../TicTacToe/" and ".../TicTacToe/index.html" are the same game.
const BASE_URL = new URL('.', window.location.href).href.replace(/\/$/, '');

const $ = (id) => document.getElementById(id);

let client = null;
let room = null; // LobbyRoom while in a room
let state = null; // room's shared state root
let game = reduce([], null); // current reduced game state
let unsubscribers = [];
let presenceTimer = null;
let roomListTimer = null;
let busy = false; // an ordered write is in flight
let copyResetTimer = null;

// --- small helpers ---------------------------------------------------------

function showError(message) {
  const el = $('error-banner');
  el.textContent = message || '';
  el.classList.toggle('hidden', !message);
}

function showView(name) {
  for (const view of ['auth', 'lobby', 'game']) {
    $(`${view}-view`).classList.toggle('hidden', view !== name);
  }
  clearInterval(roomListTimer);
  roomListTimer = null;
  if (name === 'lobby') {
    roomListTimer = setInterval(() => void refreshRoomList(), ROOM_LIST_REFRESH_MS);
  }
}

function myUserId() {
  return client?.session?.user.id ?? null;
}

function getRoomCodeFromUrl() {
  return new URLSearchParams(window.location.search).get('room')?.trim() || '';
}

function setRoomCodeInUrl(code) {
  const url = new URL(window.location.href);
  if (code) url.searchParams.set('room', code);
  else url.searchParams.delete('room');
  window.history.replaceState({}, '', url.toString());
}

/** User ids of everyone currently connected to the room, including me. */
function presentUserIds() {
  const ids = new Set();
  if (!room) return ids;
  ids.add(room.userId);
  for (const peer of room.getPeers()) ids.add(peer.userId);
  return ids;
}

// --- sign-in ---------------------------------------------------------------

async function onAuthenticated(auth) {
  showError('');
  $('user-badge').textContent = auth.user.alias;
  $('user-box').classList.remove('hidden');
  showView('lobby');

  const inviteCode = getRoomCodeFromUrl();
  if (inviteCode) {
    await enterRoom({ code: inviteCode });
    if (room) return;
  }
  await refreshRoomList();
}

async function signOut() {
  await leaveRoom();
  try {
    await client.logout();
  } catch (err) {
    showError(err.message);
  }
  $('user-box').classList.add('hidden');
  updateInviteBanner();
  showView('auth');
}

function updateInviteBanner() {
  const code = getRoomCodeFromUrl();
  const el = $('invite-banner');
  el.textContent = code
    ? `You were invited to room ${code}. Sign in to join it.`
    : '';
  el.classList.toggle('hidden', !code);
}

// --- room list -------------------------------------------------------------

async function refreshRoomList() {
  if (!client?.session || room) return;
  let rooms;
  try {
    rooms = await client.listRooms();
  } catch (err) {
    showError(`Could not load rooms: ${err.message}`);
    return;
  }
  // A peer-to-peer room with nobody connected has no game left in it.
  const open = rooms.filter(
    (r) =>
      !r.closed_at &&
      r.visibility === 'public' &&
      (r.active_players === undefined || r.active_players > 0)
  );
  const list = $('room-list');
  list.replaceChildren();
  if (open.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'muted';
    empty.textContent = 'No open rooms right now. Create one above.';
    list.appendChild(empty);
    return;
  }
  for (const r of open) {
    const li = document.createElement('li');
    const name = document.createElement('span');
    name.className = 'room-name';
    const count = r.active_players;
    name.textContent =
      count === undefined ? r.name : `${r.name} (${count} connected)`;
    const join = document.createElement('button');
    join.type = 'button';
    join.textContent = count !== undefined && count >= 2 ? 'Watch' : 'Join';
    join.addEventListener('click', () => void enterRoom({ roomId: r.id }));
    li.append(name, join);
    list.appendChild(li);
  }
}

// --- entering and leaving a room -------------------------------------------

async function enterRoom(joinOptions) {
  if (room) return;
  showError('');
  try {
    room = await client.joinRoom(joinOptions);
    state = room.defineState({ actions: [] });

    const rerender = () => render();
    unsubscribers = [
      state.actions.on(rerender),
      room.onConnectionChange(rerender),
      room.mesh.onPeerReady(rerender),
      room.mesh.onPeerLeft(rerender),
      room.mesh.onPeerDisconnected(rerender),
    ];
    // Peers appear in the room directory before their connection is ready,
    // and there is no event for that, so also poll who is present.
    presenceTimer = setInterval(rerender, PRESENCE_POLL_MS);

    // Wait for the current log from the room's broadcaster.
    await state.ready;

    $('room-title').textContent = room.room.name;
    $('room-code').textContent = room.room.code
      ? `Room code: ${room.room.code}`
      : '';
    $('copy-invite-btn').classList.toggle('hidden', !room.room.code);
    setRoomCodeInUrl(room.room.code || null);
    showView('game');
    render();

    // Take a seat (or a spectator spot) if this user has not already.
    if (!hasJoined(game, room.userId)) {
      await append({
        t: 'join',
        u: room.userId,
        a: client.session.user.alias,
      });
    }
  } catch (err) {
    await leaveRoom();
    showView('lobby');
    showError(`Could not join the room: ${err.message}`);
    await refreshRoomList();
  }
}

async function leaveRoom() {
  for (const unsubscribe of unsubscribers) unsubscribe();
  unsubscribers = [];
  clearInterval(presenceTimer);
  presenceTimer = null;
  setRoomCodeInUrl(null);
  const leaving = room;
  room = null;
  state = null;
  busy = false;
  game = reduce([], null);
  if (leaving) {
    try {
      await leaving.leave();
    } catch {
      // Already disconnected; nothing more to clean up.
    }
  }
}

// --- game actions ----------------------------------------------------------

/** Appends an action to the room's ordered log (sequenced by the broadcaster). */
async function append(action) {
  if (!state) return;
  busy = true;
  render();
  try {
    await state.ordered.actions.push(action);
  } catch (err) {
    showError(`That did not go through: ${err.message}`);
  } finally {
    busy = false;
    render();
  }
}

function onCellClick(cell) {
  if (!room || busy || !canMove(game, room.userId, cell)) return;
  void append({ t: 'move', u: room.userId, g: game.game, c: cell });
}

function onRematchClick() {
  if (!room || busy || !canRematch(game, room.userId)) return;
  void append({ t: 'rematch', u: room.userId, g: game.game });
}

// --- rendering -------------------------------------------------------------

function buildBoard() {
  const board = $('board');
  for (let i = 0; i < 9; i += 1) {
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = 'cell';
    cell.dataset.cell = String(i);
    cell.addEventListener('click', () => onCellClick(i));
    board.appendChild(cell);
  }
}

function describeStatus(mySeat) {
  const { players, status, turn, winner } = game;
  const nameOf = (mark) => players[mark]?.alias || mark;
  if (status === 'waiting') {
    if (!players.X) return 'Waiting for the room’s creator to join…';
    return mySeat === 'X'
      ? 'Waiting for an opponent. Share the room code or invite link.'
      : 'Waiting for a second player…';
  }
  if (status === 'won') {
    if (mySeat) return winner === mySeat ? 'You win!' : 'You lose.';
    return `${nameOf(winner)} (${winner}) wins.`;
  }
  if (status === 'draw') return 'It’s a draw.';
  if (mySeat) {
    return turn === mySeat
      ? `Your turn (${mySeat}).`
      : `${nameOf(turn)}’s turn (${turn}).`;
  }
  return `${nameOf(turn)}’s turn (${turn}).`;
}

function describeDisconnect(mySeat, present) {
  const away = ['X', 'O'].filter(
    (mark) => game.players[mark] && !present.has(game.players[mark].userId)
  );
  if (away.length === 0) return '';
  if (mySeat) {
    // I am connected, so the only player who can be away is my opponent.
    const other = game.players[away[0]];
    return `Your opponent ${other.alias} has disconnected. The game will carry on if they come back.`;
  }
  const names = away.map((mark) => `${game.players[mark].alias} (${mark})`);
  return `${names.join(' and ')} ${away.length === 1 ? 'has' : 'have'} disconnected. The game will carry on if they come back.`;
}

function render() {
  if (!room || !state) return;
  game = reduce(state.actions.get() || [], room.room.creator_user_id);
  const me = room.userId;
  const mySeat = seatOf(game, me);
  const present = presentUserIds();

  for (const mark of ['X', 'O']) {
    const el = $(`player-${mark}`);
    const player = game.players[mark];
    const isMe = player && player.userId === me;
    el.querySelector('.name').textContent = player
      ? `${player.alias}${isMe ? ' (you)' : ''}`
      : 'Waiting…';
    el.querySelector('.score').textContent = String(game.score[mark]);
    el.classList.toggle(
      'active',
      game.status === 'playing' && game.turn === mark
    );
    el.classList.toggle('away', Boolean(player) && !present.has(player.userId));
  }
  $('score-draws').textContent = String(game.score.draws);

  $('status').textContent = describeStatus(mySeat);

  const disconnect = describeDisconnect(mySeat, present);
  $('disconnect-banner').textContent = disconnect;
  $('disconnect-banner').classList.toggle('hidden', !disconnect);

  const connection = room.connectionStatus;
  const connectionText =
    connection === 'reconnecting'
      ? 'Connection lost. Reconnecting…'
      : connection === 'disconnected'
        ? 'You are disconnected from the room. Leave and rejoin to try again.'
        : '';
  $('connection-banner').textContent = connectionText;
  $('connection-banner').classList.toggle('hidden', !connectionText);

  const winning = new Set(game.line || []);
  for (const cell of $('board').children) {
    const i = Number(cell.dataset.cell);
    const mark = game.board[i];
    const playable = !busy && canMove(game, me, i);
    cell.textContent = mark || '';
    cell.className = [
      'cell',
      mark ? mark.toLowerCase() : '',
      playable ? 'playable' : '',
      winning.has(i) ? 'win' : '',
    ]
      .filter(Boolean)
      .join(' ');
    cell.disabled = !playable;
    cell.setAttribute(
      'aria-label',
      `Cell ${i + 1}: ${mark || 'empty'}`
    );
  }

  const rematch = $('rematch-btn');
  rematch.classList.toggle('hidden', !canRematch(game, me));
  rematch.disabled = busy;

  const watchers = game.spectators.filter((s) => present.has(s.userId));
  const spectatorText = [];
  if (!mySeat && hasJoined(game, me)) spectatorText.push('You are watching.');
  if (watchers.length > 0) {
    spectatorText.push(
      `Spectators: ${watchers.map((s) => s.alias).join(', ')}`
    );
  }
  $('spectators').textContent = spectatorText.join(' ');
}

// --- event wiring ----------------------------------------------------------

$('login-btn').addEventListener('click', async () => {
  try {
    await client.startRedirectAuth({ scopes: SCOPES });
  } catch (err) {
    showError(err.message);
  }
});

$('logout-btn').addEventListener('click', () => void signOut());

$('create-room-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  showError('');
  const name = $('room-name').value.trim();
  if (!name) return;
  try {
    const created = await client.createRoom({
      name,
      visibility: $('room-visibility').value,
      persistenceMode: 'p2p_only',
    });
    $('room-name').value = '';
    await enterRoom({ roomId: created.id });
  } catch (err) {
    showError(`Could not create the room: ${err.message}`);
  }
});

$('join-code-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const code = $('join-code-input').value.trim();
  if (!code) return;
  $('join-code-input').value = '';
  await enterRoom({ code });
});

$('refresh-rooms-btn').addEventListener('click', () => void refreshRoomList());

$('leave-btn').addEventListener('click', async () => {
  await leaveRoom();
  showError('');
  showView('lobby');
  await refreshRoomList();
});

$('rematch-btn').addEventListener('click', onRematchClick);

$('copy-invite-btn').addEventListener('click', async () => {
  const btn = $('copy-invite-btn');
  const link = window.location.href;
  try {
    await navigator.clipboard.writeText(link);
    btn.textContent = 'Copied!';
    clearTimeout(copyResetTimer);
    copyResetTimer = setTimeout(() => {
      btn.textContent = 'Copy invite link';
    }, 1500);
  } catch {
    window.prompt('Share this invite link:', link);
  }
});

// Tell the other peers promptly when the tab closes.
window.addEventListener('pagehide', () => {
  if (room) void room.leave();
});

// --- start -----------------------------------------------------------------

buildBoard();
updateInviteBanner();

(async () => {
  if (typeof lobby === 'undefined') {
    showView('auth');
    $('login-btn').disabled = true;
    showError('Could not load the Lobby library. Check your connection and reload.');
    return;
  }
  client = new lobby.LobbyClient({
    serverUrl: SERVER_URL,
    baseUrl: BASE_URL,
    persistSession: true,
    logLevel:
      new URLSearchParams(window.location.search).get('log') || 'warn',
  });
  try {
    // Finish a sign-in redirect if there is one, else restore a saved session.
    const auth =
      (await client.handleRedirectCallback()) || (await client.restoreSession());
    if (auth) {
      await onAuthenticated(auth);
      return;
    }
  } catch (err) {
    showError(`Sign-in failed: ${err.message}`);
  }
  showView('auth');
})();
