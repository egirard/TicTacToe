# Prompts

## 1

Record all prompts I give you for this project in PROMPTS.md for later reference, verbatim and without commentary. At the conclusion of each prompt, insert a terse summary of the outcome (generally limited to 1 or 2 lines) that is flagged (using inline code). I also want to use a lightweight prompting so that I can ask unimportant questions (what port is the server on, for example) without cluttering up prompt.md. When I want to give a lightweight prompt, I will prefix it with "OTR: ", and you will not add it to prompts.md and not add the summary result.

`OUTCOME: Created PROMPTS.md and saved the logging rule (incl. the "OTR: " exemption) to project memory so it persists across sessions.`

## 2

I'm about to give a prompt, but would like you to review the prompt and advise on improvements that can be made. Prompt:
Create a project in github.com/egirard/TicTacToe and create a game of tic tac toe using github.com/flackr/lobby as the communication method.  The game supports multiple players joining through lobby.

`OUTCOME: Reviewed the draft prompt against flackr/lobby's docs; advised specifying the Lobby server URL, hosting, what "multiple players" means, room flow, stack, and a done/verification bar, and supplied a rewritten prompt. Nothing built.`

## 3

Create a public GitHub repo egirard/TicTacToe and build a browser tic-tac-toe
game in it, using github.com/flackr/lobby for sign-in, rooms and all
communication between players (no backend of our own). Read Lobby's
docs/GAME_AUTHOR_GUIDE.md and examples/chat first.

- Lobby server: is lobby.serializer.ca
- Hosting: deploy to GitHub Pages from the repo.
- Stack: plain HTML/CSS/JS, no build step.
- Rooms: a player signs in with Lobby, then creates a room or joins one from
  a public list or by room code. Rooms are p2p_only.
- Players: the first two to join play (creator is X); anyone else who joins
  spectates . Many rooms can run at once.
- Game: turns enforced with Lobby's ordered state so both clients agree;
  detect win/draw; offer a rematch that swaps who goes first; show a clear
  message if the opponent disconnects.
- Done when: game logic has unit tests, you have played a full game between
  two browser sessions, and the Pages URL works. Tell me anything you
  couldn't verify.

`OUTCOME: Built and pushed to github.com/egirard/TicTacToe; live at https://egirard.github.io/TicTacToe/. 24 unit tests pass; full games (win, draw, rematch, disconnect/return, spectator) played across three headless browser sessions on the live URL. PROMPTS.md left uncommitted.`

## 4

commit PROMPTS.md and push it

`OUTCOME: PROMPTS.md committed and pushed to main on github.com/egirard/TicTacToe.`
