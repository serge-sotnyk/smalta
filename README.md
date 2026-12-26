# Smalta

A two-player territory game on a mosaic of coloured glass. Each player holds a corner of the board. On your move you
choose a colour: your territory turns into it and joins the neighbouring tiles of that colour. Cut your opponent off
from a part of the board and all of it is yours. Whoever holds more than half of the board wins. A game takes about five
minutes.

**Play: <https://serge-sotnyk.github.io/smalta/>** (also `skins.html` there: one recorded game in all skins side by side)

- Against the computer (ten opponents, each with a way of playing), two people on one device, or two bots to watch.
- Boards of 8×8, 16×16 and 32×32 tiles, 6 to 8 colours. The colours can be told apart with colour blindness; marks on
  the tiles can be switched on as well.
- Three skins, sounds and generated music, Ukrainian and English.
- Computers, phones, tablets and TVs; can be installed and then works offline. No accounts, no trackers, no requests to
  other servers. The settings and the unfinished game are kept in the browser.
- A link such as `?seed=123&n=16&colors=7` opens the same board for anyone.

## Controls

| | |
|---|---|
| Mouse | point at a colour or a tile to see what it takes, click to move |
| Touch | a tap on a colour moves at once; a tap on a tile shows the capture, a second one moves |
| Keyboard | `1`–`8` move at once; `←` `→` choose, `Enter` moves; `M` music, `S` sounds; `Esc` menu |
| TV remote | `←` `→` choose, OK moves, Back opens the menu or goes back |

## Development

Needs Node.js 22 or newer.

```bash
npm install
npm run dev
```

| Command | What it does |
|---|---|
| `npm run dev` | development server, <http://localhost:5173/smalta/> |
| `npm run dev:lan` | the same, open to phones and TVs in the local network |
| `npm test` | unit tests |
| `npm run build` | type check and build into `dist/` |
| `npm run preview` | serves `dist/`; the service worker (offline play) exists only here |
| `npm run e2e` | plays the built game in Google Chrome with every kind of control on every screen size, about a minute; screenshots go to `.e2e/` |
| `npm run tournament` | plays the bots against each other; `-- 8` or `-- 16 --games 40` for a part |
| `npm run icons` | draws the icons and the TV banner again (needs Google Chrome); the results are committed |

`?tv=1` turns on the TV layout (large text, margins) in any browser.

### Layout of the code

| Path | Contents |
|---|---|
| `src/core/` | the rules, the bots and the record of a game; no browser in it |
| `src/game/` | a game in progress (`match.ts`), the bot worker, what is saved |
| `src/skins/` | the skins; `skin.ts` says what a skin is, `view.ts` is what they share |
| `src/actors/` | the animals: shapes, joints, moods |
| `src/audio/` | instruments, effects and music, all computed |
| `src/ui/` | menus, the game screen, the layout for every screen, texts |
| `src/lab/` | the skin lab, `skins.html` |
| `src/platform/` | installed app, updates, full screen |
| `tools/` | tournament, browser checks, icons, service worker |
| `android/` | the Android app |

Why things are the way they are: [docs/decisions.md](docs/decisions.md).

## Publishing

Every push to `main` publishes the site to GitHub Pages (`.github/workflows/pages.yml`). It needs **Settings → Pages →
Source: GitHub Actions**, once. The site is built for the path `/smalta/`.

The domain is shared with other projects, so everything stored in the browser has a name that starts with `smalta`, and
the service worker removes only its own old caches. A new version downloads in the background and is switched to at the
next start, or with "Update the game" in the settings.

## Android app (TV, phone, tablet)

`android/` is the built site in a full-screen WebView. GitHub Actions builds it (`.github/workflows/android.yml`): open
the latest run of the *Android* workflow and download `smalta.apk`. To install it on a TV, copy the file to a USB stick
and open it with a file manager, or use the network:

```bash
adb connect <the TV's address>
adb install -r smalta.apk
```

The APK is signed with a key that lies in this repository, `android/app/sideload.p12` (password `android`). **It is
public on purpose**: it only lets a newer APK install over an older one and keep the saved game. Anyone can sign an APK
with it, so install only the files you built yourself or took from this repository's own workflow runs, and do not use
the key for a store.

A local build needs JDK 17, Gradle 8.14 and the Android SDK:

```bash
npm run build && gradle --project-dir android assembleRelease
```

## Licence

The code, graphics, sounds and music are under the [MIT licence](LICENSE). The fonts are
[Dela Gothic One](https://github.com/syakuzen/DelaGothic) and
[Commissioner](https://github.com/kosbarts/Commissioner), both under the SIL Open Font License; its texts are next to
the files in `src/assets/fonts/`.
