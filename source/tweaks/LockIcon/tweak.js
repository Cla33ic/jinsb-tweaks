// LockIcon - position, size and color of the Face ID lock on the lock screen, or no lock at all.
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
const EDGE = 4;                                         // the lock stays this far away from the edges of the screen

const manager = cls("SBLockScreenManager").sharedInstance(), metrics = cls("SBFLockScreenMetrics");
const sheet = manager.coverSheetViewController();
const owner = sheet && sheet.childViewControllers().find(child => String(child.class()) === "CSProudLockViewController");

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
  const islandUndo = undoManager(), boxUndo = undoManager(), drawingUndo = undoManager(), tintUndo = undoManager(), lookUndo = undoManager();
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
  function wantedColor() {
    const name = pref("color"), text = CUSTOM.includes(name) ? String(pref("hex")).trim().replace(/^#/, "") : COLORS[name];
    if (!text || !/^([0-9a-f]{3}|[0-9a-f]{6})$/i.test(text)) return null;
    const hex = (text.length === 3 ? text.replace(/./g, "$&$&") : text).toUpperCase();
    if (!(hex in made)) made[hex] = makeColor(...[0, 2, 4].map(at => parseInt(hex.substr(at, 2), 16) / 255));
    return made[hex];                                   // null too: what this iOS lacks is not asked for again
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

  // Apple's own way to place the lock (StandBy uses it): the size, its top left corner and the size of the Face ID glyph.
  // A larger lock grows downwards, because the island ends right above it.
  function place() {
    const scale = Number(pref("size")) / 100, width = stockWidth * scale, height = stockHeight * scale;
    const inside = (value, half, most) => Math.min(most - half - EDGE, Math.max(half + EDGE, value));
    const across = lock.bounds()[2] || device.width;
    const x = inside(across / 2 + Number(pref("side")), width / 2, across);
    const y = inside(middle + (height - stockHeight) / 2 + Number(pref("down")), height / 2, device.height);
    const size = [width / STRETCH, height / STRETCH];
    return [size, [x - size[0] / 2, y - size[1] / 2], height * FACE];
  }

  let stockColor = null, placed = "";
  function applyLook() {
    const now = lock.contentColor();
    if (!now) return;                                   // iOS has not given it a color yet
    const fresh = !lookUndo.canUndo();
    // iOS gives the lock a new color when the wallpaper changes: then that is the one to go back to.
    const changed = !(own && now.isEqual_(own.color)) && !(stockColor && now.isEqual_(stockColor));
    if (changed) stockColor = now;
    if (fresh || changed) remember(lookUndo, lock, { overridesSizing: false, contentColor: stockColor });
    const wanted = wantedColor();
    tint(wanted);
    own = wanted;
    const color = own ? own.color : stockColor;
    if (!now.isEqual_(color)) lock.setContentColor_(color);
    const where = place(), key = JSON.stringify(where);
    if (fresh || key !== placed) {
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
    if (takeBack(lookUndo)) lock.setNeedsLayout();
  };
}

// A name that a new iOS no longer has would end SpringBoard (a key) or stop the script half way (a method).
const has = (object, ...names) => names.every(name => object.respondsToSelector_(name));
const canTint = () => !!cls("CAFilter") && has(cls("CAFilter"), "filterWithType:") && has(cls("NSValue"), "valueWithCAColorMatrix:");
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
