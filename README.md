# Exile Ledger

A Path of Exile 1 campaign companion that floats on top of the game. It reads the game's log file
(`Client.txt`) to see which zone you're in and what level you are, then tells you what to do next.

It only reads the log the game writes. It never sends input to the game or reads game memory.

## Running it (Windows)

1. Install Node.js (LTS) from https://nodejs.org if you don't have it.
2. Unzip this folder somewhere, for example `Documents\exile-ledger-app`.
3. Double-click `start.bat`. The first run installs what it needs, which takes a minute.

Or from a terminal in this folder: `npm install`, then `npm start`.

To build a single `Exile Ledger.exe` you can keep on your desktop: `npm run dist`. The file lands in `dist\`.

**Set Path of Exile to Windowed Fullscreen** (Options > Graphics > Mode). Overlays can't draw over
exclusive Fullscreen.

## Updating

You never need to delete or extract anything again:

1. Download the new `exile-ledger-app.zip` into your Downloads folder.
2. A green bar appears in the overlay: **Version x is ready**. Click **Update now**.

The app copies the new files over the old ones and restarts. Your progress, the installed Electron
runtime and your logs stay. Replaced files are backed up in `.backup\<old version>`. It checks
Downloads every 10 minutes; **Backup and reset** > **Check for updates** checks straight away.

If the app won't start, close it and run `update.bat` instead: it does the same thing, then starts the app.

**Fully automatic:** put this folder in a GitHub repository and write its name in `update.json`
(`"repo": "your-name/exile-ledger"`). The app then checks GitHub every 6 hours and updates from there,
with no downloading at all.

## If it closes straight away

`start.bat` now stays open when something goes wrong and prints what happened. It writes two files
next to itself:

- `exile-ledger-debug.txt`: the launcher's checks and the install output
- `exile-ledger-app-log.txt`: everything the app itself reports, including crashes

Other launchers:

- `start-safe.bat`: turns off transparency and graphics acceleration. Use it if the window is black,
  invisible, or crashes. `start.bat` tries this automatically after a crash.
- `start-debug.bat`: also opens the developer tools next to the overlay.

Errors on the app screen also show as a red banner at the top of the overlay.

If the Electron runtime won't download (antivirus or firewall), the launcher prints a github.com link.
Download that zip in your browser, leave it in your Downloads folder or put it next to `start.bat`, and run
`start.bat` again. `get-electron.js` checks the file's checksum and unpacks it.

## What the Guide tab tells you

Cards are sorted by importance:

- **In this zone**: when you walk into a zone that has a quest objective, the app shows what to do there.
- **Missed points**: when you move on to a new act with a passive-point quest left undone.
- **Under-levelled / over-levelled**: compares the zone's level with yours using the game's experience penalty range.
- **Cap your resistances**: after each Kitava fight, if the resistances you entered on the Gear tab are below 75%.
- **Allocate points**: the next step in your leveling plan once you have the points. Import a Path of Building code on the Passives tab to fill the plan.
- **Next objective**: the next unticked quest in your current act.
- **Labyrinth**: when you're ready for the Normal, Cruel or Merciless Labyrinth.
- **Gear**: slots you've marked for replacement.

Done automatically from the log: your character name, class, level, current act, current zone, and
ticking off each act boss when you reach the next act.

**Quests tick themselves.** The game log records every zone you enter and what NPCs say to you. When the
NPC who gives a quest's reward talks to you, in the right act, after you've been to the quest's zone, the
quest is ticked and a **Ticked automatically** card appears with **Undo**. An undone quest is never
ticked again. Walking into town with a reward waiting shows **Reward waiting: Talk to …**. If your tree on
pathofexile.com has more points than your level and ticked quests explain, the guide says so. The Route
tab marks quests as *auto* or *visited*.

## Gear tab: automatic

The app reads what you're wearing from pathofexile.com, the same source Path of Building's import
uses. It never reads game memory or the screen.

1. Open the Gear tab and type your account name once (top right of pathofexile.com, ends in #1234).
   The character name is optional: leave it empty and pick yours from the list.
2. Make your Characters tab public: pathofexile.com > My Account > Privacy.

If a sync fails, the Gear tab says why, and **Technical details** shows what pathofexile.com answered.
**Copy details** puts it on the clipboard to send along with a bug report.

After that it syncs by itself when you level up or enter a town (at most once a minute), and shows:

- **Resistances** from your gear, passive tree and jewels, plus Alira if you chose her, minus Kitava's
  penalty. They should match the Defence page of the character sheet (masteries and auras aren't counted).
- **Replace first**: empty slots, white or magic items, armour with no life, boots with no movement
  speed, a body armour short on links, old items, unused flask slots.
- **Ctrl+C check**: hover any item in game (ground, vendor, stash) and press Ctrl+C. The overlay says
  whether it's an upgrade over what you wear in that slot, from life, resistances (only up to the cap),
  movement speed, links and weapon attack DPS. Spell damage and unique effects aren't judged.

The app only looks at clipboard text that starts with `Item Class:` or `Rarity:`, which is what the game
copies. Things you can't wear (currency, gems, maps) get a short note instead of a verdict.
Both features can be switched off on the Gear tab. If you'd rather not connect, the old by-hand tracker
is still there under **Track gear by hand instead**.

## Tree tab: your next passive point

The app compares the nodes you've taken (from pathofexile.com, same connection as the Gear tab) with
your Path of Building plan, and picks the single next node to take: the first step on the shortest route
to the nearest notable, keystone, jewel socket or mastery in your plan.

1. Import your Path of Building code on the Passives tab. Each tree in the build is a plan stage.
2. Connect your character on the Gear tab, if you haven't already.

Then:

- The Guide shows **Take: <node>** while you have unspent points, and **Next point** otherwise.
- **Copy for tree search** puts the node's name on the clipboard. In game press **P**, **Ctrl+F**,
  **Ctrl+V** and the game highlights it. Small passives share names (several "Intelligence" nodes), so
  check the map for the one next to your taken nodes.
- The **Tree** tab (or **Alt+Shift+T**) shows a map laid out like the in-game tree, with what you've taken,
  your plan, the route and the next node.
- Plan steps tick themselves off when every node of their stage is taken. Nodes you've taken that aren't
  in the current stage are listed for respec.
- The tree data comes from GGG's official export on github.com and is cached for a week.

The app can't draw a marker on the game's own tree: it would have to read the game's screen or memory to
know where you've scrolled, and that isn't allowed.

**After you spend a point**, press **Took it** on the card (or **Alt+Shift+P** in game) and the next node
shows right away. If you don't, the app assumes on your next level-up that you took the node it showed, so
the card keeps moving even when pathofexile.com is slow to update. The site's data corrects it later.

## Areas tab

Every area of all ten acts, including side areas the in-game world map hides until you find them. Each
shows whether you've been there (from the game log), its area level once visited, and tags for towns,
side areas, Labyrinth trials, act bosses and quest rewards. Your current area is highlighted.

## Hotkeys (work while the game has focus)

| Keys | What it does |
| --- | --- |
| Alt+Shift+N | Mark the top card done |
| Alt+Shift+L | Lock/unlock: when locked, clicks pass through to the game |
| Alt+Shift+G | Hide/show the overlay |
| Alt+Shift+T | Show the passive tree map |
| Alt+Shift+P | I took the passive node the app shows |

There's also a tray icon with the same options and a **Choose Client.txt** item.

## Finding Client.txt

The app checks the usual install folders. If it can't find the file, click **Choose Client.txt** and pick
`logs\Client.txt` inside your Path of Exile folder, for example:

- Standalone: `C:\Program Files (x86)\Grinding Gear Games\Path of Exile\logs\Client.txt`
- Steam: `C:\Program Files (x86)\Steam\steamapps\common\Path of Exile\logs\Client.txt`

## Moving progress over from the web version

In the web version, open **Backup and reset** > **Copy backup**. In the app, switch to the full view,
open **Backup and reset**, paste the backup and click **Restore from backup**.

## Files

- `main.js`: the overlay window, tray, hotkeys, and saving
- `logwatch.js`: reads `Client.txt` (tests: `npm test`; the tree test needs the tree data file passed in)
- `get-electron.js`: downloads and checks the Electron runtime
- `updater.js`, `update.bat`, `update.json`: in-place updates
- `preload.js`: the bridge between the window and the app
- `src/`: the screen (`index.html`, `style.css`, `app.js`), campaign data (`data.js`) gear reading (`gear.js`) and the passive tree (`tree.js`)

Progress is saved to `%APPDATA%\Exile Ledger\state.json`.
