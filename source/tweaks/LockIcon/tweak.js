// LockIcon - position, size, color and icon of the Face ID lock on the lock screen, or no lock at all.
//
// There are two locks. The lock screen has one in its cover sheet, and a phone with a Dynamic Island has another one in the
// island. There the first one is hidden, but iOS keeps its state up to date all the same. So on such a phone this tweak
// shows the lock of the lock screen and takes the one out of the island, the way iOS does it for StandBy.
//
// Only the look is changed. Nothing here calls or hooks anything that has to do with Face ID, the passcode or the lock's
// state, and there is no hook at all: iOS keeps what is set here, and a slow check repairs the rest.
//
// The way back: for each change SpringBoard gets an undo manager of its own that knows Apple's value. It is used when the
// tweak is switched off, and SpringBoard uses it by itself when jinsb goes away. Afterwards it has nothing left to undo,
// and that is how the check sees that SpringBoard has put Apple's look back.
const APPLE = "Apple's default", LOCK_SCREEN = "Lock screen", HIDDEN = "Hidden";
const CUSTOM = ["Custom", "Own colour"];                 // the second one is what 1.0 called it: it can still be stored
const COLORS = { White: "FFFFFF", Black: "000000", Red: "FF3B30", Orange: "FF9500", Yellow: "FFCC00", Green: "34C759", Blue: "007AFF", Purple: "AF52DE", Pink: "FF2D55" };
const STRETCH = 1.13;                                   // iOS draws the lock this much larger than the size it is given
const FACE = 20 / 17;                                   // the Face ID glyph's size, for a lock of height 1
const GROUND = 8.5;                                     // the figures stand this far below the middle of the lock
const EDGE = 4;                                         // the lock stays this far away from the edges of the screen

const manager = cls("SBLockScreenManager").sharedInstance(), metrics = cls("SBFLockScreenMetrics");
const sheet = manager.coverSheetViewController();
const owner = sheet && sheet.childViewControllers().find(child => String(child.class()) === "CSProudLockViewController");

// ---- the figures ----
// In points, for a lock at 100 percent: x to the right from the middle, y up from the ground. A figure is a table of poses for each of
// its three films (unlock, relock, refuse) and a function that draws a pose. A pose names only what differs from the one before.
const TAU = Math.PI * 2, RAD = Math.PI / 180;
const mix = (a, b, k) => typeof a === "number" ? a + (b - a) * k : a.map((v, i) => mix(v, b[i], k));
const soft = k => k * k * (3 - 2 * k), burst = k => 1 - (1 - k) * (1 - k);
const turned = (p, degrees, c = [0, 0]) => { const s = Math.sin(degrees * RAD), o = Math.cos(degrees * RAD), x = p[0] - c[0], y = p[1] - c[1]; return [c[0] + x * o - y * s, c[1] + x * s + y * o]; };
const moved = (p, degrees, x, y) => { const r = turned(p, degrees); return [r[0] + x, r[1] + y]; };
const oval = (x, y, rx, ry, n) => Array.from({ length: n }, (_, i) => [x + rx * Math.cos(i / n * TAU), y + ry * Math.sin(i / n * TAU)]);
function film(first, rows, more = []) {                 // [time, changes, ease] ... -> the pose at a time
  const poses = [[0, first]];
  for (const [time, changes, ease] of rows) poses.push([time, { ...poses[poses.length - 1][1], ...changes }, ease]);
  const at = t => {
    const i = poses.findIndex(p => t <= p[0] + 1e-6);
    if (i < 1) return i ? poses[poses.length - 1][1] : first;
    const [t0, a] = poses[i - 1], [t1, b, ease] = poses[i], k = (ease || soft)((t - t0) / (t1 - t0)), pose = {};
    for (const key in a) pose[key] = mix(a[key], b[key], k);
    return pose;
  };
  const times = [0], keys = poses.map(p => p[0]);       // every pose, and enough moments between them
  for (let i = 1; i < keys.length; i++) { const n = Math.ceil((keys[i] - keys[i - 1]) / 0.045 - 1e-6); for (let j = 1; j <= n; j++) times.push(keys[i - 1] + (keys[i] - keys[i - 1]) * j / n); }
  for (const time of more) if (!times.some(q => Math.abs(q - time) < 1e-6)) times.push(time);
  times.sort((a, b) => a - b);
  return { at, times, length: keys[keys.length - 1] };
}
// The parts, painted one after the other: a filled shape, a hole through all that lies below it, and a line.
const shape = (pts, more) => ({ pts, ...more }), hole = (pts, more) => ({ pts, cut: true, ...more }), limb = (pts, width, more) => ({ pts, width, open: true, ...more });
function taper(line, widths, n = 6, m = 8) {            // a limb that changes its width along the way; its round ends touch its edges
  const at = i => { const k = Math.max(0, Math.min(line.length - 1, i)); return [...line[k], widths[k] / 2]; }, left = [], right = [], count = (line.length - 1) * n;
  // The direction at a point respects how far away its neighbors are: without that, uneven distances make corners.
  const far = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6, slope = i => { const a = at(i), b = at(i + 1), l = far(a, b); return a.map((v, e) => (b[e] - v) / l); };
  const speeds = line.map((_, i) => {
    if (!i) return slope(0);
    if (i === line.length - 1) return slope(i - 1);
    const h = far(at(i - 1), at(i)), k = far(at(i), at(i + 1)), before = slope(i - 1), after = slope(i);
    return before.map((v, e) => (v * k + after[e] * h) / (h + k));
  });
  const curve = u => { const i = Math.min(line.length - 2, Math.floor(u)), k = u - i, a = at(i), b = at(i + 1), l = far(a, b); return [0, 1, 2].map(e => (1 + 2 * k) * (1 - k) * (1 - k) * a[e] + k * (1 - k) * (1 - k) * l * speeds[i][e] + k * k * (3 - 2 * k) * b[e] - k * k * (1 - k) * l * speeds[i + 1][e]); };
  const ends = [];
  for (let j = 0; j <= count; j++) {
    const u = j / n, p = curve(u), a = curve(Math.max(0, u - 0.02)), b = curve(Math.min(line.length - 1, u + 0.02)), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, x = (b[0] - a[0]) / l, y = (b[1] - a[1]) / l, s = Math.max(-0.7, Math.min(0.7, (b[2] - a[2]) / l)), lean = 90 + Math.asin(s) / RAD, out = degrees => moved([x * p[2], y * p[2]], degrees, p[0], p[1]);
    left.push(out(lean)); right.unshift(out(-lean));
    if (!j || j === count) ends.push(Array.from({ length: m - 1 }, (_, q) => j ? out(lean - (q + 1) * 2 * lean / m) : out(-lean - (q + 1) * (360 - 2 * lean) / m)));
  }
  return shape([...left, ...ends[1], ...right, ...ends[0]], { sharp: true });
}
const spread = (line, n) => {                           // the same line with n points, evenly along its length
  const far = [0]; for (let i = 1; i < line.length; i++) far.push(far[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  return Array.from({ length: n }, (_, j) => { const d = far[far.length - 1] * j / (n - 1), i = Math.min(line.length - 2, Math.max(0, far.findIndex(f => f >= d - 1e-9) - 1)); return mix(line[i], line[i + 1], (d - far[i]) / (far[i + 1] - far[i])); });
};
const smooth = (line, n = 8) => { const at = i => line[Math.max(0, Math.min(line.length - 1, i))], out = []; for (let i = 0; i < line.length - 1; i++) for (let j = 0; j < n; j++) { const k = j / n, [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)]; out.push([0, 1].map(e => 0.5 * (2 * b[e] + (c[e] - a[e]) * k + (2 * a[e] - 5 * b[e] + 4 * c[e] - d[e]) * k * k + (3 * b[e] - a[e] - 3 * c[e] + d[e]) * k * k * k))); } return [...out, line[line.length - 1]]; };
const ARC = [0, 1, 2, 3, 4, 5, 6, 7, 8].map(i => i * 11.25);
function block(w, low, top, rt, rb, bulge) {        // a box with round corners, the upper and the lower ones of their own size
  const corner = (side, y, r, from) => ARC.map(a => [side * (w - r) + r * Math.cos((from + a) * RAD), y + r * Math.sin((from + a) * RAD)]);
  const sides = [1, 2, 3].map(i => mix(low + rb, top - rt, i / 4)), box = [...corner(1, top - rt, rt, 0), ...corner(-1, top - rt, rt, 90), ...sides.map(y => [-w, y]).reverse(), ...corner(-1, low + rb, rb, 180), ...corner(1, low + rb, rb, 270), ...sides.map(y => [w, y])];
  return box.map(([x, y]) => [x * (1 + bulge * Math.sin(Math.PI * (y - low) / (top - low))), y]);
}

// ---- duck ----
const duck = (() => {
  // The head is given facing right, from the middle of the skull; turn goes from -1, facing left, over 0, seen from the front, to 1.
  // The bill: the points of its upper and lower half with their widths; tight is the lower half at small sizes.
  const BILL = [2, 2, 2, 1.95, 1.9, 1.9, 1.9], SEVEN = Array(7).fill(1.9), HALF = [[2, 2.1, 2.2, 2.25, 2.3, 2.15, 2], [2, 2.3, 2.6, 2.7, 2.8, 2.45, 2.1]];
  const SLEEPY = { upper: [[2.59, 0.24], [2.7, -0.22], [2.93, -0.6], [3.29, -0.91], [3.7, -1.08], [4.5, -1.3], [5.25, -1.5]], uw: Array(7).fill(1.8), lower: [[1.8, -1.4], [3.5, -1.43], [4.5, -1.65], [5.55, -2]], tight: [[1.8, -1], [3.5, -1.03], [4.5, -1.24], [5.55, -1.6]], lw: 1.2 };
  const SHUT = { upper: [[2.2, 1.2], [2.51, 0.66], [2.9, 0.2], [3.34, -0.18], [3.9, -0.45], [4.53, -0.63], [5.2, -0.75]], uw: BILL, lower: [[1.8, -1.2], [3.2, -1.31], [4, -1.24], [4.7, -1.1]], tight: [[1.8, -1.2], [3.2, -1.31], [4, -1.24], [4.7, -1.1]], lw: 1.3 };
  const OPEN = { upper: [[2.32, 1.05], [2.59, 0.65], [2.97, 0.34], [3.42, 0.17], [3.88, 0.14], [4.5, 0.19], [5.15, 0.25]], uw: SEVEN, lower: [[1.75, -0.52], [3.05, -1.37], [3.95, -1.95], [4.75, -2.47]], tight: [[1.75, -0.52], [3, -1.48], [3.85, -2.14], [4.65, -2.75]], lw: 1.3 };
  const QUACK = { upper: [[2.23, 1.25], [2.52, 0.87], [2.95, 0.59], [3.45, 0.46], [3.93, 0.49], [4.49, 0.62], [5.05, 0.75]], uw: SEVEN, lower: [[1.75, -0.02], [2.85, -1.12], [3.7, -1.97], [4.45, -2.72]], tight: [[1.75, -0.02], [2.8, -1.22], [3.6, -2.14], [4.35, -3]], lw: 1.3 };
  // The crest: inside the head while asleep, on its way out, and up.
  const CREST = [[1.9, 1.5, 1.1], [1.8, 1.4, 1.1]], tucked = { crest: [[[0.9, 1.2], [0.6, 1.7], [0.2, 2.2]], [[-0.5, 1.4], [-0.9, 1.7], [-1.3, 2]]] };
  const rising = { crest: [[[0.9, 2.3], [0.2, 3.65], [-0.9, 4.75]], [[-0.5, 2.2], [-1.25, 2.9], [-2, 3.45]]] }, raised = { crest: [[[0.06, 2.69], [-0.65, 4.13], [-2.18, 4.98]], [[-1.44, 2.29], [-2.51, 2.94], [-3.65, 3.32]]] };
  const BOW = [[6.4, 3.7], [6.4, 6.4], ...[0, 30, 60, 90, 120, 150, 180].map(a => [2.2 + 4.2 * Math.cos(a * RAD), 9 + 4.2 * Math.sin(a * RAD)])];
  const neck = (line, wide) => ({ neck: spread(smooth(line), 9), nw: typeof wide === "number" ? Array(9).fill(wide) : Array.from({ length: 9 }, (_, i) => { const u = i * 5 / 8, j = Math.min(4, Math.floor(u)); return mix(wide[j], wide[j + 1], u - j); }) });
  const trunk = (line, wide) => ({ trunk: line, tw: typeof wide === "number" ? Array(6).fill(wide) : wide }), nape = (line, wide) => ({ nape: line, sw: wide }), NW = [7.2, 6.9, 5.9, 5.7, 6.7, 7];
  const N = [[2.5, 6.2], [2.68, 7.24], [2.86, 8.28], [3.04, 9.32], [3.22, 10.36]], T = [[2.5, 6.2], [0.2, 5.9], [-2.2, 6], [-4.5, 6.8], [-6.6, 8.1], [-8.4, 9.7]], SW = [7, 6.6, 6, 5.8, 5.8, 4.2], low = (q, k) => [q[0], q[1] > 2.5 ? 2.5 + (q[1] - 2.5) * k : q[1]];
  const stand = (y = 11.4, k = 1) => ({ skull: [3.4, y], ...trunk(T.map(q => low(q, k)), [7.2, 6.9, 6.2, 4.6, 2.9, 1.4]), ...neck([...N.map(q => low(q, k)), [3.4, y]], NW), ...nape([[3.4, y], ...[[3.3, 10.6], [2.2, 8], [0.4, 6.6], [-1.9, 6.2], [-4.5, 6.8]].map(q => low(q, k))], SW) });
  const S21 = nape([[2.4, 12.1], [3.4, 9.9], [3.3, 7.6], [1.6, 5.9], [-1.3, 5.1], [-3.6, 5.7]], [5.4, 4.6, 4.6, 5.2, 5.5, 5]);
  const locked = { x: 0, lean: 0, lift: 0, roll: 0, flick: 0, turn: -1, rest: 1, skull: [-3, 10.2], ...SLEEPY, ...tucked, eye: 0, ...trunk([[4.1, 3.7], [2.1, 3.7], [0.1, 3.7], [-1.9, 3.7], [-3.9, 3.7], [-5.9, 3.7]], 7.4), neck: BOW, nw: Array(9).fill(2.8), ...S21, joined: 0, wing: 0, feet: 0, near: [2.3, 0], far: [-2.3, 0], toes: [0, 0] };
  const stood = { ...locked, x: 4, turn: 1, rest: 0, ...OPEN, ...raised, ...stand(), eye: 1, joined: 1, wing: 1, feet: 1, near: [6.3, 0], far: [1.7, 0] };
  const p08 = { skull: [-3, 9.8], eye: 1, ...trunk([4.3, 2.2, 0, -2.1, -4.2, -6.3].map(x => [x, 3.5]), 7), neck: BOW.map(q => [q[0], q[1] - 0.4]) };
  const p14 = { skull: [-1.6, 11.9], turn: -1, rest: 0, ...SHUT, ...rising, ...trunk([[4.1, 3.7], [2.1, 3.7], [0.1, 3.7], [-2.1, 3.8], [-4.4, 4.3], [-6.7, 5.2]], [7.4, 7.4, 7.4, 7.2, 6.2, 4.8]), ...neck([[6.3, 3.7], [6.3, 8.4], [5.3, 11], [3.2, 12.3], [0.8, 12.3], [-1.6, 11.9]], 3), feet: 1, near: [1.8, 0], far: [-1, 0] };
  const p18 = { skull: [1, 12.3], turn: -0.8, uw: HALF[0], ...raised, ...trunk([[3.9, 4.3], [1.7, 4.3], [-0.4, 4.3], [-2.7, 4.7], [-5.1, 5.7], [-7.4, 7.1]], [7.4, 7.4, 7.3, 6.6, 5, 3.4]), ...neck([[5.8, 4.3], [5.95, 7.4], [5.4, 9.6], [4.3, 11], [2.8, 11.9], [1, 12.3]], 3.6), ...S21, joined: 0, near: [2.3, 0], far: [-2.3, 0] };
  const p21 = { skull: [2.4, 12.1], turn: -0.6, uw: HALF[1], ...raised, ...trunk([[3.1, 5.2], [1, 5], [-1.3, 5.1], [-3.6, 5.7], [-5.9, 6.9], [-8, 8.4]], [7.3, 7.1, 6.7, 5.5, 3.9, 2.3]), ...neck([[3.9, 5.2], [4.1, 6.7], [4, 8.1], [3.7, 9.5], [3.1, 10.8], [2.4, 12.1]], [5.6, 5.3, 5, 4.9, 5, 5.4]), ...S21, joined: 1 };
  const p24 = { skull: [3.5, 11.6], turn: 0.8, uw: HALF[0], ...raised, ...trunk([[2.7, 5.85], [0.4, 5.6], [-2, 5.7], [-4.3, 6.5], [-6.5, 7.8], [-8.3, 9.4]], [7.2, 6.9, 6.3, 4.7, 3, 1.5]), ...neck([[2.7, 5.9], [2.9, 7], [3.05, 8.2], [3.2, 9.3], [3.35, 10.5], [3.5, 11.6]], NW), ...nape([[3.5, 11.6], [3.5, 10.5], [2.7, 7.9], [0.9, 6.3], [-1.6, 5.8], [-4.3, 6.5]], [7, 6.2, 5.4, 5.6, 5.8, 4.3]), joined: 1 };
  const even = k => k, at = (x, pose) => ({ ...pose, x, near: [2.3 + x, 0], far: [-2.3 + x, 0] });
  const films = [
    film(locked, [
      [0.08, p08], [0.14, p14, burst], [0.18, p18], [0.21, p21, even], [0.2101, { turn: 0.6 }], [0.24, p24, even], [0.28, { ...stand(), uw: BILL, turn: 1, wing: 0.7 }], [0.33, { ...stand(11, 0.94), ...QUACK, flick: 1, wing: 1 }, burst], [0.4, { ...stand(), ...SHUT, flick: 0 }],
      [0.5, { x: 1.2, near: [4.3, 1], toes: [-15, 0], roll: 6, flick: 1.2 }], [0.58, { x: 2, near: [6.3, 0], toes: [0, 0], roll: 0, flick: 0 }], [0.68, { x: 3, far: [-0.3, 1], toes: [0, -15], roll: -6, flick: -1.2 }], [0.76, { x: 4, far: [1.7, 0], toes: [0, 0], roll: 0, flick: 0 }], [0.78, {}], [0.86, QUACK, burst], [0.94, stood], [1, {}]]),
    film(stood, [
      [0.06, at(2.6, { ...stand(11), ...SHUT })], [0.085, at(1.9, { ...p24, wing: 0 })], [0.11, at(1.2, { ...p21, turn: 0.6 }), even], [0.1101, { turn: -0.6 }], [0.16, at(0.3, p18), even], [0.22, { ...p14, x: 0 }], [0.28, { ...locked, ...p08 }], [0.33, { ...locked, eye: 1 }], [0.35, locked]]),
    film(locked, [
      [0.06, p08], [0.14, { x: -3, lean: 9, lift: 1 }], [0.24, { x: 3, lean: -9, lift: 0.7 }], [0.34, { x: -2, lean: 6, lift: 0.65 }], [0.42, { x: 0.8, lean: -2, lift: 0.15, eye: 0 }], [0.5, locked]])];
  function draw(p, small) {                             // small: fewer and thicker details
    const put = q => moved(q, p.lean, p.x, p.lift), set = part => ({ ...part, pts: part.pts.map(put) }), roll = q => turned(q, p.roll, [0, 6.1]), clean = { sharp: true };
    const skull = roll(p.skull), at = q => [skull[0] + p.turn * q[0], skull[1] + q[1]], up = small ? 0.33 * p.rest : 0, hidden = Math.max(0.05, p.eye), grow = Math.max(0.05, p.wing), bend = (wide, deep) => [-4, -3, -2, -1, 0, 1, 2, 3, 4].map(i => i / 4).map(u => [u * wide / 2, -deep * (1 - u * u)]);
    const leg = (f, toes, x) => { const foot = [f[0] - p.x, f[1]], on = q => turned([foot[0] + q[0], foot[1] + q[1]], toes, [foot[0], foot[1] + 0.8]), hip = roll([x + 0.3 * (foot[0] - x), 5]), show = { alpha: p.feet >= 0.999 ? 1 : 0 }; return [limb([hip, mix(hip, on([0, 0.8]), 0.5), on([0, 0.8])], 1.6, show), shape([[-0.45, 0.35], [-0.3, 1.2], [2.25, 0.35]].map(on), { ...clean, width: 0.7, ...show })]; };
    return [...leg(p.far, p.toes[1], -2.3), ...leg(p.near, p.toes[0], 2.3), taper(p.trunk.map((q, i) => roll([q[0], q[1] + p.flick * [0, 0, 0, 0, 0.5, 1][i]])), p.tw, 4, 16), taper(p.neck.map(roll), p.nw, 4, 12), { ...taper(p.nape.map(roll), p.sw, 4), alpha: p.joined >= 0.999 ? 1 : 0 },
      ...p.crest.map((c, j) => taper(c.map(at), CREST[j].map(w => w - (small ? 0.3 : 0)), 5)), shape(oval(...skull, 3.5, 3.5, 20)),
      taper((small ? p.tight : p.lower).map(at), Array(4).fill(p.lw), 5), taper(p.upper.map(q => at([q[0], q[1] + up])), p.uw.map(w => w - (small ? 0.1 * p.rest : 0)), 5), { ...limb(bend(3.4 * grow, 0.9 * grow).map(q => roll(turned([q[0] - 1.2, q[1] + 6.75], 6, [0, 6.1]))), 0.8), cut: true, alpha: small || p.wing < 0.15 ? 0 : 1 },
      hole(oval(...at([1, 0.9]), 0.8 * hidden, 0.8 * hidden, 12), { alpha: p.eye > 0.3 ? 1 : 0 }), { ...limb(bend(1.7, 0.6).map(q => at([1.1 + q[0], 0.7 + q[1]])), small ? 1.2 : 0.8), cut: true, alpha: p.eye > 0.3 ? 0 : 1 }].map(set);
  }
  return { films, draw, simpler: 70 };                  // percent: below that size
})();

// ---- octopus ----
const octopus = (() => {
  const OUTER = [[[3.6, 3], [5.45, 1.58], [6.45, 1.2], [7.47, 1.33], [8.19, 1.87], [8.54, 2.57]], [[3.6, 2.8], [6, 1.3], [7.14, 1.03], [8.2, 1], [9.15, 1.15], [10, 1.5]]], INNER = [[1.8, 3.2], [2, 2.2], [2.2, 1.1]], WIDE = [3, 2.9, 2.8, 2.6, 2.3, 2.15, 2, 1.85, 1.7, 1.55, 1.4], finer = line => smooth(line, 2).filter((_, i) => i > 7 || i % 2 === 0), HALF = [...ARC, ...ARC.map(a => a + 90)];
  const crossed = finer([[4, 3.8], [5.4, 6.2], [5.2, 8.6], [4.4, 10.9], [2.9, 12.8], [0.8, 14], [-1.4, 14.8], [-3.5, 16]]), wideOpen = [[4.2, 5.4], [7.3, 5.3], [9.9, 6.9], [11.6, 9.6], [12.67, 12.87], [12.54, 14.19], [11.7, 15.17], [10.5, 15.48], [9.38, 15.05], [8.74, 14.09], [8.76, 12.98]];
  // head: middle, width, height. lids: the flat eyes (x, the flat edge, width, height). eyes: the round ones (x, y, size, pupil).
  const LOW = [5.6, 9.8, 7.4], HIGH = [7.7, 12, 11.6], open = k => ({ head: mix(LOW, HIGH, k), legs: k });
  const locked = { x: 0, tilt: 0, trail: 0, arm: crossed, head: LOW, legs: 0, lid: 1, lids: [2.3, 5.7, 3, 1.6], eyes: [2.2, 5.4, 3.2, 1.4], mouth: [0, 0.3, 3.2] }, freed = { ...locked, arm: wideOpen, ...open(1), lid: 0, eyes: [2.6, 8.6, 3.8, 1.9], mouth: [3, 1.9, 4.7] };
  const squat = { arm: crossed.map(q => [q[0] * 1.04, q[1] > 4 ? 4 + (q[1] - 4) * 0.88 : q[1]]), head: [5.2, 10.8, 6.6], lids: [2.3, 5.05, 3, 0.9] };
  const stretch = { arm: finer([[3.9, 3.8], [5, 6.6], [4.7, 9.4], [3.9, 12], [2.6, 14.2], [0.9, 15.7], [-0.4, 16.4], [-1.7, 17.2]]), head: [6, 9.4, 8.2], lids: [2.3, 6.1, 3, 1.6] }, tips = { arm: finer([[3.9, 3.8], [5, 6.6], [4.8, 9.4], [4.3, 12.1], [3.5, 14.5], [2.3, 16.2], [1.2, 16.9], [0.5, 16.7]]) };
  const parted = { arm: [[3.9, 3.8], [5.1, 6.6], [5.5, 9.2], [5.55, 11.6], [5.45, 13.9], [5.08, 14.99], [4.25, 15.72], [3.2, 15.93], [2.23, 15.59], [1.58, 14.84], [1.4, 13.9]], ...open(0.05), lid: 0, eyes: [2.2, 5.4, 3.2, 1.4] }, curls = { arm: [[4, 4], [5.8, 6.2], [7, 8.4], [7.7, 10.8], [8.32, 13.22], [8.19, 14.54], [7.36, 15.52], [6.15, 15.83], [5.03, 15.4], [4.39, 14.44], [4.41, 13.33]], ...open(0.25), eyes: [2.3, 6.2, 3.6, 1.6], mouth: [1.3, 1.3, 3.6] };
  const films = [
    film(locked, [[0.1, squat], [0.2, stretch, burst], [0.26, tips], [0.3, parted, burst], [0.36, curls], [0.46, { arm: [[4, 5], [7.4, 4.9], [10.6, 6.1], [13, 8.5], [14.55, 11.38], [14.77, 12.69], [14.21, 13.85], [13.12, 14.46], [11.93, 14.33], [11.06, 13.58], [10.8, 12.5]], ...open(0.6), eyes: [2.5, 7.4, 3.8, 1.7], mouth: [3, 1.9, 4.2] }, burst],
      [0.62, { arm: [[4.2, 5.4], [7, 5.7], [9.2, 7.5], [10.6, 10.3], [11.47, 13.37], [11.34, 14.69], [10.51, 15.67], [9.3, 15.98], [8.18, 15.55], [7.54, 14.59], [7.56, 13.48]], ...open(1.08), eyes: [2.6, 8.8, 3.8, 1.9], mouth: [3, 1.9, 4.9] }], [0.8, freed], [1, {}]], [0.28]),
    film(freed, [[0.08, { ...curls, mouth: [0, 0.3, 3.4] }], [0.15, parted], [0.21, { arm: tips.arm.map(q => [q[0], 3.8 + Math.max(0, q[1] - 3.8) * 0.93]), ...open(0) }], [0.27, { ...squat, eyes: [2.3, 5, 3, 1.4] }], [0.2701, { lid: 1 }], [0.35, locked]]),
    film(locked, [[0.06, squat], [0.14, { x: -3, tilt: 6, trail: 0.8 }], [0.24, { x: 3, tilt: -6, trail: -0.8 }], [0.34, { x: -2, tilt: 4, trail: 0.5 }], [0.42, { arm: mix(squat.arm, crossed, 0.5), head: mix(squat.head, LOW, 0.5), lids: mix(squat.lids, locked.lids, 0.5), x: 0.8, tilt: 0, trail: 0 }], [0.5, locked]])];
  function draw(p) {
    const put = q => moved(q, p.tilt, p.x, 0), set = part => ({ ...part, pts: part.pts.map(put) }), side = (s, line) => line.map(q => [s * q[0], q[1]]), lag = q => [q[0] + p.trail * Math.max(0, Math.min(1, (q[1] - 10) / 4)), q[1]], leg = mix(OUTER[0], OUTER[1], p.legs), clean = { sharp: true }, both = make => [-1, 1].flatMap(make);
    const [lx, ly, lw, lh] = p.lids, [ex, ey, size, pupil] = p.eyes, flat = { alpha: p.lid > 0.5 + 1e-6 ? 1 : 0 }, round = { alpha: 1 - flat.alpha }, [mw, mh, my] = p.mouth, grin = Math.max(0.45, mw), mouth = [[-0.5, 0.5], [0.5, 0.5], ...HALF.map(a => [Math.cos(a * RAD) * 0.5, 0.35 - Math.sin(a * RAD) * 0.85])].map(q => [q[0] * (grin - 0.4), my + q[1] * (Math.max(0.45, mh) - 0.4)]);
    return [...both(s => [taper(side(s, p.arm).map(lag), WIDE, 6), taper(side(s, leg), [2.8, 2.5, 2.3, 2.1, 1.85, 1.6], 5), limb(side(s, INNER), 2.2)]), shape(oval(0, p.head[0], p.head[1] / 2, p.head[2] / 2, 24)),
      ...both(s => [hole(HALF.map(a => [s * lx + Math.cos(a * RAD) * (lw / 2 - 0.15), ly - 0.15 - Math.sin(a * RAD) * (lh - 0.3)]), { ...clean, width: 0.3, ...flat }), hole(oval(s * ex, ey, size / 2, size / 2, 16), round), shape(oval(s * ex, ey, pupil / 2, pupil / 2, 12), round)]), hole(mouth, { ...clean, width: 0.4, alpha: mw > 0.3 ? 1 : 0 })].map(set);
  }
  return { films, draw };
})();

// ---- golden padlock ----
const padlock = (() => {
  const locked = { x: 0, lean: 0, top: 16.2, d: 7.8, end: 7.5, wide: 7, high: 9.4, key: 0, stars: 0, fly: 0 }, freed = { ...locked, x: 2.5, lean: -4, top: 16.1, d: -7.8, end: 8.4, key: -90, fly: 1 };
  const films = [
    film(locked, [
      [0.08, { top: 15.7, wide: 7.4, high: 9, key: -50 }], [0.13, { top: 15.2, wide: 7.7, high: 8.7, key: -90 }], [0.17, { top: 17.6, end: 11.4, wide: 6.7, high: 9.8 }, burst], [0.2, { top: 18.2, d: 6.4, end: 13, wide: 7, high: 9.4 }], [0.22, { top: 18.1, d: 4.2, end: 14.6, stars: 0.45, fly: 0.5, x: 0.3 }], [0.24, { top: 17.8, d: 0, end: 14.3, x: 0.6, stars: 0.6, fly: 0.6 }], [0.26, { top: 17.4, d: -4.2, end: 13.9, x: 1.1, lean: -1, stars: 0.72, fly: 0.68 }], [0.28, { top: 16.9, d: -6.4, end: 11.4, x: 1.6, lean: -2, stars: 0.85, fly: 0.77 }],
      [0.32, { top: 16.2, d: -8, end: 9, x: 2.4, lean: -5, stars: 1.1, fly: 0.9 }], [0.35, { top: 15.7, d: -8.8, end: 8, x: 3, lean: -7 }], [0.44, { stars: 1, fly: 1, top: 16.1, d: -7.7, end: 8.5, x: 2.5, lean: -3.5 }], [0.48, { top: 16.2, d: -7.3, end: 8.7, x: 2.3, lean: -2.5 }], [0.58, { stars: 0.35, d: -7.9, lean: -4.2 }], [0.5801, { stars: 0 }], [0.62, { top: 16, d: -8, end: 8.3, x: 2.6, lean: -4.6 }], [0.78, { ...freed }], [1, {}]]),
    film(freed, [[0.06, { x: 1.8, top: 16.8, d: -6.4, end: 10, lean: -2 }], [0.1, { x: 1.1, top: 17.2, d: -4.2, end: 13.7, lean: -0.7 }], [0.12, { x: 0.8, top: 17.4, d: 0, end: 13.9, lean: 0 }], [0.14, { x: 0.5, d: 4.2 }], [0.18, { x: 0, d: 7.8, end: 11.4 }], [0.24, { top: 15.4, end: 7.5, wide: 7.45, high: 8.9 }], [0.3, { top: 16.4, wide: 6.95, high: 9.5, key: 0 }], [0.35, { ...locked }]]),
    film(locked, [[0.07, { key: -25 }], [0.14, { x: -3, lean: -5, key: 0, top: 16.8 }], [0.24, { x: 3, lean: 5, key: -15 }], [0.34, { x: -2, lean: -3, key: 0, top: 16.5 }], [0.42, { x: 0.8, lean: 1, top: 16.2 }], [0.5, { ...locked }]])];
  function draw(p) {
    const put = q => moved(q, p.lean, p.x, 0.05 * Math.abs(p.lean)), all = pts => pts.map(put), left = -3.9, right = left + p.d, top = p.top - 1.3, base = top - 3.9, middle = left + p.d / 2;
    const end = p.d > 0 && p.end < 8 ? 6 : p.end + 1.3, stop = end > base ? 90 - Math.asin(Math.min(1, (end - base) / 3.9)) / RAD : 90, bow = [[left, 5], ...ARC.concat(ARC.slice(1).map(a => 90 + a * stop / 90)).map(a => [middle - p.d / 2 * Math.cos(a * RAD), base + 3.9 * Math.sin(a * RAD)])];
    bow.push([bow[bow.length - 1][0], Math.min(end, base)].map((v, i) => i && end > base ? end : v));
    const big = 1 + 0.12 * Math.min(1, p.fly), about = q => { const s = turned([q[0] * big, 4.7 + (q[1] - 4.7) * big], p.key, [0, 4.7]); return [s[0], s[1] * p.high / 9.4]; }, key = oval(0, 5.6, 1.5, 1.5, 12).map(about), slot = limb(all([[0, 5.6], [0, 4.4], [0, 3.15]].map(about)), 1.5, { cut: true });
    const stars = [[4.4, 11, 13.2, 20], [3.4, 15.6, 9, -25], [2.6, 6.4, 14.8, -15]].map(([size, x, y, turn]) => { const s = Math.max(0.02, p.stars), c = [mix(5, x, p.fly), mix(11, y, p.fly)]; return shape(Array.from({ length: 8 }, (_, i) => { const l = size / 2 * (i % 2 ? 0.36 : 0.94) * s, a = (90 + i * 45 + turn * p.fly) * RAD; return [c[0] + l * Math.cos(a), c[1] + l * Math.sin(a)]; }), { sharp: true, alpha: p.stars > 0.3 ? 1 : 0, width: 0.3 }); });
    return [...stars, limb(all(bow), 2.6, { sharp: true }), shape(all(block(p.wide * 0.95, 0, p.high, 2.6, 4.2, 0.055)), { sharp: true }), hole(all(key)), slot];
  }
  return { films, draw, light: "FFD98A", dark: "A67100" };
})();

// ---- an icon of our own ----
// It hangs in Apple's drawing, and Apple's state controller moves it: nothing here has to watch the lock. Each pose of a figure is
// worked out here, and iOS blends from one to the next. It is drawn in white: the filter of tint() gives it its color.
const UNITS = 20;                                       // whole numbers in the paths: this many for a point
const PIECE = 170000;                                   // what goes to SpringBoard at once: base64 adds a third, and jinsb's buffer is not much larger than 256 KB
function pathOf({ pts, open, sharp }) {
  const n = pts.length, at = i => open ? pts[Math.max(0, Math.min(n - 1, i))] : pts[(i + n) % n], put = (x, y) => Math.round(x * UNITS) + " " + Math.round(-y * UNITS);
  let path = put(...pts[0]) + " m";
  for (let i = 0; i < (open ? n - 1 : n); i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    path += sharp ? ` ${put(...c)} l` : ` ${put(b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6)} ${put(c[0] - (d[0] - b[0]) / 6, c[1] - (d[1] - b[1]) / 6)} ${put(...c)} c`;
  }
  return open ? path : path + " h";
}
function drawings(figure, small) {
  const films = {};
  [["Unlocked", "Locked"], ["Locked", "Unlocked"], ["Error", "*"]].forEach(([to, from], i) => { const { at, times, length } = figure.films[i]; films[to] = { from, times: times.map(t => t / length), length, poses: times.map(t => figure.draw(at(t), small)) }; });
  const looks = [["path", "CGPath", pathOf], ["lineWidth", "real", p => ((p.width || 0) * UNITS).toFixed(1)], ["opacity", "real", p => String(p.alpha === undefined ? 1 : p.alpha), true]];
  const pieces = [];
  let layers = "", states = {}, moves = {}, size = 0;
  const flush = () => {
    if (!layers) return;
    const first = !pieces.length, move = (from, to, elements) => `<LKStateTransition fromState="${from}" toState="${to}"><elements>${elements || ""}</elements></LKStateTransition>`;
    const fade = (from, to) => move(from, to, first && '<LKStateTransitionElement key="opacity" targetId="#all"><animation type="CABasicAnimation" keyPath="opacity" duration="0.25" fillMode="backwards"/></LKStateTransitionElement>');
    const state = (name, elements) => `<LKState name="${name}"><elements>${elements || ""}</elements></LKState>`;
    pieces.push('<?xml version="1.0" encoding="UTF-8"?><caml xmlns="http://www.apple.com/CoreAnimation/1.0"><CALayer id="#all" name="LockIcon" allowsGroupOpacity="1">' +
      `<sublayers>${layers}</sublayers><states>${state("Sleep", first && '<LKStateSetValue targetId="#all" keyPath="opacity"><value type="real" value="0"/></LKStateSetValue>')}${state("Locked")}${state("Unlocked", states.Unlocked)}${state("Error")}</states>` +
      `<stateTransitions>${Object.keys(films).map(to => move(films[to].from, to, moves[to])).join("")}${fade("*", "Sleep")}${fade("Sleep", "*")}</stateTransitions></CALayer></caml>`);
    layers = ""; states = {}; moves = {}; size = 0;
  };
  films.Unlocked.poses[0].forEach((part, index) => {
    const id = "#p" + index, now = looks.map(([, , look]) => look(part)), own = { moves: {}, state: "" };
    const layer = `<CAShapeLayer id="${id}" path="${now[0]}" fillColor="${part.open ? "0 0 0 0" : "1 1 1"}"${part.width ? ' strokeColor="1 1 1" lineJoin="round" lineCap="round"' : ""} lineWidth="${now[1]}" opacity="${now[2]}">${part.cut ? '<compositingFilter type="string" value="destOut"/>' : ""}</CAShapeLayer>`;
    for (const to in films) own.moves[to] = looks.map(([key, type, look, jumps], k) => {
      const values = films[to].poses.map(parts => look(parts[index])), last = values[values.length - 1];
      if (values.every(value => value === now[k])) return "";
      if (to === "Unlocked" && last !== now[k]) own.state += `<LKStateSetValue targetId="${id}" keyPath="${key}"><value type="${type}" value="${last}"/></LKStateSetValue>`;
      const times = jumps ? [...films[to].times, 1] : films[to].times;       // a value that jumps holds until the next time
      return `<LKStateTransitionElement key="${key}" targetId="${id}"><animation type="CAKeyframeAnimation" keyPath="${key}" duration="${films[to].length}" fillMode="backwards"${jumps ? ' calculationMode="discrete"' : ""}><keyTimes>${times.map(time => `<real value="${time.toFixed(4)}"/>`).join("")}</keyTimes><values>${values.map(value => `<${type} value="${value}"/>`).join("")}</values></animation></LKStateTransitionElement>`;
    }).join("");
    const length = [layer, own.state, ...Object.values(own.moves)].join("").length;
    if (size + length > PIECE) flush();
    layers += layer; size += length;
    states.Unlocked = (states.Unlocked || "") + own.state;
    for (const to in films) moves[to] = (moves[to] || "") + own.moves[to];
  });
  flush();
  return pieces;
}
function base64(text) {                                 // plain ASCII only
  const set = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/", out = [];
  for (let i = 0; i < text.length; i += 3) {
    const n = text.charCodeAt(i) << 16 | (text.charCodeAt(i + 1) || 0) << 8 | (text.charCodeAt(i + 2) || 0);
    out.push(set[n >> 18] + set[n >> 12 & 63] + (i + 1 < text.length ? set[n >> 6 & 63] : "=") + (i + 2 < text.length ? set[n & 63] : "="));
  }
  return out.join("");
}

const FIGURES = { "Duck": duck, "Octopus": octopus, "Golden padlock": padlock };
const APPLE_WIDTH = 14;                                 // the figures are drawn for a lock this wide

function makeTweak() {
  const box = owner.view();                             // the lock with Face ID's hints; hidden on a phone with an island
  const lock = owner.proudLockContainerViewController().view(), drawing = lock.call("_lockView"), canvas = drawing.layer();
  const hasIsland = box.isHidden();
  const [stockWidth, stockHeight] = metrics.proudLockAssetSize();
  const middle = metrics.proudLockCenterFromTopOfScreen();

  // SpringBoard sends these in this order when jinsb is gone: the island's lock is back before the other one is hidden.
  const undoManager = () => {
    const undo = cls("NSUndoManager").call("new");
    undo.setLevelsOfUndo_(1);                           // a newer value takes the place of the older one
    whenGone(undo, "undo", 0);
    return undo;
  };
  const islandUndo = undoManager(), boxUndo = undoManager(), drawingUndo = undoManager(), tintUndo = undoManager(), iconUndo = undoManager(), lookUndo = undoManager();
  whenGone(lock, "setNeedsLayout", 0);

  // One message for each undo manager, so that it is complete at any moment.
  const remember = (undo, target, values) => undo.registerUndoWithTarget_selector_object_(target, "setValuesForKeysWithDictionary:", values);
  const takeBack = undo => {
    if (!undo.canUndo()) return false;
    undo.undo();
    return true;
  };

  // Takes the lock out of the island and shows the one of the lock screen. The order matters: wherever jinsb ends or pauses
  // in here, at least one of the two can still be seen.
  let suppression = null;                               // kept: iOS brings the island's lock back when nobody holds this
  function swapLocks() {
    if (box.isHidden()) box.setHidden_(false);
    if (!islandUndo.canUndo()) {
      suppression = manager.acquireSystemApertureLockElementSuppressionAssertionWithReason_("LockIcon");
      if (suppression) islandUndo.registerUndoWithTarget_selector_object_(suppression, "invalidate", suppression);
    }
    if (!boxUndo.canUndo()) {
      remember(boxUndo, box, { hidden: true });
      sheet.coverSheetView().setNeedsLayout();          // it gives the lock its place only when it is not hidden
    }
    if (box.isHidden()) takeBack(islandUndo);
  }

  const made = {};                                      // the colors made so far
  function wantedHex() {
    const name = pref("color"), text = CUSTOM.includes(name) ? String(pref("hex")).trim().replace(/^#/, "") : COLORS[name];
    if (!text || !/^([0-9a-f]{3}|[0-9a-f]{6})$/i.test(text)) return null;
    return (text.length === 3 ? text.replace(/./g, "$&$&") : text).toUpperCase();
  }
  function wantedColor(hex) {
    if (!hex) return null;
    if (!(hex in made)) made[hex] = makeColor(...[0, 2, 4].map(at => parseInt(hex.substr(at, 2), 16) / 255));
    return made[hex];                                   // null too: what this iOS lacks is not asked for again
  }

  let stock = {};
  function stockHex(figure) {                           // an icon has the color iOS gives the lock, or a shade of its own that suits it
    if (stock.color !== stockColor || stock.figure !== figure) {
      const color = cls("CIColor").alloc().initWithColor_(stockColor), parts = [color.red(), color.green(), color.blue()].map(part => Math.min(1, Math.max(0, part)));
      const shade = parts[0] * 0.21 + parts[1] * 0.72 + parts[2] * 0.07 > 0.5 ? figure.light : figure.dark;
      stock = { color: stockColor, figure, hex: shade || parts.map(part => Math.round(part * 255).toString(16).padStart(2, "0")).join("").toUpperCase() };
    }
    return stock.hex;
  }

  // Apple's method for the color reaches only some parts of the drawing: on an iPhone 16 the body stayed white. So a filter
  // over the whole drawing gives everything in it the color, and keeps only how opaque it is.
  function makeColor(red, green, blue) {
    const filter = canTint() && cls("CAFilter").filterWithType_("colorMatrix");
    if (!filter) return null;                           // Apple's color is better than half a lock in another one
    const matrix = [0, 0, 0, 0, red, 0, 0, 0, 0, green, 0, 0, 0, 0, blue, 0, 0, 0, 1, 0];
    filter.setValue_forKey_(cls("NSValue").valueWithCAColorMatrix_(matrix), "inputColorMatrix");
    return { filter, color: cls("UIColor").colorWithRed_green_blue_alpha_(red, green, blue, 1) };
  }
  let own = null;                                       // the color the lock has from us, null for Apple's
  function tint(wanted) {
    if (!wanted) { takeBack(tintUndo); return; }
    const fresh = !tintUndo.canUndo();
    if (!fresh && wanted === own) return;
    if (fresh) remember(tintUndo, canvas, { filters: null });       // iOS itself sets no filter here
    canvas.setFilters_([wanted.filter]);
    if (!tintUndo.canUndo()) canvas.setFilters_(null);  // used during a pause of jinsb: applyLook starts over
  }

  // Our icon takes the place of the layers in Apple's drawing, with states of the same names. Each of ours does to Apple's layers
  // what Apple's does, so the lock is right again whenever they come back.
  let ready = null;
  function showIcon(figure, small) {
    const same = !!ready && ready.figure === figure && ready.small === small;
    if (same && iconUndo.canUndo()) return true;
    if (!figure || !canTint() || !canDraw(drawing)) { takeBack(iconUndo); return false; }
    if (!same) {
      takeBack(iconUndo);
      ready = { figure, small, values: null };        // null when something is missing: Apple's lock then
      ready.values = makeIcon(figure, small);
    }
    if (!ready.values) return false;
    const root = partOf(drawing, "rootLayer"), control = partOf(drawing, "stateController");
    const apple = { sublayers: root.sublayers(), states: root.states(), stateTransitions: root.stateTransitions() };
    remember(iconUndo, root, apple);
    root.setValuesForKeysWithDictionary_(ready.values);
    if (!iconUndo.canUndo()) { root.setValuesForKeysWithDictionary_(apple); return false; }     // used during a pause of jinsb: applyLook starts over
    const now = control.stateOfLayer_(root), name = now && now.name(), state = ready.values.states.find(one => one.name() === name);
    if (state) control.setState_ofLayer_transitionSpeed_(state, root, 0);
    return true;
  }
  function makeIcon(figure, small) {
    const root = partOf(drawing, "rootLayer"), theirs = root.states() || [], names = theirs.map(state => state.name());
    if (!names.includes("Locked") || !names.includes("Unlocked")) { log("this iOS has changed the lock's drawing: no icon. Its states: " + (names.join(", ") || "none")); return null; }
    const pieces = drawings(figure, small).map(text => {
      const data = cls("NSData").alloc().initWithBase64EncodedString_options_(base64(text), 0);
      const pack = cls("CAPackage").packageWithData_type_options_error_(data, "com.apple.coreanimation-xml", null, null);
      return pack && pack.rootLayer();
    });
    if (!pieces.every(piece => piece)) { log("the icon could not be made"); return null; }
    const [all, ...rest] = pieces;
    const states = pieces.map(piece => piece.states()), moves = pieces.map(piece => piece.stateTransitions()), ours = states[0].map(state => state.name());
    states[0].forEach((state, i) => {
      const same = theirs[names.indexOf(ours[i])];
      state.setElements_([...states.map(list => list[i].elements()), same ? same.elements() : []].flat());
    });
    if (rest.length) {
      moves[0].forEach((move, i) => move.setElements_(moves.map(list => list[i].elements()).flat()));
      all.setSublayers_(pieces.map(piece => piece.sublayers()).flat());     // side by side: a hole goes through all that lies below it
    }
    const [x, y, width, height] = root.bounds(), scale = width / APPLE_WIDTH / UNITS, down = root.contentsAreFlipped() ? 1 : -1;
    all.setAffineTransform_([scale, 0, 0, down * scale, x + width / 2, y + height / 2 + down * GROUND * UNITS * scale]);
    return { sublayers: [all], states: states[0].concat(theirs.filter((state, i) => !ours.includes(names[i]))), stateTransitions: moves[0] };
  }

  // Apple's own way to place the lock (StandBy uses it): the size, its top left corner and the size of the Face ID glyph.
  // A larger lock grows downwards, because the island ends right above it.
  const size = () => Number(pref("size")) || 100;
  function place() {
    const scale = size() / 100, width = stockWidth * scale, height = stockHeight * scale;
    const inside = (value, half, most) => Math.min(most - half - EDGE, Math.max(half + EDGE, value));
    const across = lock.bounds()[2] || device.width;
    const x = inside(across / 2 + Number(pref("side")), width / 2, across);
    const y = inside(middle + (height - stockHeight) / 2 + Number(pref("down")), height / 2, device.height);
    const given = [width / STRETCH, height / STRETCH];
    return [given, [x - given[0] / 2, y - given[1] / 2], height * FACE];
  }

  let stockColor = null, placed = "";
  function applyLook() {
    const now = lock.contentColor();
    if (!now) return;                                   // iOS has not given it a color yet
    const fresh = !lookUndo.canUndo();
    // iOS gives the lock a new color when the wallpaper changes: then that is the one to go back to.
    const changed = !(own && now.isEqual_(own.color)) && !(stockColor && now.isEqual_(stockColor));
    if (changed) stockColor = now;
    if (fresh) placed = "";                             // also when something below fails: the next check places it then
    if (fresh || changed) remember(lookUndo, lock, { overridesSizing: false, contentColor: stockColor });
    const figure = FIGURES[pref("icon")], icon = showIcon(figure, !!figure && size() < (figure.simpler || 0));
    const wanted = wantedColor(wantedHex() || (icon ? stockHex(figure) : null));
    tint(wanted);
    own = wanted;
    const color = own ? own.color : stockColor;
    if (!now.isEqual_(color)) lock.setContentColor_(color);
    const where = place(), key = JSON.stringify(where);
    if (key !== placed) {
      lock.setOverrideSize_offset_extent_(...where);
      lock.setNeedsLayout();
      placed = key;
    }
    if (!lookUndo.canUndo()) applyLook();               // SpringBoard has used it in the meantime, during a pause of jinsb
  }

  function hideDrawing() {                              // only the drawing: Face ID's hints stay
    if (drawingUndo.canUndo()) return;
    remember(drawingUndo, drawing, { hidden: false });
    drawing.setHidden_(true);
    if (!drawingUndo.canUndo()) drawing.setHidden_(false);      // used during a pause of jinsb: the next check hides it
  }

  return function apply(mode) {
    if (mode !== HIDDEN) takeBack(drawingUndo);
    if (mode === LOCK_SCREEN) {
      if (hasIsland) swapLocks();
      applyLook();
      return;
    }
    if (mode !== HIDDEN) takeBack(islandUndo);
    else if (!hasIsland) hideDrawing();
    else if (!islandUndo.canUndo()) swapLocks();
    takeBack(boxUndo);
    takeBack(tintUndo);
    takeBack(iconUndo);
    if (takeBack(lookUndo)) lock.setNeedsLayout();
  };
}

// A name that a new iOS no longer has would end SpringBoard (a key) or stop the script half way (a method).
const has = (object, ...names) => names.every(name => object.respondsToSelector_(name));
const canTint = () => !!cls("CAFilter") && has(cls("CAFilter"), "filterWithType:") && has(cls("NSValue"), "valueWithCAColorMatrix:");
const partOf = (drawing, key) => drawing.valueForKey_("lockView").valueForKey_(key);
let drawable;
function canDraw(drawing) {                             // asked once: the answer is the same until SpringBoard starts again
  const holds = (object, ...names) => { const text = object ? object.call("_ivarDescription") : ""; return names.every(name => text.includes(name + " (")); };
  const check = () => {
    if (!cls("CAPackage") || !has(cls("CAPackage"), "packageWithData:type:options:error:") || !cls("CIColor") || !cls("CIColor").instancesRespondToSelector_("initWithColor:") || !holds(drawing, "_lockView")) return false;
    if (!holds(drawing.valueForKey_("lockView"), "_rootLayer", "_stateController")) return false;
    const root = partOf(drawing, "rootLayer"), control = partOf(drawing, "stateController");
    return !!root && !!control && has(root, "setStates:", "setStateTransitions:") && has(control, "stateOfLayer:", "setState:ofLayer:transitionSpeed:");
  };
  if (drawable === undefined && !(drawable = check())) log("this iOS has changed the lock's drawing: no icon");
  return drawable;
}
function known() {
  if (!metrics || !has(metrics, "proudLockAssetSize", "proudLockCenterFromTopOfScreen") || !has(owner, "proudLockContainerViewController") ||
      !has(manager, "acquireSystemApertureLockElementSuppressionAssertionWithReason:") || !has(sheet, "coverSheetView")) return false;
  const lock = owner.proudLockContainerViewController().view();
  return has(lock, "_lockView", "contentColor", "setContentColor:", "setOverrideSize:offset:extent:") &&
    !!lock.call("_lockView") && lock.call("_ivarDescription").includes("_overridesSizing");
}
if (!owner) {
  log("there is no Face ID lock on this device's lock screen: nothing to do");
} else if (!known()) {
  log("this iOS has changed the lock: nothing to do");
} else {
  let tweak = null;                                     // made when it is first needed: Apple's lock needs nothing
  const apply = mode => {
    if (!tweak && mode === APPLE) return;
    tweak = tweak || makeTweak();
    tweak(mode);
  };
  apply(pref("where"));
  onPrefs(() => apply(pref("where")));
  onSwitch(on => apply(on ? pref("where") : APPLE));
  every(5, () => { if (pref("where") !== APPLE) apply(pref("where")); });     // rests while the display is off
}
