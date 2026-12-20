# Tic-Tac-Toe

This is a simple demo of a game built to demonstrate the 
[Lobby](https://github.com/flackr/lobby) communication library.  

Multiplayer tic-tac-toe in the browser. Sign-in, rooms and all communication
between players go through [Lobby](https://github.com/flackr/lobby); this repo
has no backend of its own.

**Play:** https://egirard.github.io/TicTacToe/

## How it plays

- Sign in with a Lobby account, or continue as a guest.
- Create a room (public, or private and joinable only by code), join one from
  the public list, or enter a room code. The invite link carries the code.
- The room's creator is X and the first other person to join is O. Anyone who
  joins after that watches.
- Rematch clears the board and swaps who moves first; marks and the running
  score stay.
- If a player's connection drops, the others are told. The player can come
  back through the invite link and pick up where they left off.

Rooms are `p2p_only`: nothing is stored on the Lobby server, and a room's game
lasts as long as at least one person stays connected.

## How it works

Plain HTML, CSS and JavaScript modules, with no build step.

| File | What it holds |
| :--- | :--- |
| `index.html`, `style.css` | The page |
| `game.js` | The rules: a pure function from an action log to the game state |
| `app.js` | Lobby sign-in, rooms, and rendering |
| `test/game.test.js` | Unit tests for the rules |

Each room has one piece of shared state: an append-only list of actions
(`join`, `move`, `rematch`) written with Lobby's **ordered** consistency, so the
room's broadcaster puts them in a single order for everyone. Every client
replays that list through `reduce()` in `game.js`, which skips anything invalid
(a move out of turn, a taken cell, a move for a game that has already ended).
Because every client sees the same list and applies the same rules, they all
arrive at the same board.

Each action carries the user id of whoever sent it. Clients take that id at
face value, which is fine among friends but is not cheat-proof.

## Run it locally

```bash
npm start        # serves the folder at http://localhost:8765
npm test         # runs the rules tests (Node 20 or newer, no dependencies)
```

Any static file server works. The page talks to the Lobby server at
`https://lobby.serializer.ca` (set in `app.js`). Lobby scopes rooms to the URL
the game is served from, so rooms created on localhost are not visible from the
GitHub Pages copy, and the other way round.
