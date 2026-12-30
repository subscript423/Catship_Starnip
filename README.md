# Dogwatch

A cooperative starship game for a house full of old computers. You are the crew of the *Starnip*, a small ship in a navy
that happens to be cats. The other side is dogs. Everybody takes it very seriously.

One Node server runs the game. Every station is a browser page, so old laptops are fine. It never needs the internet.

## Run it

```bash
npm install
npm start
```

The server prints its address, something like `http://192.168.1.20:3000`. Open that on each machine and pick a station:

| Page | What it is |
| --- | --- |
| `/bridge.html` | Fly the ship. The captain sits here |
| `/engineering.html` | Share out the power, fix what breaks, and shoot when there is no gunner |
| `/tactical.html` | Claws, torpedoes and hackles (optional third station) |
| `/viewer.html` | The main viewer, for a TV or spare monitor. Nobody plays it |

If another machine cannot connect, open the port on the host: `sudo ufw allow 3000/tcp`. Needs Node 12 or newer.

`./kiosk.sh bridge HOST:3000` opens a station full screen, keeps the display awake, hides the pointer and lets Chromium play
sound without a click. Leave with Alt+F4. **F** on any page is plain full screen. `./kiosk.sh show HOST:3000` puts the cats'
own show on a TV.

## What everything is called

| In the game | What it is | In the code |
| --- | --- | --- |
| Zoomies | engines | `engines` |
| Whiskers | sensors | `sensors` |
| Claws | weapons | `weapons` |
| Hackles | shields (theirs too) | `shields` |
| Swipe **Q** | the main guns | `swipe` |
| Pounce **E** | fire a torpedo | `torpedo` |
| Swat **R** | shoot down an incoming torpedo | `defense` |
| The Pack | the enemy: Hounds, Terriers, Mastiffs, and Cerberus | `hound` `terrier` `mastiff` |

**Changing the names.** The game, the ship, the home port and headquarters are four lines in `names.js`. Restart the server and
every screen follows. (If Dogwatch ever turns out to be taken: `GAME: 'Starship: Catnip'`.)

## Who is on watch

At the briefing each station picks a cat, and that cat's portrait sits at the station for the whole mission. It reacts: worried
when a torpedo is close, wild-eyed when engineering has something to fix, asleep when the game is paused.

If you do not pick, you get one of three lieutenants: Biscuit, Button and Sock. The other eleven are captains, and in the Battle
of Harrow Gate they have ships of their own. So if you take Moonpie, a lieutenant goes over to mind *Midnight*, with lines to match.
Two stations cannot have the same cat: picking one that is taken swaps them.

Coats, eyes, ships and everything anybody says are in `fleet-crew.js`, which is only data. Safe to play with.

## Playing alone, and cats on their own

**Any seat you do not fill, a cat runs.** Open just the bridge and cast off: Button fixes things and Sock shoots. Open just tactical
and Biscuit flies you there. With no bridge open, whichever station you are at picks the mission and casts off.

- **On the briefing** the watch list says who is *unsupervised*. Next to each seat you can put a cat on it or leave it empty. Click a
  cat's name there to choose which cat it is.
- **Touch any control** and that seat is yours, mid-turn or mid-repair. The puzzle stays exactly as the cat left it.
- **H**, or the button under the portrait, hands it back.
- If you took a seat from a cat and then wander off, the cat gives you a warning after about half a minute and takes it back at 45
  seconds. A seat you started in yourself is never taken for sitting still.
- If a machine drops off the network, a cat covers it until it is back. If you told the briefing to leave that seat empty, the game
  pauses instead.
- With players on both the bridge and engineering, tactical stays empty unless you say otherwise, and engineering does the shooting.

They play by your rules. The pilot turns the same dial, the engineer has one pair of paws and one repair at a time, and on the Red Dot
they get the same warmer and colder as you. Nervous cats react a little sooner, sleepy ones a little later. They talk: if you are
flying and the gunner cannot reach something, it tells you which way to turn.

**Cat covering engineering means nobody has to run.** For the running-between-rooms version, open the engineering page on its machine
as before. That makes the seat a player's, and the alarm means it.

### Let the cats fly

A cat in every seat, one mission after another, for showing the game off or for company. Start it with **Let the cats fly** on the
briefing, **Watch the cats play it** on the start page, or **Space** on the main viewer. It also starts by itself if a briefing or a
report has been left alone for four minutes.

Open any station to see that cat's paw on the controls. The main viewer shows each repair in a window as the cat does it. Touch a
control on any station to sit in: the show waits for you, and carries on when you wander off. **Stop the show** (or Esc on the viewer)
goes back to the briefing with whatever you had picked.

## Two players

1. Start the server on any machine, open the bridge on one and engineering on another.
2. The engineer can stay in the engineering room, or you both start on the bridge and the engineer **runs** when the alarm goes
   off. The second way is the real point of the game.
3. While something is broken, the bridge says **NOBODY IS IN ENGINEERING** until somebody touches that console. If nobody shows up,
   the engineering machine sounds the alarm every 9 seconds so it carries through the house.
4. **P** pauses everything on any station.
5. The captain picks Easy, Normal or Hard at the briefing. It changes how often you get hit, how long you get to fix things and how
   hard the torpedoes are.

Browsers will not open a microphone on a plain `http://` address, so there is no voice chat. Phones or shouting both work.

**Keep the machines awake.** XFCE's power manager can override the launcher: Settings, Power Manager, Display tab, and turn off
blanking, sleep and switch-off. Turn off the screensaver too. On Firefox, allow autoplay for the server's address.

**A third player** opens tactical and takes over the shooting, target picking, and the claws and hackles sliders. Start the server
with `CREW=3` for the faster pacing.

## The missions

| Mission | Clock | What it is |
| --- | --- | --- |
| **The Can Opener** | 20 min | Scan a wreck, download a beacon, survive the ambush, get home. A bit of everything |
| **The Vacuum** | 7 min | A rescue run through a storm. Nobody to fight, but hits come about 2.6 times as often, two at once, on any system |
| **The Warm Spot** | 16 min | Hold a colony against the Pack, in waves. The combat mission |
| **The Red Dot** | 16 min | Hunt a hidden signal that is somewhere different every time. Stronger means closer |
| **Kitten School** | none | Five short lessons, then the whole map to explore. Nothing can hurt you |
| **Battle of Harrow Gate** | none | Twelve ships in the line and you are one of them. About 10 minutes. You may well lose, and that is fine |

`MISSION=red-dot npm start` boots straight into one. The names there are `can-opener`, `the-vacuum`, `warm-spot`, `red-dot`,
`kitten-school` and `harrow-gate`.

**To scan:** get within range, slow to 6 or less and hold. More power to the whiskers scans faster. **To dock:** get close and slow
to 2 or less. **You lose** if the clock runs out or the hull reaches 0. The hull only bleeds while something is *offline*, so fast
repairs are what keep the ship alive. Flying through the Kibble Belt triples how fast the next hit arrives.

### Kitten School

The coach panel on each station has tips for that station. **T** hides it, **N** on the bridge skips a lesson. The cats will do
the lessons for any station you have not opened. After lesson 5 you can fly anywhere, with an occasional practice fault that has no deadline.
To turn those off, delete the `roam` block in `tick()` in `server.js`.

### Battle of Harrow Gate

1. **Muster.** Form up while the captains check in. **N** skips the wait.
2. **The line.** Waves of Hounds, Terriers and Mastiffs.
3. **Cerberus.** Three shield generators, four turrets and a main gun. Each part can only be hit from the side it faces.
4. **The run.** With the generators gone its reactor is open, and it starts charging one enormous last shot.
5. **The retreat,** if the line breaks. Everybody runs for the gate, and there are escape pods out there.

Worth knowing:

- The red strip on the chart is the main gun's line of fire. Do not be in it.
- *Second Helping* fixes your hull and hands out torpedoes: get within 115 and slow to 5 or less.
- Hull at zero does not end it. You are crippled and they lose interest. Fix zoomies and claws, get the hull over 55%, and you are back in.
- Swat also saves friends if nothing is aimed at you.
- They lose track of you inside the Tabby Drift. Torpedoes tend to hit rocks in the Litterbox.
- Pods: within 60, slow to 4 or less, hold 2.5 seconds. To leave: stop inside the gate for 2.5 seconds.
- Ships are lost. **Captains never are.** Every one of them makes it to a pod and complains about it on the radio.

## Fighting

| | Hull / hackles | What it does |
| --- | --- | --- |
| **Hound** | 170 / 110 | The all-rounder. Torpedoes from 150 to 250 out, bites inside 150 |
| **Terrier** | 50 / 40 | Fast, no torpedoes. Gets in close and will not let go of your hackles |
| **Mastiff** | 240 / 160 | Slow and heavy. Sits further out than your claws reach and throws three slow torpedoes at a time |

- **You have to point the ship.** Swipe reaches 100 degrees either side of the bow. Torpedoes leave from the bow or the stern, 45
  degrees either side. Swat works all round. (`ARCS=0` turns this off.)
- **Tab** or a click locks a target, **C** lets go. With nothing locked, each weapon takes the nearest thing it can hit.
- Every swat costs one swipe of charge. An engineer who only defends never gets hit, but the fight never ends.
- Turn away from a Hound's torpedoes and run. Cut across the front of a Mastiff's.
- Four systems share 250 points of power. Raising one takes from whichever other has the most.

## Repairs

Something breaks, the alarm goes, and a repair opens in engineering. Fix it in time and it is back to normal. Too slow, and it goes
offline until you do.

| Puzzle | How it works | Breaks on |
| --- | --- | --- |
| **Follow the red dot** | Three dials steer the dot onto the paw print. It sharpens as you get close | Zoomies, whiskers, claws |
| **Press the paw pads** | Watch the toes light up, press them in the same order. Keys 1 to 4 work | Zoomies, claws, hackles |
| **Match the purr** | Three dials reshape your wave until it lies on top of the cat's. The cat tells you how you are doing | Whiskers, hackles |
| **Untangle the yarn** | Join five loose ends to the right balls. Picking an end lifts it out of the knot | Whiskers, claws |
| **Clear the hairball** | Hold HACK to push it back. Keep it between the lines for 6 seconds | Zoomies, hackles |

Color is never the only clue: every strand has a symbol and a name.

`CREW=1` is slower for one player, `CREW=2` is the default, `CREW=3` is faster with two repairs at once.

## Keys

| Key | |
| --- | --- |
| Enter | cast off / fly again |
| Arrows or A D | turn (Shift for one degree at a time) |
| W S, X | speed, all stop |
| Z | chart view |
| Click the chart | steer that way |
| Q E R | swipe, pounce, swat (engineering and tactical) |
| Tab, C | next target, let go |
| H | hand this station to a cat, or take it back |
| P, M, F | pause, music, full screen (any station) |
| N, T | skip a lesson or the muster, hide the coach |

On the main viewer: **M** music, **S** sound effects, **H** hide the frame, **C** other ships' cameras in Harrow Gate, **F** full screen,
**Space** let the cats fly, **Esc** stop them.

## Looks

*Wardroom* is the first look: brass plates, dials and an ink-on-paper chart. The code is ready for more. A look is two files in
`public/looks/`, a stylesheet and a small script with the chart colors, plus one line in the `LOOKS` list at the top of
`public/look.js`. With two or more in that list, the start page shows a picker, and each machine remembers its own choice.

## Music and sound

Everything is made live in the browser, so there are no audio files. The score follows what is happening, and every machine works
it out for itself, so they stay together. **M** or the Music button goes through Off, Low, Med and High. Browsers stay silent until
the first click unless you use the kiosk script. When you fix something, the ship purrs.

## How it is built

| File | |
| --- | --- |
| `names.js` | the game, the ship, the home port, headquarters |
| `server.js` | the simulation at 10 Hz: movement, fog, missions (the `MISSIONS` table), combat, damage |
| `fleet.js`, `fleet-crew.js` | Harrow Gate, and everybody in it |
| `crew-seats.js` | who is at each station, handing over, and the show (`SHOW_LIST` is the running order) |
| `crew-bots.js` | how the cats fly, fix and shoot |
| `crew-talk.js` | what they say while they do it. Only data, safe to play with |
| `public/look.js`, `public/looks/` | the look. `C('foe')` is a chart color, wherever you see it |
| `public/base.css` | layout shared by every look |
| `public/cats.js`, `public/crew-ui.js` | drawing cats, and who is on watch |
| `public/repairs.js` | the five puzzles |
| `public/paws.js`, `public/seats.js` | the paw on the controls, and whether this station is yours or a cat's |
| `public/mission-ui.js`, `coach.js`, `combat-ui.js`, `fleet-ui.js` | briefing and reports, lessons, targeting, the fleet |
| `public/viewer.js`, `public/models.js` | the main viewer and every ship and place in it |
| `public/music.js`, `public/audio.js` | the score and the sound effects |
| `tools/battles.js` | the cats play whole missions as fast as the machine can go, for balancing |

The server owns everything. Stations only send what you press and draw what they are told, so one that drops off just comes back.

### Testing

```bash
DEBUG=1 npm start               # stations may send {t:'debug', cmd:...}: damage, teleport, goto, spawnType, stage, hull...
MISSION_MINUTES=30 npm start    # override every clock
SCAN_SECONDS=10 npm start       # faster scans
EVENT_SCALE=0.2 npm start       # hits come five times faster
SIM_SPEED=10 npm start          # everything ten times faster
SEAT_IDLE=45 npm start          # seconds before a cat takes back a seat it lent you
SHOW_IDLE=240 npm start         # seconds of nobody touching anything before the show starts by itself. 0 = never
PORT=4000 npm start
node tools/battles.js 60                 # the cats fight 60 Harrow Gates on each difficulty
node tools/battles.js 40 normal all      # and 40 of every mission on Normal
node tools/battles.js trace normal red-dot
```

How the cats do by themselves at Harrow Gate: every battle on Easy, a bit over half on Normal, about a quarter to a third on Hard. In
the other missions they nearly always get home on Normal; the Warm Spot on Hard is about even. The balance tables are at the top of
`fleet.js`.

Fonts: Rokkitt and Saira Condensed, both under the SIL Open Font License (the licenses are next to them in `public/fonts/`).
