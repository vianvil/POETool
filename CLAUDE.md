# Exile Ledger

Path of Exile 1 campaign companion: an Electron overlay that floats over the game (Windowed Fullscreen)
and tells the player what to do next. The user runs it on Windows from `start.bat`.

## Rules

- **Never read game memory or the screen, and never send input to the game.** GGG's terms forbid it and it
  risks the user's account. Allowed sources only: the game's `Client.txt` log, the public
  pathofexile.com character API, clipboard text from Ctrl+C on items, and GGG's official tree export.
- **Releasing:** raise `version` in `package.json` for every change that should reach the user, then commit
  and push to `main`. The installed app checks this repo every 6 hours (or on "Check for updates") and
  installs in place. Without a version bump, the user never gets the change.
- Keep the app working with no build step: plain JS files loaded by `src/index.html`, no bundler.
- The CSP in `src/index.html` blocks inline scripts. Put code in files under `src/`.
- Commits use `vianvil <vianvil@users.noreply.github.com>`. Keep the user's personal email out of the repo.

## Layout

| File | What it does |
| --- | --- |
| `main.js` | Electron main process: overlay window, tray, hotkeys, debug log, `Client.txt` watcher, pathofexile.com fetches (throttle, cache), tree data download/cache, clipboard watch, updates |
| `preload.js` | `window.ledger` bridge between screen and main process |
| `poeapi.js` | pathofexile.com character API: `get-characters` then `get-items`/`get-passive-skills`; `#`/`-` account spellings, UA retry on bot-check pages, character picker list, plain error messages plus a `debug` record |
| `logwatch.js` | Parses and tails `Client.txt`: area (id, level, act), zone entered, level-up, death, NPC dialogue (`say`) |
| `updater.js` | In-place updates from GitHub (`update.json`) or a newer `exile-ledger-app*.zip` in Downloads; keeps `node_modules`, logs and a configured `update.json`; backs up to `.backup/` |
| `get-electron.js` | Downloads the Electron runtime. Replaces Electron's own installer, which npm 12 blocks and which exited silently on Node 26 |
| `src/app.js` | All screen logic: state, tabs (Guide, Route, Passives, Gear, Tree, Areas), guide cards, log handling, automatic quest ticks (`onNpcLine`, `questGuideCards`; `S.visit`, `S.auto`, `S.noauto`) |
| `src/data.js` | `AREAS`: every area per act with flags (town, side, trial, boss). Campaign quests per act: zones, tips, reward NPC (`npc`, `npcs`, `npcAct` when the reward is in another act) |
| `src/gear.js` | Parses API items and Ctrl+C item text; resistances, "replace first" checks, upgrade verdicts |
| `src/tree.js` | Builds the passive tree from GGG's export and picks the next node toward the Path of Building plan |
| `src/errors.js` | Red error banner; reports screen errors to the main-process log |
| `start.bat`, `update.bat` | Windows launcher (checks, install, safe-mode retry, logs) and offline updater |

Progress is saved to `%APPDATA%\Exile Ledger\state.json`. Logs: `exile-ledger-debug.txt` (launcher) and
`exile-ledger-app-log.txt` (app) next to `start.bat`, plus `%APPDATA%\Exile Ledger\debug.log`.

## Testing

- `npm test` runs the log, gear, updater and pathofexile.com (fake site) tests. The tree test needs GGG's export:
  `node test/tree.test.js path/to/data.json` (from
  https://raw.githubusercontent.com/grindinggear/skilltree-export/master/data.json).
- The real app runs on Linux under `xvfb-run` with `--no-sandbox --remote-debugging-port=9333`, which
  Playwright can drive with `connectOverCDP`. Set `EL_LOG` to capture the app log.
- If GitHub release downloads are blocked, `node get-electron.js` still fetches Electron through Node's fetch.

## Not verified yet

- Gear and passive sync against the real pathofexile.com. It was blocked in the build environment, so the
  response handling follows the known API shape and strips the newer `[Tag|Text]` mod markup. If the user
  reports an error, the Gear/Tree tab shows the message. Each sync logs a sample of the mods it received and
  saves the raw answer to `%APPDATA%\Exile Ledger\last-items.json` / `last-passives.json`.
- Automatic quest ticks assume NPC reward dialogue shows up in `Client.txt` as `] Name: text` (it does for
  most NPC lines, but not every reward has a spoken line). The **Reward waiting** card with **Done** is the
  fallback.
- `AREAS` in `src/data.js` is from memory (names, order, side/trial flags), especially acts 6–10. Area names
  must match the log's "You have entered" text to get ticks.
- Quest zones from memory in `src/data.js`: Piety's Pets (The Lunaris Temple Level 2) and
  Reflection of Terror (The High Gardens).

## Known limits

- pathofexile.com can lag well behind on newly allocated nodes. The app keeps its own list
  (`S.gear.pending`): **Took it** / Alt+Shift+P (`tookNode`), and on a level-up with a point still showing it
  assumes the shown node was taken (`assumeTaken`). An entry is dropped when the site lists it, or when the
  site has caught up by `base + ord` nodes without it. After a level-up it also re-reads passives on each
  zone change (`syncPassives`). `treeNext()`'s cache key must include level and quest points.
- The app can't mark nodes on the in-game tree (that would need screen reading). It copies the node name
  for the game's tree search (P, Ctrl+F, Ctrl+V) and draws its own map instead.
- Resistances count gear, allocated passive nodes and socketed jewels (from `get-passive-skills`), Alira and
  Kitava's penalty. Masteries, auras and ascendancy nodes aren't counted.
- Upgrade verdicts count life, resistances, movement speed, links and attack DPS, not spell damage or unique
  effects.
