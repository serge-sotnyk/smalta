// Runs the bots off the main thread, so the page stays smooth while they think.
import { solve, type BotRequest } from './bot-solve.ts';

addEventListener('message', (e: MessageEvent<BotRequest>) => solve(e.data, (reply) => postMessage(reply)));
