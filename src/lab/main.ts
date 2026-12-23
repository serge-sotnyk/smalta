import '../ui/fonts.css';
import '../ui/app.css';
import '../ui/skins.css';
import './lab.css';
import { Lab } from './lab.ts';

const lab = new Lab(document.getElementById('lab')!);
const fonts = ['Dela Gothic One', 'Commissioner'].map((f) => document.fonts.load(`20px '${f}'`, 'Аa1'));
void Promise.race([Promise.allSettled(fonts), new Promise((r) => setTimeout(r, 1500))]).then(() => lab.start());

if (import.meta.env.DEV) Object.assign(window, { lab });
