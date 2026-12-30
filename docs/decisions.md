# Decisions

Short notes on choices that are not obvious from the code.

## Rules and bots

- The engine and the bots are used as given; `src/core/record.ts` adds the record of a game: seed, settings, who moved
  first, the moves. Any position is a replay of it, so saving, undoing for display and the skin lab need nothing else.
- A bot's random choices come from the seed and the move number, so the same record always gives the same bot move.
- **Ten opponents out of a few ways of thinking** (`src/core/levels.ts`). There were six, one for each bot, and the steps
  between them were uneven: the second won 99% against the first, the fourth on 32×32 85% against the third and on 8×8
  only 43%. An opponent now follows one way of thinking in a share of its moves and another in the rest, and the shares
  are set for each board size so that every level wins a little more often than the one below. Measured with
  `npm run tournament` (7 colours, sides swapped; share of games each level wins against the one below it):

  | Board | Games | Hamster | Hare | Owl | Beaver | Crab | Raccoon | Fox | Bat | Dragon |
  |---|---|---|---|---|---|---|---|---|---|---|
  | 8×8 | 2000 | 69% | 55% | 56% | 54% | 52% | 53% | 54% | 54% | 52% |
  | 16×16 | 1200 | 72% | 59% | 57% | 57% | 57% | 56% | 56% | 59% | 58% |
  | 32×32 | 400 | 79% | 66% | 62% | 64% | 70% | 65% | 64% | 66% | 64% |

  On 8×8 the steps are small because luck decides more there: even the last level wins only 71% against the second.
  The numbers compare bots with bots; how hard a level is for a person they do not say.
- The first step is bigger on purpose: the Crow, with a random move in four or five, is for those who only learn.
- On 8×8 the corners are too small to be worth cutting off, so the Crab and its neighbours only race to the centre and
  look six moves ahead from there.
- Equal bots win more often when they move first: about 60% on 8×8, 58% on 16×16, 56% on 32×32. So it is drawn by lot,
  and against the computer it can be chosen.
- Records and settings of the time of six levels are read too: the animal stays the same, its number changes.

## The idea of the look

- **Two waves from two corners.** The game is two colours spreading from opposite corners, so everything is built of
  rings around those corners: the wall behind the title and the board, the ripples inside a territory, the entrance of
  the tiles, the score strip that fills from both ends towards a gold stud at the half.
- **Material.** Free tiles are cut glass with mortar between them; a territory is glass melted into one pour, held by a
  metal wire (gold: player 1, silver: player 2). "Many pieces" against "one shape" is what tells ownership at a glance,
  even next to a free tile of the same colour.
- **The rivals are animals whose coat is the colour of their territory**, so the figure shows the current colour too.
  People are a cat and a goat. Bots have the figure of their way of playing: Crow (*ґава*; in Ukrainian "to catch
  crows" is to daydream) forgets to look; Hamster grabs the most; Hare leaps between grabbing and counting; Owl counts
  ahead; Beaver counts and gnaws corners off; Crab snips them off; Raccoon snips and pinches places; Fox gets there
  first; Bat hears ahead when it is awake; Dragon (*Змій*) is a fox that thinks with three heads.
- Other skins keep the shapes and the idea and change the material: thread on linen, paper on a cutting mat. The
  figures are one set of flat shapes on joints; each skin renders them in its own material.
- Fonts: Dela Gothic One (heavy letters take a mosaic fill well) and Commissioner; both OFL, Latin and Cyrillic subsets.

## Skins

- A skin is a `Skin` object (`src/skins/skin.ts`) and a subclass of `View`. The base class keeps the layers, the timing
  of a move, the figures' moods and the score; a subclass draws the materials. Every skin has its own palette, voice of
  the sounds and CSS section, so the menus change with it.
  - *Smalta*: glass, seen from above. The main one.
  - *Stitches*: cross-stitch on linen, territories in satin stitch edged with a cord. The figures are drawn small and
    turned into stitches of a few fixed threads, at 12 frames a second: one dot a stitch, enlarged, under one picture of
   the threads' light and shade.
  - *Paper*: pseudo-3D. Free tiles are low blocks, territories rise above them, the captured blocks jump up. An oblique
    projection (the top of a block is its own square shifted, not squeezed) keeps every tile a full-size target.
- Everything is Canvas 2D: no skin needed WebGL, and old TVs are slow at starting it.
- The skin lab (`skins.html`) plays a recorded game through the same `View` and `Hud` as the game itself, whole screens
  side by side, not only the boards: a skin has to work together with its palette, numbers and figures. The games are
  stored as seed and moves (`src/lab/games.ts`).

## Speed on a TV

Measured on a Xiaomi TV of 2019 (four slow cores, Mali-470, 1.8 GB, WebView 138), a 32×32 game of two bots, frames a
second before and after: Smalta 30 → 52, Stitches 21 → 53, Paper 11 → 41. The look is the same on every device: nothing is
simplified for slow ones. What made the difference, in this order:

- An empty canvas costs as much as a full one: the TV lays it over the screen every time. So layers with nothing on them
  are hidden (`reveal`), the wall is opaque, and so is the ground, with a copy of the wall at its edges.
- The light around the player's territory breathes from the same 30-a-second clock as the figures. As a CSS animation it
  made the browser put the whole screen together 60 times a second.
- Paths are drawn one by one, rectangles and pictures all at once. The sides of the paper blocks are slanted rectangles
  (`setTransform` + `fillRect`), free blocks and figure parts are ready pictures, and a wave redraws only what changed.
- `fillStyle` with a pattern on a layer that changes stops everything for 150 ms, so stitched cells are cut out of a
  ready cloth (`Threads.patch`).
- A figure changes colour part by part within a few frames (`Pictures`), because all of it at once takes 90 ms.
- If the frames of a wave come slower than 45 a second, the figures and the score strip take turns: one of them a frame.
- The board has whole-pixel coordinates: a canvas between two pixels is blurred, and slower to draw.
- Thin curves are filled, not stroked, on the living parts of a face: this TV's graphics chip leaves cracks around
  stroked circles.
- What is left: starting a game holds the TV for about a second while the wall and the board are laid.

To measure: `adb reverse` the dev server's port to the TV and open the game in a WebView that allows debugging. The
numbers of a desktop browser, even throttled, say nothing about a TV: its processor waits for the graphics chip.

## Colours

- The palettes were found by simulated annealing over the smallest CIEDE2000 distance between any two colours, at once
  for normal vision, protanopia, deuteranopia and tritanopia (Machado 2009), with each hue held to its own range.
  `src/skins/palettes.test.ts` keeps the result: at least 25 for normal vision and 15 for the others with 8 colours.
- Games with 6 or 7 colours use the first ones, which are the farthest apart.

## Screen and controls

- The layout is one pure function (`src/ui/layout.ts`) tested on 17 screen sizes for "all visible, no overlap".
- Player 1 stands by the top left corner of the board and player 2 by the bottom right one on every screen. The score
  strip fills from the same sides, so the half mark in the middle is the finish for both.
- The person always is player 1. Who moves first is drawn anew for every game, on the same board too, unless it is
  chosen in the menu; then the token only shows it, without a toss.
- The result takes the palette's place, so the final board stays in sight.
- Music and effects have a switch each on the game screen, and M and S on the keyboard (by the place of the key, so they
  work in the Ukrainian layout too). A remote cannot leave the palette, so on a TV the switches are in the pause menu
  instead, right under "Continue". Switching off keeps the volume.
- Touch on the board: the second tap may land on any tile that the preview lights up in that colour, not only on the
  very same group. With 11 px tiles a finger often lands next door, and the move is the same anyway. A tap on another
  reachable group shows that group instead of only hiding the first.
- With a remote the capture of the chosen colour is shown by itself once the other player's move has settled, and OK
  without anything shown first shows. So no move is made blindly.
- A mouse that already rests on the next tile (or colour) when the turn comes shows its capture in the same way. The
  browser says nothing about a mouse that does not move, so the app remembers where it was last seen.
- Presses in the first 0.22 s of a person's turn are ignored: they were meant for the turn before (two people with one
  remote).
- A bot's move comes 0.8 s after the person's (the task asks for at least 0.5 s): the wave of the person's move takes up
  to 0.7 s and should be seen to the end.

## Sound

- Nothing is recorded: the instruments are computed at the first press (`src/audio/synth.ts`) into a few samples, and a
  note is one buffer with one gain. Live synthesis with many oscillators would be too much for a TV.
- Each skin has its own instrument: struck glass, plucked string, wooden bars.
- Effects and music share one pentatonic scale and move to a new key together, so an effect always fits the music under
  it. Every colour has its own note. The person's captures climb and the opponent's descend.
- The music is composed while it plays (`src/audio/score.ts`): slow chords, short phrases that come back with another
  ending, and silence between them, a third of the time or so. The tests hold it to "few notes and enough silence".
- The levels were set by rendering offline and measuring (nothing clips; the music lies about 12 dB under the effects at
  the usual volumes), not by ear.

## Publishing

- The service worker takes the whole build into one cache before it is used, so a page never mixes two versions. It
  matches with `ignoreVary`: a server that answers `Vary: Origin` (Vite's preview does) would otherwise hide the cached
  module scripts from the page, and the game would not start offline.
- The icons and the TV banner are drawn by the main skin itself (`tools/icons/`) and committed, so CI needs no browser.
- The orientation is not locked anywhere: the layout has a form for upright, for wide and for low screens.
- The Android app tells the page that it is on a television (`?tv=1`, from `UiModeManager`); in a browser it is guessed
  from the browser's name.
- `npm run e2e` checks the built site, not the sources: it needs Chrome, so it is run by hand and not in CI.

## Several tabs

- There is one saved game for all tabs, and the last move made anywhere is what is saved. "Continue" reads it again when
  pressed, and a finished game removes the save only if it is an earlier point of the same game (`continues` in
  `record.ts`), so that a forgotten tab does not take away a newer game.
