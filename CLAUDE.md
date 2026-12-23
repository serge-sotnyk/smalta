# Smalta

A two-player territory game for browsers, phones and TVs. What it is and how to run it: `README.md`.
Why things are the way they are: `docs/decisions.md` (add a short entry for every non-obvious decision).

## Rules of the house

- Code, comments, commits and `README.md` in English; the game's text in Ukrainian and English (`src/ui/i18n.ts`).
- `src/core/` never touches the browser. The rules of the game live only there; `engine.test.ts` must keep passing.
- The match reports events and knows nothing about graphics; skins draw them. See `src/skins/skin.ts`.
- No third-party assets and no requests to other servers. Fonts: free licence, with Cyrillic, in the repository.
- TVs run an old WebView. The build target is Chrome 90: no newer CSS or JS without a fallback
  (`roundRect`, `Array.at`, `inset` shorthand in canvas filters, `:has`, container queries, `color-mix`, `dvh` alone...).
- Everything stored in the browser starts with `smalta` (the origin is shared with other projects).
- The whole game must be playable with arrows, Enter and Esc only, and fit every screen without scrolling.

## Checks

- `npm test`, `npm run build` (includes the type check).
- `npm run e2e` after a build, when screens, controls or skins changed (`-- remote touch` runs a part). Look at the
  screenshots in `.e2e/` too.
- `npm run tournament` after any change to `src/core/` (compare with the table in `docs/decisions.md`).
