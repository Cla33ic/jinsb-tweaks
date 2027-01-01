// CameraButton - one press and two presses of Camera Control do what the user chooses.
//
// The button is SBCaptureHardwareButton in SpringBoard. On a full press iOS first asks the app in front (a camera app uses
// the press as its shutter), and only if nobody takes it, _shouldContinueAfterProcessingStateForClickDown. That is where a
// press becomes ours: the answer "no" is the one iOS itself gives while it waits for a second click. iOS's own count then
// ends in _attemptButtonActivation..., which opens the camera and is left out for a press of ours. A long press comes by
// there, too, with the count 0: it stays iOS's.
//
// Nothing of iOS is changed for good. Without the hooks (switched off, script ended, error) the button is Apple's again.
const BUTTON = "SBCaptureHardwareButton", ACTIVATOR = "SBCaptureHardwareButtonAppActivator";
const DOWN = "_handleButtonDownAtTimestamp:isAccessibilityEvent:", UP = "_handleButtonUpAtTimestamp:forDownTimestamp:isAccessibilityEvent:";
const FREE = "_shouldContinueAfterProcessingStateForClickDown", OPEN = "_attemptButtonActivationWithClickCountToActivate:atTimestamp:forDownTimestamp:isAccessibilityEvent:";
const CANCEL = "cancelHardwareButtonPress", RESET = "_resetNextClickTimer", STOP = "cancelActivationForGesture:";
const HOLD = 3;                                         // iOS's number for the gesture "press and hold"
const app = () => cls("UIApplication").sharedApplication();

// ---------------- the press ----------------
const THEIRS = 0, OURS = 1, CANCELLED = 2;              // whose press it is; a cancelled one was ours and does nothing
let press = THEIRS, held = false, number = 0, times = null, replaying = false, hooked = false, ready = false;
let waiting = null;                                     // a first press that waits for a second one: { number, at }
const tell = (what, n = number) => log("press " + n + ": " + what);
function forget() { if (waiting) tell("dropped", waiting.number); waiting = null; }
const activator = button => button.valueForKey_("_appActivator");
const clicks = button => Number(button.valueForKey_("_clickCountToActivateApp")) === 2 ? 2 : 1;       // iOS's own setting
const seconds = () => { const wait = Number(pref("wait")); return wait >= 0.2 && wait <= 1 ? wait : 0.3; };

// Why iOS gets this press untouched, or nothing.
function leave(button) {
  if (!cls("SBBacklightController").sharedInstanceForMainDisplay().screenIsOn()) return "the display is off";
  if (Number(button.valueForKey_("_suppressionManager").suppressionState()) === 1) return "the iPhone is covered";
  if (activator(button).valueForKey_("_isConsoleModeActive")) return "Game Mode";
  // iOS set to two clicks would not open the camera on one press: then it goes our way.
  if (pref("single") === "Camera" && pref("double") === "Nothing" && clicks(button) === 1) return "Camera, and nothing for two presses";
}

const hooks = {
  [DOWN]: (self, orig) => {
    press = THEIRS; held = true; number++; orig();      // (FREE is called in here)
    if (press !== OURS) forget();
  },
  [FREE]: (self, orig) => {
    const why = leave(self); if (why) { tell("left to iOS (" + why + ")"); return orig(); }
    if (waiting && Date.now() - waiting.at > (seconds() + 0.2) * 1000) forget();       // (its timer never came)
    press = OURS; return false;
  },
  [OPEN]: (self, orig, count) => {
    if (press === THEIRS) { orig(); return; }
    if (Number(count) === 0) { press = THEIRS; forget(); tell("held, left to iOS"); orig(); }
  },
  [UP]: (self, orig, up, down, accessibility) => {
    held = false; orig(); const was = press; press = THEIRS; if (was === THEIRS) return;
    // What iOS does itself after the first of two clicks: the long press it has prepared is called off, and its count starts anew.
    try { activator(self).call(STOP, HOLD); self.call(RESET); } catch (e) { log("after the press: " + e); }
    if (was === OURS) { times = [down, up, accessibility]; count(); }
  },
  [CANCEL]: (self, orig) => {
    if (press === OURS) { press = CANCELLED; tell("cancelled by iOS"); }
    forget(); orig();
  },
};
// Until all hooks are in place, and during a replay, each of them only passes the call on. After an error, too, until the
// tweak is switched off and on: a hook or a replay that fails each time would leave a button that does nothing.
function guarded(sel, self, orig, args) {
  if (!ready) return orig();
  let called = false, result; const once = () => { called = true; return result = orig(); };
  try { return replaying ? once() : hooks[sel](self, once, ...args); } catch (e) { giveBack(e); return called ? result : orig(); }
}
function giveBack(e) { ready = false; press = THEIRS; forget(); log("error, the button is Apple's again until you turn the tweak off and on: " + e); }
function count() {
  const n = number, two = !!waiting;
  if (two || pref("double") === "Nothing") { waiting = null; after(0, () => run(two, n)); return; }          // (not while SpringBoard waits in this call)
  const mine = waiting = { number: n, at: Date.now() };
  after(seconds(), () => { if (waiting === mine && press !== OURS) { waiting = null; run(false, n); } });
}

// ---------------- the actions ----------------
// The press that was held back, as often as iOS wants it: iOS opens its camera app. iOS would mix it up with a press that is
// just being made, so it waits for the end of that one.
function camera(n, tries = 10) {
  if (held) { if (!tries) return "not while the button is held"; after(0.1, () => { const late = camera(n, tries - 1); if (late) tell(late, n); }); return; }
  const button = app().captureHardwareButton(), [down, up, accessibility] = times;
  try { replaying = true; for (let i = clicks(button); i > 0; i--) { button.call(DOWN, down, accessibility); button.call(UP, up, down, accessibility); } } catch (e) { giveBack(e); return "failed"; } finally { replaying = false; }
}
const ids = {};                                         // the app found for a name: looking through all of them takes a message each
function open(name) {
  if (cls("SBLockScreenManager").sharedInstance().isUILocked()) return "not from the lock screen";
  const all = cls("SBApplicationController").sharedInstance(), same = name.toLowerCase();
  const found = all.applicationWithBundleIdentifier_(ids[same] || name) || all.allInstalledApplications().find(a => String(a.displayName()).toLowerCase() === same);
  if (!found) return "no app with that name";
  ids[same] = String(found.bundleIdentifier()); app().launchApplicationWithIdentifier_suspended_(ids[same], false);
}
// In the background, as from iOS's own Action button setting. iOS tells only an object of its own kind how the run ended,
// and a tweak cannot make one.
// A shortcut chosen from jinsb's list comes with its identifier; a jinsb without the list knows only the typed name.
let runs = {};                                          // the last run of each shortcut
function shortcut(name, id) {
  const which = id || name; if (runs[which] && runs[which].isRunning()) return "still running";
  const request = cls("WFWorkflowRunRequest").alloc().initWithInput_presentationMode_(null, 1); request.setRunSource_("action-button");
  const queue = cls("NSOperationQueue").mainQueue().underlyingQueue(), one = cls("WFWorkflowDatabaseRunDescriptor").alloc();
  runs[which] = cls("WFWorkflowRunnerClient").alloc().initWithDescriptor_runRequest_delegateQueue_(id ? one.initWithIdentifier_(id) : one.initWithName_(name), request, queue); runs[which].start();
  return "handed to iOS. If nothing happens, " + (id ? "choose the shortcut again" : "check the name") + " in the tweak's settings";
}
// What an action returns is added to its line in the log.
const ACTIONS = {
  "Camera": n => camera(n),
  "Nothing": () => {},
  "Flashlight": () => { const light = cls("SBUIFlashlightController").sharedInstance(); light.setLevel_(light.level() ? 0 : 4); },
  "Silent mode": () => { const ringer = app().ringerControl(); ringer.setRingerMuted_withFeedback_reason_clientType_(!ringer._accessibilityIsRingerMuted(), true, "CameraButton", 0); },
  "Screenshot": () => { app().takeScreenshot(); },
  "Lock": () => { app()._simulateLockButtonPress(); },
  "Play/Pause": () => { cls("SBMediaController").sharedInstance().togglePlayPauseForEventSource_(0); },
  "App": (n, name) => open(name),
  "Shortcut": (n, name, id) => shortcut(name, id),
};
const NAMED = ["App", "Shortcut"];                      // these need the text field
function perform(action, key, n) {
  const name = String(pref(key + "Target") || "").trim(); if (NAMED.includes(action) && !name) return "no name in the tweak's settings";
  try { return ACTIONS[action](n, name, String(pref(key + "TargetID") || "")); } catch (e) { return NAMED.includes(action) ? "failed" : "failed: " + e; }       // (an error's text may hold the name)
}
function run(two, n) {
  const key = two ? "double" : "single", action = pref(key), more = perform(action, key, n);
  tell((two ? "two presses: " : "one press: ") + action + (more ? " - " + more : ""), n);
}

// ---------------- start: all hooks or none ----------------
// Everything a press needs is looked up first. While jinsb runs this script (without "Stay without jinsb"), nothing catches
// an exception of iOS, and valueForKey: raises one for a name that is not there.
const has = (name, sel) => { const c = cls(name); return !!c && !!c.instancesRespondToSelector_(sel); };
const lacks = (object, ...names) => { const text = object ? String(object.call("_ivarDescription")) : ""; return names.filter(name => !text.includes(name + " (")); };
function missing(button) {
  const methods = [...[...Object.keys(hooks), RESET, "_ivarDescription"].map(sel => [BUTTON, sel]), [ACTIVATOR, STOP], ["SBCaptureButtonSuppressionManager", "suppressionState"], ["SBBacklightController", "screenIsOn"]]
    .filter(need => !has(...need)).map(need => need[1]);
  if (methods.length) return methods;
  const fields = lacks(button, "_clickCountToActivateApp", "_appActivator", "_suppressionManager");
  return fields.length ? fields : lacks(activator(button), "_isConsoleModeActive");
}
const button = has("SpringBoard", "captureHardwareButton") ? app().captureHardwareButton() : null, gaps = button ? missing(button) : [];
if (!button) log("this iPhone has no Camera Control: nothing to do");
else if (gaps.length) log("this iOS is not supported, the button stays as it is. Missing: " + gaps.join(", "));
else {
  hooked = Object.keys(hooks).map(sel => hook(BUTTON, sel, (self, orig, ...args) => guarded(sel, self, orig, args))).every(Boolean);
  ready = hooked; log(ready ? "ready" : "not all hooks could be set, the button stays as it is");
}
onSwitch(() => { press = THEIRS; held = false; forget(); runs = {}; ready = hooked; });
