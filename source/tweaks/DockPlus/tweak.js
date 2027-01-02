// DockPlus - the dock of a normal iPhone (SBDockView) without its background, and with room for up to eight icons. It can also
// hide the Search button and the page dots above it, the App Library, and the names of apps, folders, and widgets.
//
// Background: the glass is on SBDockView's background view, and the icons are inside that view, so the view must stay.
// SpringBoard puts the glass back when an app opens or closes (setContentVisibility: -> _applyGlass) and after a
// dark/light change (_updateBackgroundUserInterfaceStyle). Both are hooked, so nothing has to be checked again and again.
//
// Icons: the dock's room comes from its icon list's grid layout and from its icon model. Both are changed in place.
// SpringBoard can make the icons smaller until they fit, but has that switched off for this dock. iOS starts with a dock
// for four and moves the others to the home screen, so the dock is remembered in SpringBoard's defaults and completed
// when the tweak starts or is switched on.
//
// Search button and page dots: both are in one view above the dock, the bubble. It is hidden, whatever it shows, and keeps its
// place, so nothing moves. A hidden view can't be tapped, and VoiceOver skips it. Pulling down for search makes the button grow
// into the search field. That is a second button, kept by the controller of the search. It is taken away, as with Reduce Motion,
// and the search field just fades in.
//
// App Library: it is a page after the last one with icons. The home screen and its controller each have a list of such pages. With
// both lists empty, the last page with icons is the end, and iOS turns down everything that wants to go to the App Library. The
// App Library itself stays as it is, and so does the arrangement of the icons. An undo manager in SpringBoard puts the lists back.
//
// Names: each time iOS sets up an icon's name, it asks the icon manager whether to show it. "No" hides it the way iOS hides
// the names of large icons: nothing moves, and VoiceOver still reads it. The hook is only made once a name is to be hidden.
const STOCK = 4, MOST = 8, STORE = "com.cla33ic.dockplus.dock", DOCK = "SBIconLocationDock";
const defaults = cls("NSUserDefaults").standardUserDefaults();
// SpringBoard is asked for the dock and its list; views() would walk through all of its views.
const manager = cls("SBIconController").sharedInstance().iconManager();
let on = true;
function home() {                                       // the home screen's controller and its view
  const root = manager.rootFolderController();
  return { root, folder: root && root.rootFolderView() };
}

// ---------------- background ----------------
const hidden = () => on && !!pref("background");
function removeGlass(dock) {
  const back = dock.backgroundView();
  if (back && back.sbh_hasGlass()) back.sbh_removeGlass();
}
let applied = false;                                    // what the dock shows now
function dockView() {
  const { folder } = home(), dock = folder && folder.dockView();
  return dock && dock.isKindOfClass_(cls("SBDockView")) ? dock : null;
}
function applyBackground() {                            // without a dock, the timer tries again
  const hide = hidden();
  if (hide === applied) return;
  const dock = dockView();
  if (!dock) return;
  whenGone(dock, "_applyGlass", 0);
  if (hide) removeGlass(dock); else dock.call("_applyGlass");
  applied = hide;
}
hook("SBDockView", "_applyGlass", (self, orig) => { if (!hidden()) orig(); });
hook("SBDockView", "_updateBackgroundUserInterfaceStyle", (self, orig) => { orig(); if (hidden()) removeGlass(self); });

// ---------------- Search button and page dots ----------------
const ANEW = "invalidateSearchAffordanceView";          // iOS makes the second button again
let bubbleHidden = false;                               // what the home screen has now
function takeSecond(search) {
  const second = search.searchAffordance();
  if (!second) return;
  whenGone(search, ANEW, 0);
  for (const view of [search.searchAffordanceContentContainerView(), second]) if (view) view.removeFromSuperview();
  search.setSearchAffordanceContentContainerView_(null);
  search.setSearchAffordance_(null);
}
function applyBubble() {
  const hide = on && !!pref("bubble");
  if (!hide && !bubbleHidden) return;
  const { root, folder } = home(), bubble = folder && folder.scrollAccessoryView();
  if (!bubble) return;
  if (bubble.isHidden() !== hide) {                     // also after iOS has built a new home screen
    whenGone(bubble, "setHidden:", 0);
    bubble.setHidden_(hide);
  }
  bubbleHidden = hide;                                  // before the search, so the bubble can come back even if that fails
  const search = root.searchPresentableViewController();
  if (search && hide) takeSecond(search);
  else if (search) search.call(ANEW);
}

// ---------------- App Library ----------------
const PAGES = "trailingCustomViewControllers";
const undo = cls("NSUndoManager").call("new");           // brings it back
undo.setGroupsByEvent_(false);                          // one undo for everything, also when jinsb's calls come one by one
let libraryHidden = false;
function layOut(folder) {
  folder.layoutPagesIfNeededWithAnimationType_options_(0, 0);
  folder.setNeedsLayout();
  folder.layoutIfNeeded();
}
function applyLibrary() {
  const hide = on && !!pref("appLibrary");
  if (!hide && !libraryHidden) return;
  const { root, folder } = home();
  if (!folder || hide && !folder.trailingCustomPageCount()) return;             // away already, or iOS has none
  if (on && (folder.isScrolling() || dragging())) return;                       // the next round does it
  if (!hide) {
    undo.undo();
    libraryHidden = false;
    layOut(folder);
    return;
  }
  const page = folder.trailingCustomViewWrapperView(), pages = folder.scrollView(), last = folder.lastIconPageIndex();
  if (!page) return;
  if (folder.currentPageIndex() > last) folder.setCurrentPageIndex_animated_(last, false);
  const later = (target, message, object) => undo.registerUndoWithTarget_selector_object_(target, message, object);
  undo.removeAllActions();                              // those of a home screen that iOS has replaced
  undo.beginUndoGrouping();                             // (carried out from the last to the first)
  later(undo, "isEqual:", [folder, root, pages]);       // does nothing, but keeps them: an undo manager does not keep its targets
  later(folder, "setNeedsLayout", null);
  later(pages, "addSubview:", page);
  for (const owner of [folder, root]) later(owner, "setValuesForKeysWithDictionary:", { [PAGES]: owner.valueForKey_(PAGES) });
  undo.endUndoGrouping();
  whenGone(undo, "undo", 0);
  libraryHidden = true;
  for (const owner of [folder, root]) owner.setValue_forKey_([], PAGES);
  page.removeFromSuperview();
  layOut(folder);
}

// ---------------- names ----------------
const SHOWN = "iconViewDisplaysLabel:", AGAIN = "updateIconViewAccessoryVisibility";        // AGAIN: every icon asks once more
const PLACES = ["SBIconLocationRoot", "SBIconLocationRootWithWidgets", "SBIconLocationFolder"];   // not the App Library or Spotlight
const NAMES = ["appNames", "folderNames", "widgetNames"];
let hiding = [];                                        // the names that are hidden now
let hooked = null;                                      // null: not tried yet; false: not possible on this iOS
function hookNames() {
  if (![SHOWN, AGAIN].every(name => manager.respondsToSelector_(name))) return false;
  return hook("SBHIconManager", SHOWN, (self, orig, view) => {
    if (hiding.length && PLACES.includes(view.location())) {
      const icon = view.icon();
      if (hiding.includes(icon.isFolderIcon() ? "folderNames" : icon.isWidgetIcon() ? "widgetNames" : "appNames")) return false;
    }
    return orig();
  });
}
function applyNames() {
  const wanted = NAMES.filter(key => on && pref(key));
  if (String(wanted) === String(hiding)) return;
  hiding = wanted;
  if (hooked === null) {
    try { hooked = hookNames(); } catch (e) { hooked = false; }           // the dock must work without this hook
    if (hooked) whenGone(manager, AGAIN, 0);
    else log("names can't be hidden on this version of iOS");
  }
  if (hooked) manager.call(AGAIN);
}

// ---------------- after a pause of jinsb ----------------
// When jinsb does not answer for four seconds, SpringBoard runs without the hooks and sends the whenGone messages: the
// glass, the bubble, the App Library, and the names are back, and icons may have moved unnoticed. One of these
// messages leaves a mark on an object nothing else uses.
const mark = cls("SBIconListGridLayoutConfiguration").call("new");
mark.setNumberOfPortraitColumns_(0);
whenGone(mark, "setNumberOfPortraitColumns:", 1);
function paused() {
  if (mark.numberOfPortraitColumns() !== 1) return false;
  mark.setNumberOfPortraitColumns_(0);
  return true;
}

// ---------------- icons ----------------
const room = () => on && pref("fit") ? MOST : STOCK;      // (up to 1.1 there was a number, "icons"; what was saved there no longer counts)
const names = model => model.valueForKeyPath_("icons.uniqueIdentifier");

function dockList() {
  const view = manager.dockListView();
  return view && view.iconLocation() === DOCK ? view : null;
}

const dragging = () => manager.iconDragManager().isTrackingActiveOrDroppingIconDrags();

// To the first home screen page with a free place. Returns false if there is none.
function toHome(folder, icon) {
  const page = folder.lists().find(p => p.allowsAddingIcon_(icon));
  if (page) folder.addIcon_toList_options_(icon, page, 0);
  return !!page;
}
function moveOut(model, most) {
  const icons = model.icons();
  while (icons.length > most && toHome(model.folder(), icons[icons.length - 1])) icons.pop();
  return icons.length <= most;
}

// When iOS takes the icons after the fourth out of the dock, it breaks a folder up. So a folder there changes places with
// the last app among the first four; if those are all folders, it goes to the home screen.
// Returns false if one had to stay.
let told = false;
function protectFolders(model) {
  const folder = model.folder(), icons = model.icons();
  let done = true;
  for (let i = icons.length - 1; i >= STOCK; i--) {
    if (!icons[i].isFolderIcon()) continue;
    let app = STOCK - 1;
    while (app >= 0 && icons[app].isFolderIcon()) app--;
    if (app >= 0) {
      folder.swapIcon_withIcon_options_(icons[i], icons[app], 0);
      [icons[i], icons[app]] = [icons[app], icons[i]];
    } else if (!toHome(folder, icons[i])) {
      done = false;
      if (!told) log("a folder stays after the dock's fourth place, the home screen is full: iOS breaks it up at a restart");
      told = true;
    }
  }
  return done;
}

// The model has room for all icons that may be in the dock; the layout has as many columns as the dock shows icons, so their size
// follows their number. What it shows is not always what its model holds: while an icon is dragged, SpringBoard lays out a copy
// of the model, with a gap where the icon would land and without the icons in the air. So the columns are set when
// SpringBoard is about to lay the dock out. It then moves and resizes the icons itself, in its own animation.
// SpringBoard works out the spacing only when the number of icons has changed, and for fewer icons than columns it is negative
// and the icons end up on top of each other. -1 makes it work out the spacing again, for the new columns.
// Once the tweak is off, nothing corrects them anymore, so they follow the model then.
function setColumns(view, folder) {
  const config = view.layout().layoutConfiguration(), shown = on ? view.displayedModel() : view.model();
  const columns = Math.max(STOCK, shown.numberOfIcons()), fit = columns > STOCK;
  if (config.numberOfPortraitColumns() === columns && view.automaticallyAdjustsLayoutMetricsToFit() === fit) return;
  config.setNumberOfPortraitColumns_(columns);
  view.setAutomaticallyAdjustsLayoutMetricsToFit_(fit);
  measureAgain(view, folder);
}
function measureAgain(view, folder) {
  view.setIconsNeedLayout();                            // forgets the measurements for the old columns
  folder.setLastDockIconCountCheckedForIconSpacing_(-1);
}
hook("SBRootFolderView", "iconListViewWillLayoutIcons:", (self, orig, view) => {
  if (view.iconLocation() === DOCK) setColumns(view, self);
  orig();
});
function setRoom(view) {
  const model = view.model(), folder = view.layoutDelegate(), places = Math.max(room(), model.numberOfIcons());
  if (model.maxNumberOfIcons() !== places) model.setGridSize_([places, 1]);
  setColumns(view, folder);
  if (view.iconSpacing()[0] !== folder.dockIconSpacing()[0]) measureAgain(view, folder);
  view.layoutIconsIfNeededWithAnimationType_options_(0, 0);              // does nothing if nothing has changed
}

// Puts back the icons that iOS took out of the dock - only if the ones it left are still the remembered ones. If not,
// the user has changed the dock since. Each icon is put back once, so one that the user takes out again stays out.
let missing = null;                                     // names still to put back; null: the remembered dock was not read yet
function complete(model) {
  const have = names(model);
  if (!missing) {
    const saved = String(defaults.stringForKey_(STORE) || "").split("\n").filter(Boolean).slice(0, room());
    const same = have.slice(0, STOCK).join() === saved.slice(0, STOCK).join() && have.every(name => saved.includes(name));
    missing = same ? saved.filter(name => !have.includes(name)) : [];
  }
  if (!missing.length) return;
  const folder = model.folder(), found = {};
  for (const page of folder.lists()) for (const icon of page.icons()) {
    const name = icon.uniqueIdentifier();
    if (missing.includes(name)) found[name] = icon;
  }
  const back = missing.filter(name => found[name]).slice(0, Math.max(0, room() - have.length));
  for (const name of back) folder.addIcon_toList_options_(found[name], model, 0);
  missing = missing.filter(name => !back.includes(name));
}

let remembered = null;
function remember(model) {
  const now = names(model).join("\n");
  if (now === remembered) return;
  defaults.setObject_forKey_(now, STORE);
  remembered = now;
}

let landing = [];                                       // the previews of dropped icons on their way to the dock, { preview, view }
let settled = false;                                    // false: the next turn of the timer does everything again
function applyIcons() {
  settled = false;
  const view = dockList();
  if (!view || (on && dragging())) return;
  landing = [];                                         // all have landed
  const model = view.model(), arranging = on && manager.isEditing();
  const fits = arranging || moveOut(model, room());     // no icon is moved while the user arranges them
  setRoom(view);                                        // makes room for the icons that come back
  if (!on) return;
  if (arranging) {                                      // in case of a respring before the user is done
    if (missing && !missing.length) remember(model);
    return;
  }
  complete(model);
  const safe = protectFolders(model);
  setRoom(view);
  if (missing.length) return;                           // the dock is not remembered before it was completed
  remember(model);
  settled = fits && safe;
}

let waiting = false;
function soon() {
  if (waiting) return;
  waiting = true;
  after(0.05, () => { waiting = false; applyIcons(); });
}
const mayBeDock = model => model && model.maxNumberOfIcons() <= MOST;        // a home screen page has more places
hook("SBFolder", "iconListIconStateDidDirty:", (self, orig, model) => { orig(); if (mayBeDock(model)) soon(); });
hook("SBIconDragManager", "noteIconManagerEditingDidChange", (self, orig) => { orig(); soon(); });
hook("SBHIconManager", "iconDragManagerIconDraggingDidChange:", (self, orig) => { orig(); soon(); });

const failed = new Set();
function attempt(what, apply) {                         // the dock must work even if iOS has changed here
  try { apply(); } catch (e) {
    if (!failed.has(what)) log(what + ": " + e);
    failed.add(what);
  }
}
// ---------------- the icon that is dropped ----------------
// While it is in the air, an icon is a view of its own, the drag's preview. Dropped, it glides to its place and takes on the content
// scale of the list there. That is 1 for the dock, whatever the size of its icons: the icon would land too large and only
// shrink in one jump when the real one takes over. So it gets the scale the dock is laid out with. SpringBoard's animation of
// the drop sets the scale and then the state, more than once; the right scale is set in between, so it is animated just like that.
const DROPPED = 3;
function hookDrop() {
  hook("SBIconDragManager", "iconListView:iconDragItem:willAnimateDropWithAnimator:", (self, orig, view, item) => {
    // (an icon that goes into a folder of the dock has no view of its own there, and iOS scales it right)
    const inDock = view.iconLocation() === DOCK && self.call("_iconViewForDragItem:inIconListView:", item, view);
    const context = inDock && item.sbh_appDragLocalContext(), preview = context && context.portaledPreview();
    if (preview) landing.push({ preview, view });
    orig();
  });
  hook("SBAppPlatterDragPreview", "setDragState:", (self, orig, state) => {
    const mine = state === DROPPED && landing.find(one => one.preview.isEqual_(self));
    if (mine) self.setIconContentScale_(mine.view.layoutMetrics().iconContentScale());
    orig();
  });
}
attempt("the icon that is dropped", hookDrop);          // (a hook that is not possible can throw)

function applyLook() {
  applyBackground();
  attempt("Search button and page dots", applyBubble);
  attempt("App Library", applyLibrary);
  applyNames();
}
function applyAll() {
  applyLook();
  applyIcons();
}
onPrefs(applyAll);

// An icon that is still missing after a minute (without arranging) is gone (deleted, or put into a folder); then the dock counts as it is.
const TRIES = 12;
let tries = TRIES;
onSwitch(state => {
  on = state;
  missing = null; tries = TRIES; waiting = false;
  applyAll();
});
every(5, () => {
  if (paused()) { applied = settled = bubbleHidden = libraryHidden = false; hiding = []; }
  applyLook();
  if (missing && missing.length && !manager.isEditing() && --tries <= 0) missing = [];
  if (!settled) return applyIcons();
  if (room() === STOCK || dragging()) return;
  const view = dockList();
  if (!view) return;
  if (names(view.model()).join("\n") !== remembered) applyIcons();              // iOS reports only the first change after it has saved
  else setRoom(view);                                   // SpringBoard hands out a new layout now and then
});

applyAll();
