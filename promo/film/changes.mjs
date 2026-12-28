// The forty changes of the pie program, in the order the network put them (hgcjepa/web with weights/main.pt), and what
// each one really gives for three apples and five slices. Submission 837814 of "Apple Pie", from Project CodeNet.
export const CHANGES = [
 { "place": 1, "came": 7, "line": "a = (x - 3 + y) // 3", "gives": 1, "crashes": false, "far": 1.7484, "fixes": false },
 { "place": 2, "came": 31, "line": "a = (x * 3 + y) // 2", "gives": 7, "crashes": false, "far": 1.8021, "fixes": true },
 { "place": 3, "came": 26, "line": "a = x * 3 + y - 3", "gives": 11, "crashes": false, "far": 1.8052, "fixes": false },
 { "place": 4, "came": 20, "line": "a = (x * 3 + x) // 3", "gives": 4, "crashes": false, "far": 1.8256, "fixes": false },
 { "place": 5, "came": 12, "line": "a = (x * 2 + y) // 3", "gives": 3, "crashes": false, "far": 1.8603, "fixes": false },
 { "place": 6, "came": 6, "line": "a = (x + 3 + y) // 3", "gives": 3, "crashes": false, "far": 1.8728, "fixes": false },
 { "place": 7, "came": 28, "line": "a = (x * 3 + y) % 3", "gives": 2, "crashes": false, "far": 1.8893, "fixes": false },
 { "place": 8, "came": 32, "line": "a = (x * 3 + y) // 5", "gives": 2, "crashes": false, "far": 1.9125, "fixes": false },
 { "place": 9, "came": 17, "line": "a = x * 3 * y // 3", "gives": 15, "crashes": false, "far": 1.9143, "fixes": false },
 { "place": 10, "came": 27, "line": "a = (x * 3 + y) * 3", "gives": 42, "crashes": false, "far": 1.9153, "fixes": false },
 { "place": 11, "came": 13, "line": "a = (x * 5 + y) // 3", "gives": 6, "crashes": false, "far": 1.9235, "fixes": false },
 { "place": 12, "came": 33, "line": "a = (x * 3 + y) // 7", "gives": 2, "crashes": false, "far": 1.9462, "fixes": false },
 { "place": 13, "came": 11, "line": "a = (x * 1 + y) // 3", "gives": 2, "crashes": false, "far": 1.981, "fixes": false },
 { "place": 14, "came": 34, "line": "a = (x * 3 + y) // 10", "gives": 1, "crashes": false, "far": 1.9922, "fixes": false },
 { "place": 15, "came": 1, "line": "a = (y * 3 + y) // 3", "gives": 6, "crashes": false, "far": 2.0018, "fixes": false },
 { "place": 16, "came": 35, "line": "return x", "gives": 3, "crashes": false, "far": 2.0106, "fixes": false },
 { "place": 17, "came": 14, "line": "a = (x * 7 + y) // 3", "gives": 8, "crashes": false, "far": 2.0165, "fixes": false },
 { "place": 18, "came": 15, "line": "a = (x * 10 + y) // 3", "gives": 11, "crashes": false, "far": 2.0332, "fixes": false },
 { "place": 19, "came": 30, "line": "a = (x * 3 + y) // 1", "gives": 14, "crashes": false, "far": 2.0552, "fixes": false },
 { "place": 20, "came": 16, "line": "a = (x * 3 - y) // 3", "gives": 1, "crashes": false, "far": 2.0857, "fixes": false },
 { "place": 21, "came": 25, "line": "a = x * 3 + y + 3", "gives": 17, "crashes": false, "far": 2.0931, "fixes": false },
 { "place": 22, "came": 36, "line": "return y", "gives": 5, "crashes": false, "far": 2.1469, "fixes": false },
 { "place": 23, "came": 8, "line": "a = (x // 3 + y) // 3", "gives": 2, "crashes": false, "far": 2.1825, "fixes": false },
 { "place": 24, "came": 10, "line": "a = (x * 0 + y) // 3", "gives": 1, "crashes": false, "far": 2.2089, "fixes": false },
 { "place": 25, "came": 9, "line": "a = (x % 3 + y) // 3", "gives": 1, "crashes": false, "far": 2.2595, "fixes": false },
 { "place": 26, "came": 18, "line": "a = x * 3 // y // 3", "gives": 0, "crashes": true, "far": 3.9114, "fixes": false },
 { "place": 27, "came": 19, "line": "a = x * 3 % y // 3", "gives": 1, "crashes": true, "far": 4.1721, "fixes": false },
 { "place": 28, "came": 39, "line": "return d", "gives": null, "crashes": true, "far": 4.9548, "fixes": false },
 { "place": 29, "came": 24, "line": "a = (x * 3 + d) // 3", "gives": null, "crashes": true, "far": 6.1175, "fixes": false },
 { "place": 30, "came": 5, "line": "a = (d * 3 + y) // 3", "gives": null, "crashes": true, "far": 6.5687, "fixes": false },
 { "place": 31, "came": 0, "line": "", "gives": null, "crashes": true, "far": 8.7998, "fixes": false },
 { "place": 32, "came": 21, "line": "a = (x * 3 + a) // 3", "gives": null, "crashes": true, "far": 9.6823, "fixes": false },
 { "place": 33, "came": 37, "line": "return b", "gives": null, "crashes": true, "far": 10.3552, "fixes": false },
 { "place": 34, "came": 2, "line": "a = (a * 3 + y) // 3", "gives": null, "crashes": true, "far": 10.3887, "fixes": false },
 { "place": 35, "came": 22, "line": "a = (x * 3 + b) // 3", "gives": null, "crashes": true, "far": 11.4109, "fixes": false },
 { "place": 36, "came": 3, "line": "a = (b * 3 + y) // 3", "gives": null, "crashes": true, "far": 12.4491, "fixes": false },
 { "place": 37, "came": 38, "line": "return c", "gives": null, "crashes": true, "far": 13.4117, "fixes": false },
 { "place": 38, "came": 23, "line": "a = (x * 3 + c) // 3", "gives": null, "crashes": true, "far": 13.8123, "fixes": false },
 { "place": 39, "came": 4, "line": "a = (c * 3 + y) // 3", "gives": null, "crashes": true, "far": 14.3553, "fixes": false },
 { "place": 40, "came": 29, "line": "a = (x * 3 + y) // 0", "gives": null, "crashes": true, "far": 22.7516, "fixes": false }
];
/** The run you want, as the sixty-four numbers the network makes of it. */
export const GOAL = [-0.03,0.54,0.25,0.77,0.74,0.32,0.04,0.24,0.15,-0.83,0.69,0.14,0.51,0.16,-0.5,0.23,0.09,0.3,-0.97,-0.74,0.85,0.23,0.31,0.04,0.39,0.69,-0.38,0.65,-0.82,-0.8,0.3,-0.53,-0.55,-0.48,0.51,1.03,-0.32,-0.14,-0.37,-0.17,-0.64,-0.54,-1.42,1,-0.08,-0.51,0.79,0.54,-0.26,0.23,-0.86,1.02,-0.5,-0.25,-0.13,0.42,-0.36,-0.12,1.07,-0.81,0.94,0.47,-0.78,0.51];
/** What it guesses, before running anything, that each of the first five changes would give. */
export const GUESSES = [
  [0.14,0.46,0.46,0.66,0.51,0.03,-0.15,0.1,0.27,-0.73,0.74,0.19,0.56,0.15,-0.47,0.28,0.07,0.29,-0.92,-0.28,0.79,0.3,0.36,0.32,0.36,0.49,-0.32,0.34,-0.6,-0.68,0.48,-0.43,-0.24,-0.4,0.54,0.87,-0.37,-0.33,-0.33,-0.03,-0.61,-0.52,-1.11,0.93,-0.07,-0.37,0.73,0.42,-0.31,0.39,-0.5,0.67,-0.59,-0.24,-0.05,0.39,-0.66,-0.18,1.03,-0.95,0.67,0.35,-0.55,0.58],
  [0.11,0.42,0.44,0.69,0.52,0,-0.1,0.09,0.27,-0.71,0.74,0.21,0.49,0.12,-0.53,0.29,0.05,0.3,-0.93,-0.31,0.76,0.29,0.36,0.31,0.27,0.52,-0.31,0.33,-0.63,-0.64,0.47,-0.45,-0.19,-0.41,0.57,0.86,-0.38,-0.34,-0.32,-0.05,-0.62,-0.5,-1.09,0.91,-0.03,-0.35,0.7,0.46,-0.34,0.42,-0.46,0.68,-0.58,-0.2,-0.01,0.4,-0.62,-0.14,1.01,-0.95,0.64,0.39,-0.56,0.54],
  [0.12,0.49,0.48,0.63,0.49,0.04,-0.15,0.11,0.25,-0.76,0.76,0.17,0.56,0.11,-0.5,0.25,0.06,0.27,-0.93,-0.24,0.85,0.25,0.4,0.34,0.4,0.51,-0.35,0.34,-0.64,-0.71,0.48,-0.44,-0.24,-0.36,0.52,0.86,-0.37,-0.34,-0.34,0.03,-0.57,-0.49,-1.08,0.93,-0.09,-0.37,0.76,0.44,-0.33,0.4,-0.52,0.71,-0.62,-0.23,0,0.37,-0.67,-0.17,1.05,-0.95,0.69,0.36,-0.52,0.58],
  [0.19,0.43,0.44,0.69,0.54,0,-0.06,0.11,0.27,-0.67,0.76,0.2,0.51,0.17,-0.5,0.33,0.07,0.3,-0.95,-0.27,0.75,0.31,0.4,0.34,0.32,0.51,-0.31,0.36,-0.62,-0.65,0.44,-0.43,-0.17,-0.38,0.55,0.87,-0.37,-0.35,-0.29,-0.08,-0.65,-0.56,-1.13,0.93,-0.04,-0.36,0.72,0.46,-0.3,0.42,-0.44,0.69,-0.62,-0.21,-0.03,0.4,-0.6,-0.12,1.03,-0.98,0.66,0.38,-0.57,0.57],
  [0.13,0.45,0.41,0.67,0.48,-0.01,-0.14,0.09,0.27,-0.73,0.71,0.19,0.49,0.11,-0.49,0.26,0.06,0.25,-0.92,-0.29,0.77,0.29,0.36,0.32,0.33,0.48,-0.3,0.36,-0.6,-0.62,0.44,-0.39,-0.2,-0.39,0.55,0.86,-0.35,-0.31,-0.32,-0.05,-0.58,-0.51,-1.08,0.9,-0.02,-0.33,0.71,0.43,-0.31,0.39,-0.47,0.65,-0.55,-0.24,-0.06,0.4,-0.63,-0.19,0.99,-0.93,0.62,0.38,-0.57,0.56],
];
