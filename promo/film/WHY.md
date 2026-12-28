# Why the film is the way it is

Written after the film was finished, from the notes kept while it was made. Where they give no reason, the one here is what can be seen in the result. How to build it again is in [the README](README.md).

## What was asked for

A film in a new format and a new style, with nothing in the same shape or the same way as the two before it. Later: explain JEPA too, what it is and why it works.

The two before it are [Wicketgate's](https://github.com/Keerthivasan-Venkitajalam/Wicketgate/tree/main/promo) (white 3D paper, portrait) and [vaultlint's](https://github.com/Keerthivasan-Venkitajalam/vaultlint/tree/main/promo/film) (a banknote under an ultraviolet lamp, portrait). The project's own page is dark, with orange and green. So all of that was out.

## The idea

The network guesses what a change to a program would do, without running it. A cook does the same: reads a recipe, and knows how the pie will turn out.

The pie wasn't made up. The film needed one real mistake that a stranger can work out in their head, so the network was run over real contest mistakes to look for one ([`research/pick.mjs`](research/pick.mjs)). One of the problems is called Apple Pie: an apple makes three slices, two slices make a pie, how many pies? One wrong answer to it divides by three instead of two. That is a mistake about pies, made by a real person, and everything else on the table follows from it.

| In the film | Why |
|---|---|
| Three apples, five slices, seven pies | The real question. You can check the answer before the film tells you |
| Recipe cards | Lines of a program. You don't need to read code to see that one of them says something wrong |
| **Solid ink was really run, dots were only imagined** | The one rule of the picture. It shows the difference between running and guessing without a word about it |
| A cook who thinks of a pie | What the network does |
| Crumbs, and a line to every one of them | What it would mean to guess everything. "Don't picture every crumb. Picture the pie" is JEPA in seven words |
| A pot that boils a trail down to 64 spots | The network keeps 64 numbers of a run. The spots are the real numbers of this one |
| A fire in the kitchen | Changes that crash. Fifteen of the forty do, and the network had put all fifteen last |
| A looking glass | The old trick, which only looks at which lines fail |

## The style

- **A school science film from the 1970s.** Those films explained hard things to children with paper, a calm voice and a small band. This is a hard thing. It also looks like nothing else in a feed.
- **4:3 and 24 frames a second.** The shape and speed of 16 mm film. The other two films are portrait with 30.
- **Four inks on cheap paper:** mustard, tomato, teal and brown, printed one over the other and slightly out of register. The dots come from the same way of printing, so the rule about solid and dotted ink fits in without being explained.
- **Cut paper that moves on twos.** Every drawing stays for two frames, the way it was done by hand.
- **Caprasimo and Jost.** A fat, friendly face for titles and a geometric one for the rest. Both look like that time, and both may be shared.
- **2:52.** The first version was planned to stay under 90 seconds. Explaining what JEPA is takes about a minute, and it is worth it: before that, the film used the word and never said what it means.

## Scene by scene

| Seconds | What you see | Why it is there |
|---|---|---|
| 0 to 16 | Apples, slices, pies, seven | A question you can answer. After it you are part of it |
| 16 to 30 | A program says four, and one of forty changes would mend it | The problem, and its size |
| 30 to 40 | Bake all forty, or imagine | The two ways to look for it. The second is the film |
| 40 to 60 | The name, what it stands for, and the short version | The long name once, then the simple idea behind it |
| 60 to 69 | A trail of steps boiled down to 64 numbers | What "the gist" is |
| 69 to 85 | Look, guess, check, 24,000 changes, ten times over | How it learned |
| 85 to 100 | Crumbs fall through a sieve, two rows of spots side by side | Why it works: it skips what can't be guessed, and a guess can be compared with a real run |
| 100 to 126 | The forty changes in the network's order, a first guess that is wrong, a second that is right | It does it, on this mistake. The wrong first guess stays in, because it happened |
| 126 to 158 | Luck, the old trick, both together, and what falls apart | The honest results |
| 158 to 172 | A small network that never tasted a pie, and "have a guess yourself" | The size of it, and the page where you can try |

## What each claim rests on

| The film says | Where it comes from |
|---|---|
| The program is a real one | Submission 837814 in Project CodeNet, in [`hgcjepa/bugs/contest.json`](../../hgcjepa/bugs/contest.json). [Try it on the live page](https://keerthivasan-venkitajalam.github.io/hgc-jepa/#837814) |
| Forty changes, only one is right, fifteen crash, found on the second guess | [`changes.mjs`](changes.mjs). `node research/changes.mjs` writes the same file again, to the letter |
| Blind luck needs about twenty tries | 20.5 on average for one right answer among forty |
| 3,000 programs, 24,000 changes, ten times over | The training defaults: 3,000 programs, eight changes each, ten rounds ([`hgcjepa/train.py`](../../hgcjepa/train.py)) |
| 64 numbers | The same file |
| Most of its first guesses are wrong, and the old trick does better on its own | About 5 in 100 first guesses are right. Within ten tries: old trick 43 in 100, network 39 |
| 833 real mistakes, 53 in a hundred together, 43 for the old trick | [`docs/real-bugs.md`](../../docs/real-bugs.md), average of four trained networks |
| More than a quarter come apart on other numbers | The same page: of the 53, about 38 hold on the other inputs too |

**The example is a good day.** It was chosen because the network does well on it. The search compared 19 short mistakes from the same problem. The network needed fewer tries than luck on 14 of them, but it found only three by the second guess, and half of them took nine or more. That is why the film says "It isn't always this good" right after it.

## The voice

George, an older, calm storyteller, because a calm narrator belongs to that kind of film. All four readings are in [`voice/`](voice), and [`voice/scripts.md`](voice/scripts.md) has both texts word for word.

- Of the first script the second reading is used. The other one gets two words wrong.
- Both had said "yeppa" for JEPA. The new part spells it "jep-uh", and the J was measured before it was used: it has the short hiss that a Y doesn't have.
- Pictures and sounds have no times of their own. They hang on the sentences in [`lines.mjs`](lines.mjs), so a new reading moves everything with it.
- The finished mix was transcribed by a speech model, to check that every word comes through over the band.

## The sound

An electric piano, a bass and brushes at 104 beats a minute, like the music that such films took from a library. It is worked out note by note in [`sound.mjs`](sound.mjs), without samples, then put through a tape that doesn't run quite evenly and a projector. The bass was too heavy next to the piano at first. It was measured, turned down, and the piano up.

## What changed on the way

- **JEPA is explained.** The first script didn't.
- **"Three guesses" sat on the corner of a tile.** It was moved, and five seconds were drawn again.
- **The thumbnail became a puzzle.** It shows the question, so that people can solve it before they press play.
- **The post tells what the film leaves out:** the part of the theory that didn't hold up, and that two mistakes at once are too much for the network.

## What is stored, and what isn't

Here: the film with and without voice, captions, the stills, all four readings, both scripts, the post, the research that picked the example, and the code of every scene and sound.

Not here: the single frames, and the full-size copies of the film. Those are 152 MB each and GitHub takes no file above 100 MB. `node make.mjs` puts all of them in `build/film`.
