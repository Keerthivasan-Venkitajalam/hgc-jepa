// Measures one-edit repair on thousands of fresh random programs, with the browser port.
//
//   python -m hgcjepa.cli live --no-open --out page.html        (--model runs/…/model.pt for another model)
//   node scripts/repair_many.mjs page.html [programs, default 6000]
//
// evaluate.py measures the same thing on 143 bugs; this is the same model on enough of them to
// tell a small advantage from luck. tests/test_web.py shows that the port computes what PyTorch does.
import { readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { contest, luck } from '../hgcjepa/web/engine.js';

if (isMainThread) {
  const [page, count = '6000'] = process.argv.slice(2);
  const { layout, weights } = JSON.parse(readFileSync(page, 'utf8').match(/id="data">(.*?)<\/script>/s)[1]);
  const total = Number(count);
  const threads = Math.max(1, availableParallelism() - 4);
  const rounds = [];
  await Promise.all(
    Array.from(
      { length: threads },
      (_, i) =>
        new Promise((done, fail) => {
          const job = { weights: new Uint8Array(Buffer.from(weights, 'base64')).buffer, layout, seed: 1000 + i, rounds: Math.floor((total + i) / threads) };
          new Worker(new URL(import.meta.url), { workerData: job }).on('message', (r) => rounds.push(r)).on('error', fail).on('exit', done);
        }),
    ),
  );
  const out = { programs: rounds.length, mean_edits: rounds.reduce((s, r) => s + r.edits, 0) / rounds.length };
  for (const k of [1, 5, 10]) {
    const p = rounds.filter((r) => r.first < k).length / rounds.length;
    out[`repair_at_${k}`] = p;
    out[`margin_95_at_${k}`] = 1.96 * Math.sqrt((p * (1 - p)) / rounds.length);
    out[`random_at_${k}`] = rounds.reduce((s, r) => s + luck(r.edits, r.fixes, k), 0) / rounds.length;
  }
  for (const key in out) if (key !== 'programs') out[key] = Number(out[key].toFixed(4));
  console.log(JSON.stringify(out, null, 2));
} else {
  contest(workerData, (r) => parentPort.postMessage(r));
}
