// NotiTint - the glass of a notification gets a slight tint in the main color of its app's icon.
//
// The glass: every notification, in a list or as a banner, is an NCNotificationShortLookView with an NCPlatterView, which puts the
// glass on its customContentView. That platter has a tint of its own, glassTintColor. In the lists (lock screen and Notification
// Center) iOS uses it each time it makes the glass, so it is enough to set it. For a banner, iOS makes another glass and leaves the
// tint out. There the finished glass is taken, tinted, and given back, again after each time iOS makes it anew. Either way the
// platter keeps the color, and glassTintColor = null brings Apple's glass back.
//
// The color: iOS loads the icon of a notification a moment after the notification itself. The tweak waits for that picture and
// works out its main color once. From then on the app's next notifications have their color from the start. When the picture turns out
// to be another one (dark mode, a new or an alternative icon), its color is worked out as well, and the tint changes softly.
// A black icon without a distinct color gives a dark tint, a white or gray one leaves Apple's glass.
//
// Privacy: the tweak reads which app a notification is from, and the icon. It never touches the title, the text, or the sender, keeps
// the colors only in memory, and logs only numbers.
const LIVES_THERE = typeof newClass === "function";     // jinsb's engine that lives in SpringBoard; the older one lives in jinsb
const LOOK = "NCNotificationShortLookView", PLATTER = "NCPlatterView", CONTENT = "NCNotificationSeamlessContentView", BADGE = "NCBadgedIconView", CELL = "NCNotificationListCell", HOLDER = "NCNotificationViewController";
const ALL_TINTS = "allObjects.glassTintColor";           // set on the table of tinted platters, it reaches all of them in one message

// ---------------- the main color of an icon ----------------
const GRID = 32, HUES = 36, NEAR = 30;                  // pixels each way; sections of the color circle; degrees
const LIGHT = 0.7, MOST = 0.17;                         // every color is equally light, and none is more colorful than this
const DARK = 0.3, MOSTLY = 0.65;                        // a black icon: this much of it is darker than this, where 0 is black and 1 is white
const BLACK = [0, 0, 0], ON_LIGHT = 0.4, LIMIT = 0.08;      // see withStrength
const toLinear = v => v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
const fromLinear = v => v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
/** sRGB, 0 to 255, in OKLab, where equal steps look equally large: lightness, and two numbers for the color. */
function labOf(red, green, blue) {
  const [r, g, b] = [red, green, blue].map(v => toLinear(v / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
/** The way back, 0 to 1. Colors the screen does not have are below 0 or above 1. */
function rgbOf(light, a, b) {
  const l = (light + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (light - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (light - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
}
/**
 * The tint for an icon, [red, green, blue] from 0 to 1, BLACK if it has no distinct color and is mostly black, or null for Apple's
 * glass. pixels: a text, red, green, blue, and alpha as one sign each. A pixel counts by how colorful it is, so white, black, and gray count nothing, however large they are. The hue with
 * the most weight wins, and the pixels close to it give the color.
 */
function mainColor(pixels) {
  const weights = new Array(HUES).fill(0), colored = []; let seen = 0, total = 0, dark = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels.charCodeAt(i + 3) < 128) continue;       // outside the icon's round corners
    seen++; const [light, a, b] = labOf(pixels.charCodeAt(i), pixels.charCodeAt(i + 1), pixels.charCodeAt(i + 2)), strong = Math.hypot(a, b), weight = Math.min(1, (strong - 0.045) / 0.08); if (light < DARK) dark++; if (weight <= 0) continue;
    const hue = (Math.atan2(b, a) * 180 / Math.PI + 360) % 360; total += weight; weights[Math.floor(hue * HUES / 360) % HUES] += weight; colored.push([a, b, hue, weight * strong]);
  }
  if (!seen || total / seen < 0.03) return seen && dark / seen >= MOSTLY ? BLACK : null;
  const sums = weights.map((weight, i) => weight + 0.7 * (weights[(i + HUES - 1) % HUES] + weights[(i + 1) % HUES])), middle = (sums.indexOf(Math.max(...sums)) + 0.5) * 360 / HUES;
  let a = 0, b = 0, all = 0; for (const [x, y, hue, weight] of colored) if (Math.abs((hue - middle + 540) % 360 - 180) <= NEAR) { a += x * weight; b += y * weight; all += weight; }
  const strong = Math.hypot(a, b) / all; let much = Math.min(strong, MOST), color; a /= all * strong; b /= all * strong;
  for (;;) { color = rgbOf(LIGHT, a * much, b * much); if (much < 0.01 || color.every(v => v > -0.002 && v < 1.002)) break; much *= 0.96; }
  return color.map(v => fromLinear(Math.max(0, Math.min(1, v))));
}

/** Bytes as a text with one sign each. The older engine ends a text at a zero, so there they come as Base64. */
function bytesOf(data) {
  if (LIVES_THERE) return String(cls("NSString").alloc().initWithData_encoding_(data, 5));      // 5: Latin-1
  const signs = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/", text = String(data.base64EncodedStringWithOptions_(0)).replace(/=+$/, ""); let out = "", kept = 0, bits = 0;
  for (const sign of text) { kept = (kept << 6 | signs.indexOf(sign)) & 0xffffff; bits += 6; if (bits >= 8) { bits -= 8; out += String.fromCharCode(kept >> bits & 255); } }
  return out;
}
let context = null, space = null;                       // the very first reading takes much longer than all others, so it is done at the start (begin)
/** whole: a CIImage. */
function pixelsOf(whole) {
  if (!context) { context = cls("CIContext").contextWithOptions_({ kCIContextUseSoftwareRenderer: true }); space = cls("CIColor").colorWithRed_green_blue_(1, 0, 0); }      // that color is in sRGB
  const [, , wide, tall] = whole.extent(), small = whole.imageByApplyingTransform_highQualityDownsample_([GRID / wide, 0, 0, GRID / tall, 0, 0], true), data = cls("NSMutableData").dataWithLength_(GRID * GRID * 4);
  context.render_toBitmap_rowBytes_bounds_format_colorSpace_(small, data.mutableBytes(), GRID * 4, [0, 0, GRID, GRID], 264, space.colorSpace());      // 264: eight bits each of red, green, blue, and alpha
  const pixels = bytesOf(data); if (pixels.length !== GRID * GRID * 4) throw new Error("the icon came over incomplete"); return pixels;
}

// ---------------- what is known ----------------
const KEPT = 60;
const lastColors = new Map();                           // app -> the color of its last icon, null: none
const pictures = [];                                    // [picture, color]: iOS keeps one picture for each icon and hands out the same one again
function colorOf(image) {
  const known = pictures.findLastIndex(([picture]) => picture.isEqual_(image)); if (known >= 0) { const found = pictures.splice(known, 1)[0]; pictures.push(found); return found[1]; }
  const picture = image.CGImage(), color = picture ? mainColor(pixelsOf(cls("CIImage").imageWithCGImage_(picture))) : null; pictures.push([image, color]); if (pictures.length > KEPT) pictures.shift(); return color;
}
function keep(app, color) { lastColors.delete(app); lastColors.set(app, color); if (lastColors.size > KEPT) lastColors.delete(lastColors.keys().next().value); }

// ---------------- the glass ----------------
let on = true;
const tinted = cls("NSHashTable").weakObjectsHashTable();      // the platters with a tint; it does not keep them
/** Increase Contrast: a tint always costs a little contrast, so there is none. */
const moreContrast = () => Number(cls("UIScreen").mainScreen().traitCollection().accessibilityContrast()) === 1;
const platterOf = look => look.valueForKey_("platterView");
const same = (a, b) => a && b ? a.every((v, i) => Math.abs(v - b[i]) < 0.002) : !a && !b;
/** The glass of a banner: iOS has just made it, without a tint. */
function dress(platter) {
  const color = platter.glassTintColor(); if (!color || !platter.unmanagedBackdropContrast()) return;
  const holder = platter.customContentView(), glass = holder._background(); if (!glass || !glass.isKindOfClass_(cls("_UIViewGlass"))) return;
  glass.setTintColor_(color); holder._setBackground_(glass);
}
/** color: [red, green, blue, strength] or null for Apple's glass. */
function paint(platter, color) {
  if (!color) { if (platter.glassTintColor()) platter.setGlassTintColor_(null); return; }
  const wanted = cls("UIColor").colorWithRed_green_blue_alpha_(...color), now = platter.glassTintColor();
  if (!now || !now.isEqual_(wanted)) { tinted.addObject_(platter); platter.setGlassTintColor_(wanted); }
  dress(platter);
}

// ---------------- notifications ----------------
const work = new Map();                                 // what is under way for a notification: a number that tells an old task from the new one
let count = 0;
/**
 * A color with the strength for this platter. Black changes the glass more than a color does. Light glass gets less than half as much
 * of it, which looks about as strong as a color, and no more above 20 %, because the text is dark there. On dark glass, black makes
 * the text easier to read.
 */
function withStrength(color, platter) {
  if (!color) return null; const strength = Math.max(5, Math.min(40, Number(pref("strength")) || 20)) / 100; if (color !== BLACK) return [...color, strength];
  return [...BLACK, Number(platter.traitCollection().userInterfaceStyle()) === 2 ? strength : Math.min(strength * ON_LIGHT, LIMIT)];
}
const appIn = look => { const about = look.badgedIconDescription(), app = about && about.bundleIdentifier(); return app ? String(app) : ""; };
const above = (view, name) => { const kind = cls(name); while (view && !view.isKindOfClass_(kind)) view = view.superview(); return view; };
/**
 * The app of a notification. In a stack, iOS empties the cards that are covered and leaves only their glass, whose edge can still be seen.
 * Every stack is a list of its own with notifications of one app, so such a card belongs to the app of the others in its list.
 */
function appOf(look) {
  const own = appIn(look); if (own) return own; const cell = above(look, CELL), list = cell && cell.superview(); if (!list) return "";
  for (const view of list.subviews()) {
    if (view.isEqual_(cell) || !view.isKindOfClass_(cls(CELL))) continue;
    const holder = view.contentViewController(), other = holder && holder.isKindOfClass_(cls(HOLDER)) ? holder.call("_lookViewIfLoaded") : null, app = other && other.isKindOfClass_(cls(LOOK)) ? appIn(other) : ""; if (app) return app;
  }
  return "";
}
const imageIn = view => view && view.isKindOfClass_(cls("UIImageView")) ? view.image() : null;
const isBlack = look => lastColors.get(appOf(look)) === BLACK;
/** The app's icon in the notification: the large one, or the small one next to a contact's picture. null: not there yet; undefined: there is none. */
function pictureOf(look) {
  const about = look.badgedIconDescription(), content = look._notificationContentView(), icon = content && content.valueForKey_("badgedIconView"); if (!about) return undefined; if (!icon) return null;
  const small = about.subordinateIconRecipe(), large = about.prominentIconDescription(); if (!small && !(large && large.isKindOfClass_(cls("NCNotificationIconRecipe")))) return undefined;
  return imageIn(small ? icon.subordinateIconView() : icon.iconView());
}
function soften(look, key, mine, from, to) {
  const start = from || [...to.slice(0, 3), 0], end = to || [...from.slice(0, 3), 0], steps = 8; let i = 0;
  const step = () => {
    if (work.get(key) !== mine) return; i++;
    const platter = platterOf(look); if (i === steps) { work.delete(key); return paint(platter, to); }
    paint(platter, start.map((v, n) => v + (end[n] - v) * i / steps)); after(0.03, step);
  }; step();
}
/** Gives a notification the color known for its app, and checks it once the icon is there. */
function renew(look) {
  const platter = platterOf(look), key = String(look.hash()); if (!platter) return;
  const app = on && !moreContrast() ? appOf(look) : ""; if (!app) { work.delete(key); return paint(platter, null); }
  const mine = ++count, shown = withStrength(lastColors.get(app), platter); work.set(key, mine); paint(platter, shown);
  const settle = color => { const next = withStrength(color, platter); if (same(shown, next)) work.delete(key); else soften(look, key, mine, shown, next); };
  const wait = tries => after(tries ? 0.1 : 0.05, () => {
    if (work.get(key) !== mine) return;
    if (!appIn(look)) {                                 // an emptied card: another one of its stack finds out the color
      if (appOf(look) !== app) return renew(look); if (!lastColors.has(app) && tries < 30) return wait(tries + 1); return settle(lastColors.get(app) || null);
    }
    const image = pictureOf(look); if (image === null) return tries < 30 ? wait(tries + 1) : work.delete(key);      // it never came: the color stays as it is
    const color = image ? colorOf(image) : null, changed = image && lastColors.has(app) && !same(lastColors.get(app), color); if (image) keep(app, color); settle(color);
    if (changed) for (const other of views(LOOK)) if (!appIn(other)) renew(other);      // the emptied cards have no icon that would tell them
  }); wait(0);
}
function renewAll() { for (const look of views(LOOK)) renew(look); }

// ---------------- start and end ----------------
const undo = cls("NSUndoManager").call("new");          // the way back, for the end of jinsb
function prepare() { undo.prepareWithInvocationTarget_(tinted).call("setValue:forKeyPath:", null, ALL_TINTS); }
function begin() {
  const wanted = { [LOOK]: ["setBadgedIconDescription:", "setUnmanagedBackdropContrast:", "_notificationContentView"], [PLATTER]: ["glassTintColor", "setGlassTintColor:", "unmanagedBackdropContrast", "customContentView"], [CONTENT]: ["didMoveToWindow"], [CELL]: ["contentViewController"], [HOLDER]: ["_lookViewIfLoaded"], [BADGE]: ["_updateVisibleIcons", "iconView", "subordinateIconView"], _UIViewGlass: ["setTintColor:"] };
  const missing = Object.entries(wanted).flatMap(([name, methods]) => { const kind = cls(name); return kind ? methods.filter(method => !kind.instancesRespondToSelector_(method)).map(method => name + " " + method) : [name]; });
  if (missing.length) { log("this version of iOS lacks: " + missing.join(", ")); return; }
  hook(LOOK, "setBadgedIconDescription:", (self, orig) => { orig(); renew(self); });
  hook(LOOK, "setUnmanagedBackdropContrast:", (self, orig) => { orig(); const platter = platterOf(self); if (platter) dress(platter); });
  hook(CONTENT, "didMoveToWindow", (self, orig) => {      // a card that was made before the tweak started, or an emptied one, which is in its stack only now; a black one, because the glass may be light or dark here
    orig(); if (!self.window()) return; const look = above(self, LOOK), platter = look && platterOf(look); if (platter && (!platter.glassTintColor() || isBlack(look))) renew(look);
  });
  hook(BADGE, "_updateVisibleIcons", (self, orig) => {      // also when dark mode or the style of the icons changes: then the old picture stays until the new one is there
    orig(); if (!imageIn(self.iconView())) return;
    const look = above(self, LOOK); if (look) after(0.4, () => renew(look));
  });
  if (cls(PLATTER).instancesRespondToSelector_("glassLuminanceChanged")) hook(PLATTER, "glassLuminanceChanged", (self, orig) => {      // light glass has turned dark or the other way around
    orig(); dress(self); const look = above(self, LOOK); if (look && self.glassTintColor() && isBlack(look)) renew(look);
  });
  onPrefs(renewAll);
  onSwitch(now => { on = now; if (now) return renewAll(); work.clear(); tinted.setValue_forKeyPath_(null, ALL_TINTS); });
  if (!LIVES_THERE) { prepare(); whenGone(undo, "undo", 0); }
  let clear = moreContrast();
  every(5, () => {
    const now = moreContrast(), used = !LIVES_THERE && !undo.canUndo(); if (now === clear && !used) return;      // used: SpringBoard took the tints away during a pause of jinsb
    clear = now; if (used) prepare(); renewAll();
  });
  renewAll(); log("started");
  after(1, () => { const red = cls("CIColor").colorWithRed_green_blue_(1, 0, 0); mainColor(pixelsOf(cls("CIImage").imageWithColor_(red).imageByCroppingToRect_([0, 0, 114, 114]))); });
}
begin();
