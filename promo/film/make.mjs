// Makes the film.
//   node make.mjs                        all of it: the frames, the sound, and every cut
//   node make.mjs look <dir> <s> [s …]   single pictures at these seconds, to check
//   node make.mjs frames [from to]       draws the frames, or only these seconds of them
//   node make.mjs stills                 the picture before the film plays, here and on a feed
//   node make.mjs cut                    sound, voice, captions and every version, from the frames that are there
// Needs ffmpeg, Microsoft Edge, and: npm install in this folder.
import { execFileSync, spawnSync } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { END, FPS, LINES, T } from './lines.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const [what = 'all', ...rest] = process.argv.slice(2);
const work = join(here, '../../build/film');
const total = Math.round(END * FPS);
const frame = (f) => join(work, 'frames', `${String(f).padStart(5, '0')}.jpg`);
const ffmpeg = (...args) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args], { stdio: 'inherit' });
mkdirSync(join(work, 'frames'), { recursive: true });

/** Opens Edge with this folder on a local address, and closes both afterwards. */
async function studio(work) {
  const type = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript', '.woff2': 'font/woff2' };
  const server = http
    .createServer((q, r) => {
      const f = join(here, decodeURIComponent(q.url.split('?')[0]));
      if (!f.startsWith(here) || !existsSync(f) || !statSync(f).isFile()) return r.writeHead(404).end();
      r.writeHead(200, { 'content-type': type[extname(f)] ?? 'text/plain' });
      createReadStream(f).pipe(r);
    })
    .listen(0, '127.0.0.1');
  await new Promise((ok) => server.once('listening', ok));
  const browser = await chromium.launch({ channel: 'msedge' });
  try {
    await work(browser, `http://127.0.0.1:${server.address().port}`);
  } finally {
    await browser.close();
    server.close();
  }
}
const draw = (frames, name) =>
  studio(async (browser, at) => {
    const pages = Math.min(3, frames.length);
    await Promise.all(
      Array.from({ length: pages }, async (_, k) => {
        const mine = frames.slice(Math.floor((k * frames.length) / pages), Math.floor(((k + 1) * frames.length) / pages));
        const page = await browser.newPage({ viewport: { width: 1440, height: 1080 } });
        page.on('pageerror', (e) => console.log(String(e)));
        await page.goto(`${at}/film.html`);
        await page.waitForFunction(() => window.ready, undefined, { timeout: 60000 });
        for (const f of mine) {
          await page.evaluate((n) => window.seek(n), f);
          writeFileSync(name(f), await page.screenshot({ type: 'jpeg', quality: 95 }));
        }
      }),
    );
  });

/** Every sentence from the recordings, put where the film wants it. */
function voice(out) {
  const spoken = LINES.filter((l) => l.cut);
  const takes = [...new Set(spoken.map((l) => l.cut[0]))];
  const parts = spoken.map((l, i) => {
    const [take, from, to] = l.cut;
    const ms = Math.round(T[l.id].from * 1000);
    return `[t${takes.indexOf(take)}_${i}]atrim=${from}:${to},asetpts=PTS-STARTPTS,afade=t=in:d=0.012,afade=t=out:st=${to - from - 0.02}:d=0.02,adelay=${ms}|${ms}[p${i}]`;
  });
  const splits = takes.map((take, k) => {
    const mine = spoken.flatMap((l, i) => (l.cut[0] === take ? [`[t${k}_${i}]`] : []));
    return `[${k}:a]aresample=44100,aformat=channel_layouts=stereo,highpass=f=70,loudnorm=I=-17:TP=-2:LRA=9,aresample=44100,asplit=${mine.length}${mine.join('')}`;
  });
  ffmpeg(
    ...takes.flatMap((take) => ['-i', join(here, 'voice', `${take}.mp3`)]),
    '-filter_complex',
    `${[...splits, ...parts].join(';')};${spoken.map((_, i) => `[p${i}]`).join('')}amix=inputs=${spoken.length}:normalize=0,acompressor=threshold=0.12:ratio=2.2:attack=8:release=160:makeup=1.35,apad,atrim=0:${END}[v]`,
    '-map',
    '[v]',
    out,
  );
}
/** Brings a mix to the loudness that players expect, without squeezing it. */
function level(from, to) {
  const heard = spawnSync('ffmpeg', ['-hide_banner', '-i', from, '-af', 'loudnorm=I=-15:TP=-1.5:LRA=11:print_format=json', '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
  const m = JSON.parse(heard.slice(heard.lastIndexOf('{'), heard.lastIndexOf('}') + 1));
  ffmpeg('-i', from, '-af', `loudnorm=I=-15:TP=-1.5:LRA=11:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true,aresample=44100`, to);
}
function captions() {
  const cues = LINES.flatMap((l) => {
    const { from, to } = T[l.id];
    const end = to + Math.min(0.35, l.gap);
    if (l.shows.length < 62) return [[from, end, l.shows]];
    // A long one is shown in two halves, cut at the comma or space nearest to the middle.
    const middle = l.shows.length / 2;
    const cuts = [...l.shows.matchAll(/[,.] | /g)].map((m) => [m.index + m[0].length, Math.abs(m.index - middle) - (m[0].length > 1 ? 14 : 0)]);
    const at = cuts.sort((a, b) => a[1] - b[1])[0][0];
    const turn = from + (to - from) * (at / l.shows.length);
    return [
      [from, turn, l.shows.slice(0, at).trim()],
      [turn, end, l.shows.slice(at)],
    ];
  });
  const clock = (s, dot) => new Date(Math.round(s * 1000)).toISOString().slice(11, 23).replace('.', dot);
  writeFileSync(join(here, 'hgc-jepa.vtt'), `WEBVTT\n\n${cues.map(([a, b, w]) => `${clock(a, '.')} --> ${clock(b, '.')}\n${w}\n`).join('\n')}`);
  writeFileSync(join(here, 'hgc-jepa.srt'), cues.map(([a, b, w], i) => `${i + 1}\n${clock(a, ',')} --> ${clock(b, ',')}\n${w}\n`).join('\n'));
}
function cut() {
  const f = (name) => join(work, name);
  execFileSync('node', [join(here, 'sound.mjs'), f('sound.wav')], { stdio: 'inherit' });
  voice(f('voice.wav'));
  captions();
  ffmpeg('-i', f('sound.wav'), '-i', f('voice.wav'), '-filter_complex', '[1:a]asplit[k][v];[0:a]volume=0.62[s];[s][k]sidechaincompress=threshold=0.02:ratio=3.2:attack=70:release=480[d];[d][v]amix=inputs=2:normalize=0', f('mix.wav'));
  level(f('mix.wav'), f('voiced.wav'));
  level(f('sound.wav'), f('unvoiced.wav'));
  const pictures = ['-framerate', String(FPS), '-i', join(work, 'frames', '%05d.jpg')];
  const film = (out, size, soften, ...rate) => {
    const look = `${soften}scale=${size}:-2:flags=lanczos:in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p`;
    const colour = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-movflags', '+faststart'];
    ffmpeg(...pictures, '-frames:v', String(total), '-vf', look, '-c:v', 'libx264', '-preset', 'medium', ...rate, ...colour, out);
  };
  // Two rounds, to land on a size.
  const sized = (out, size, soften, kbps) => {
    const log = ['-b:v', `${kbps}k`, '-passlogfile', `${out}.log`];
    film(`${out}.first.mp4`, size, soften, ...log, '-pass', '1');
    film(out, size, soften, ...log, '-pass', '2');
    rmSync(`${out}.first.mp4`);
  };
  const join2 = (picture, sound, out, rate) => ffmpeg('-i', picture, '-i', sound, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', rate, '-shortest', '-movflags', '+faststart', out);
  // The best copy stays in build/film, for uploading. The repository and the website get a lighter one, and GitHub's
  // player takes no more than 10 MB. Grain is what costs most, so the small ones have less of it.
  film(f('silent.mp4'), 1440, '', '-crf', '22', '-maxrate', '7000k', '-bufsize', '14000k');
  sized(f('light.mp4'), 1200, 'hqdn3d=2:2:6:6,', 950);
  sized(f('small.mp4'), 960, 'hqdn3d=4:3:9:9,', Math.floor((9.3e6 * 8) / END / 1000 - 72));
  join2(f('silent.mp4'), f('voiced.wav'), f('hgc-jepa.mp4'), '256k');
  join2(f('silent.mp4'), f('unvoiced.wav'), f('hgc-jepa-no-voice.mp4'), '256k');
  join2(f('light.mp4'), f('voiced.wav'), join(here, 'hgc-jepa.mp4'), '160k');
  join2(f('light.mp4'), f('unvoiced.wav'), join(here, 'hgc-jepa-no-voice.mp4'), '160k');
  join2(f('small.mp4'), f('voiced.wav'), f('hgc-jepa-github.mp4'), '64k');
}
const frames = (from = 0, to = END) => {
  const a = Math.max(0, Math.floor(from * FPS));
  const b = Math.min(total, Math.ceil(to * FPS));
  return draw(
    Array.from({ length: b - a }, (_, i) => a + i),
    frame,
  );
};

if (what === 'look') {
  const [dir, ...seconds] = rest;
  mkdirSync(dir, { recursive: true });
  const began = Date.now();
  await draw(
    seconds.map((s) => Math.round(Number(s) * FPS)),
    (f) => join(dir, `${(f / FPS).toFixed(2).padStart(6, '0')}.jpg`),
  );
  console.log(`${seconds.length} pictures, ${((Date.now() - began) / seconds.length).toFixed(0)} ms each, film ${END.toFixed(1)} s`);
}
if (what === 'frames' || what === 'all') await frames(...rest.map(Number));
if (what === 'stills' || what === 'all')
  await studio(async (browser, at) => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1080 } });
    await page.goto(`${at}/film.html?f=78`);
    await page.waitForFunction(() => window.ready, undefined, { timeout: 60000 });
    await page.screenshot({ path: join(here, 'poster.jpg'), type: 'jpeg', quality: 86 });
    await page.evaluate(() => window.thumbnail());
    await page.screenshot({ path: join(here, 'thumbnail.jpg'), type: 'jpeg', quality: 92 });
  });
if (what === 'cut' || what === 'all') cut();
