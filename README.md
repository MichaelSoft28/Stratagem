# Stratagem

**Your chess mistakes, turned into puzzles.** Type your chess.com username. Stratagem finds the moves that lost your games, then trains you on them on a 3D board where you can pick up the pieces.

### [▶ Open Stratagem](https://michaelsoft28.github.io/Stratagem/)

Free. Nothing to install, no account, no password. Works on computers and phones. **No chess.com account?** Click **Try sample games**.

![The first thing you see: the move that lost your last game](docs/war-room.jpg)

## What it does

- **Tells you why you lost.** It checks every move of up to 40 recent games and explains the mistakes in plain words.
- **Trains you on your own mistakes.** Big ones become puzzles. Solve one and it comes back after 1, 3, 7, 16 and 35 days, so it sticks.
- **Shows your weak spots.** A 3D map of where you lose pieces, and the one habit to fix first.
- **Lets you play.** Five opponents, with a warning before you blunder.

| Train on your mistakes | See where you lose pieces |
| --- | --- |
| ![A puzzle asking what the other side is threatening](docs/train.jpg) | ![Red towers on the squares where pieces were lost](docs/weak-spots.jpg) |
| **Replay any game** | **Play the computer** |
| ![A replay explaining a mistake](docs/replay.jpg) | ![Choosing an opponent](docs/play.jpg) |

## How I built this

I wanted something that finds where I lose my chess games and trains me on those exact mistakes. I used Claude extensively to build it, and I had a hand in the design the whole way through: what it does, how it looks and how it feels to play.

**The design calls I made**
- **Scrapped the first version.** It looked generic. I wanted chess to feel like the art of war, so it became a full 3D board.
- **Picked playable over flashy.** The first 3D board looked great, but the camera, shadows and reflections made it hard to play on. I looked at new versions and chose the daylight wood one.
- **Made the pieces feel real.** You pick them up and carry them instead of just clicking squares.
- **Kept it simple.** Type a username and go. No install, no account.

**Problems worth mentioning**
- **It ran at 2 frames per second on my PC,** even though it had passed its tests. The cause was one graphics setting copying data it didn't need on every frame. Fixing it cut the slow step from about 63 milliseconds to 2.
- **It started as a PC app.** Testing showed a website could read chess.com's public games directly, so I moved it to the browser and nobody has to install anything.

**What I took from it**
- Test on real hardware with real games. Passing tests doesn't mean it's good to use.
- Specific feedback gets better results from AI than "make it better".

## Questions

**Is it safe to type my username?** Yes. It never asks for a password, and your username only goes to chess.com, to ask for your public games. More in [SECURITY.md](SECURITY.md).

**Where is my progress saved?** In your browser, on your device. Clearing your browser's data erases it, so use **Settings → Save a copy** for a backup or to switch devices.

**Can I open it like an app?** Yes, with **Settings → Install**. After the first visit it also works offline, except for getting new games.

**The board is slow or doesn't show up.** Turn on graphics (hardware) acceleration in your browser's settings, then reload.

**Does it work with Lichess?** Not yet.

<details>
<summary><b>Run it on your own computer</b> (only if you want to change the code or keep your progress in a file)</summary>

1. Install [Node.js](https://nodejs.org) 20 or newer.
2. Click the green **Code** button, choose **Download ZIP**, and unzip it.
3. On Windows, double-click `Start Stratagem.vbs`. On Mac or Linux, run `node serve.js` in the folder, then open http://127.0.0.1:5204.

Your progress is saved in `data/`, which Git is set to ignore.

</details>

<details>
<summary><b>For developers</b></summary>

Plain JavaScript modules, no framework and no build step. `web/` is the whole site.

| File | Job |
| --- | --- |
| `web/coach.js` | Grades moves, names each mistake, schedules puzzles |
| `web/app.js` | The screens |
| `web/scene.js` | The 3D board (three.js) |
| `web/store.js` | Saves progress and gets games |
| `web/tidy.js` | Checks backup files before they're loaded |
| `web/uci.js` | Talks to Stockfish, which runs in the browser |
| `serve.js` | Optional small local server |

Run `npm ci`, then `npm test`. Every push to `main` is tested, then published by `.github/workflows/site.yml`. If you add a file to `web/`, add it to the list in `web/sw.js` too. A test checks that.

**How a move gets judged:** Stockfish's score becomes a chance of winning. Losing 20 points or more is a blunder, and 10 to 20 is a mistake.

</details>

## License

[GPL-3.0](LICENSE), because it includes Stockfish. You can use and change it, but if you share your version, you have to share its code too. The chess set, fonts and libraries are listed in [CREDITS.md](CREDITS.md).

Stratagem is a fan-made project and isn't connected to chess.com.
