# Decisions

Short notes on choices that are not obvious from the code.

## Rules and bots

- The engine and the bots are used as given; `src/core/record.ts` adds the record of a game: seed, settings, who moved
  first, the moves. Any position is a replay of it, so saving, undoing for display and the skin lab need nothing else.
- A bot's random choices come from the seed and the move number, so the same record always gives the same bot move.
- Measured with `npm run tournament` (7 colours, sides swapped; share of games each level wins against the one below):

  | Board | Games | 2 > 1 | 3 > 2 | 4 > 3 | 5 > 4 | 6 > 5 |
  |---|---|---|---|---|---|---|
  | 8×8 | 400 | 99% | 60% | **43%** | 57% | 54% |
  | 16×16 | 300 | 99% | 77% | 57% | 67% | 61% |
  | 32×32 | 30 | 100% | 83% | 87% | 90% | 70% |

  On 8×8 level 4 is weaker than level 3: the corners are too small to be worth cutting off. Known, left as it is.
