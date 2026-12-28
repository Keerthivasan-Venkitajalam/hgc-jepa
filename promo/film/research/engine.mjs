// The network that is on the live page, for the scripts in this folder. Build the page first, from the top of the repository:
//   hgcjepa live --no-open --out build/film/page.html
import { existsSync, readFileSync } from 'node:fs';

const at = (path) => new URL(`../../../${path}`, import.meta.url);
const page = at('build/film/page.html');
if (!existsSync(page)) throw new Error('No build/film/page.html yet: hgcjepa live --no-open --out build/film/page.html');
export const { rank, arrange, triesNeeded, METHODS } = await import(at('hgcjepa/web/engine.js'));
export const lang = await import(at('hgcjepa/web/lang.js'));
const { Model, unpack } = await import(at('hgcjepa/web/model.js'));
const { layout, weights } = JSON.parse(readFileSync(page, 'utf8').match(/id="data">(.*?)<\/script>/s)[1]);
export const model = new Model(unpack(new Uint8Array(Buffer.from(weights, 'base64')).buffer, layout));
/** The real mistakes from Project CodeNet. */
export const bugs = JSON.parse(readFileSync(at('hgcjepa/bugs/contest.json'), 'utf8')).bugs;
/** A program without its first line, on one line. */
export const flat = (code) => code.replace('def f(x, y):\n    ', '').replace(/\n\s*/g, ' ; ');
