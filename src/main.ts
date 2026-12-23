import './ui/fonts.css';
import './ui/app.css';
import './ui/skins.css';
import { App } from './ui/app.ts';

const app = new App(document.getElementById('app')!);
// The title is drawn with the game's font, so wait for it, but not for long.
const fonts = ['Dela Gothic One', 'Commissioner'].map((f) => document.fonts.load(`20px '${f}'`, 'Аa1'));
void Promise.race([Promise.allSettled(fonts), new Promise((r) => setTimeout(r, 1500))]).then(() => app.start());

// For looking at the state of the game from the browser's console.
if (import.meta.env.DEV) Object.assign(window, { app });
