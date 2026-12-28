// The words, where each one is in the recordings, and the silence after it. Every picture and every sound hangs on
// these. `cut` is [recording, from, to] in seconds; without one the length is a guess, and the line is not spoken yet.
export const FPS = 24;
const L = (id, says, cut, gap = 0.6, shows = says) => ({ id, says, cut: Array.isArray(cut) ? cut : null, sec: Array.isArray(cut) ? cut[2] - cut[1] : cut, gap, shows });
export const LINES = [
  L('title', 'A film about guessing.', [2, 0, 1.75], 1.3),
  L('have', 'Three apples. Five slices.', [2, 1.93, 4.45], 0.5),
  L('makes', 'An apple makes three slices.', [2, 4.5, 6.8], 0.3),
  L('pairs', 'Two slices make a pie.', [2, 6.92, 8.62], 0.5),
  L('ask', 'So, how many pies?', [2, 8.76, 10.5], 1.2),
  L('seven', 'Seven.', [2, 10.76, 11.55], 1.2),
  L('wrote', 'Somebody wrote a program to work that out.', [2, 11.6, 14.25], 0.5),
  L('four', 'It says four.', [2, 14.3, 15.7], 1.1),
  L('wrong', 'One small thing in it is wrong.', [2, 15.72, 18.1], 0.3),
  L('forty', 'There are forty small things you could change.', [2, 18.2, 20.74], 0.3),
  L('one', 'Only one of them is right.', [2, 20.74, 22.48], 0.7),
  L('bake', 'You could bake all forty, and see.', [2, 22.5, 24.95], 1.3),
  L('cook', 'Or you could do what a good cook does.', [2, 25.16, 27.35], 0.3),
  L('imagine', 'Read the recipe, and imagine.', [2, 27.4, 29.85], 1.2),
  L('name', 'This is H-GC-JEPA.', [3, 0, 3.1], 0.35),
  L('watched', 'A small network that learned by watching three thousand programs run.', [3, 3.18, 7.5], 0.6),
  L('stands', 'JEPA is short for joint embedding predictive architecture.', [3, 7.65, 11.7], 0.25),
  L('simple', 'A big name for a simple idea.', [3, 11.88, 14.2], 0.6),
  L('crumb', 'Don’t picture every crumb. Picture the pie.', [3, 14.35, 17.55], 1.1),
  L('trail', 'When a program runs, it leaves a long trail of steps.', [3, 17.7, 21.4], 0.25),
  L('gist', 'JEPA boils that trail down to sixty-four numbers. The gist of it.', [3, 21.5, 26.35], 0.7),
  L('practise', 'Then it practises one thing.', [3, 26.45, 28.8], 0.2),
  L('guess', 'Look at the recipe. Look at the change. Guess the gist of what comes out.', [3, 28.9, 33.82], 0.4),
  L('check', 'Check the guess against the real run. Correct itself.', [3, 33.9, 37.45], 0.35),
  L('times', 'Twenty-four thousand changes, ten times over.', [3, 37.5, 41.1], 0.7, '24,000 changes, ten times over.'),
  L('why', 'Why does that work?', [3, 41.22, 42.6], 0.3),
  L('crumbs', 'Because crumbs are hard to guess, and you don’t need them.', [3, 42.65, 46.15], 0.6),
  L('same', 'And because a guess and a real run end up as the same kind of numbers,', [3, 46.25, 50.56], 0.1),
  L('closest', 'you can lay them side by side, and see which guess lands closest.', [3, 50.62, 54.75], 0.9),
  L('show', 'Show it the run you wanted.', [2, 37.3, 39.06], 0.4),
  L('pictures', 'It pictures where each change would lead,', [2, 39.06, 41.28], 0),
  L('lines', 'and lines them up, best guess first.', [2, 41.28, 43.75], 0.5),
  L('nothing', 'Nothing is baked yet.', [2, 43.75, 45.37], 0.7),
  L('burn', 'Fifteen of those changes would burn the kitchen down.', [2, 45.37, 48.4], 0.4),
  L('back', 'It put all fifteen at the back.', [2, 48.52, 50.6], 1),
  L('first', 'First guess. One pie. No.', [2, 50.8, 53.6], 0.6),
  L('second', 'Second guess. Divide by two, not by three.', [2, 53.65, 56.92], 0.4),
  L('pies', 'Seven pies.', [2, 57.05, 58.33], 1.6),
  L('luck', 'Blind luck needs about twenty tries for that.', [2, 58.4, 61.25], 1),
  L('always', 'It isn’t always this good. Most of its first guesses are wrong.', [2, 61.3, 65], 0.6),
  L('trick', 'And an old trick, that only asks which lines fail, does better on its own.', [2, 65, 69.58], 0.6),
  L('both', 'But put the two together.', [2, 69.66, 71.45], 0.5),
  L('real', 'On eight hundred and thirty-three real mistakes, each one change away from right, ten tries fix fifty-three in a hundred.', [2, 71.5, 79.42], 0.3, 'On 833 real mistakes, each one change away from right, ten tries fix 53 in a hundred.'),
  L('alone', 'The old trick alone, forty-three.', [2, 79.6, 81.8], 0.7, 'The old trick alone, 43.'),
  L('apart', 'More than a quarter of those still come apart on other numbers.', [2, 81.95, 85.6], 0.8),
  L('small', 'It’s a small network, for small programs.', [2, 85.72, 88.1], 0.2),
  L('taste', 'And it has never tasted a pie.', [2, 88.1, 90.4], 1.4),
  L('yours', 'Have a guess yourself.', [2, 90.5, 91.9], 0.3),
  L('browser', 'It runs in your browser.', [2, 91.95, 93.23], 4.6),
];
/** When each sentence starts and ends. */
export const T = {};
let t = 0.9;
for (const l of LINES) {
  T[l.id] = { from: t, to: t + l.sec };
  t += l.sec + l.gap;
}
export const END = Math.ceil(t * FPS) / FPS;
