// LockCanvas: the Canvas video of the playing Spotify song, silent and looping, as the lock screen's wallpaper, and if wanted as the home screen's.
// Spotify keeps those videos on the iPhone, and its database says which one belongs to a song. Both are only read; nothing is sent, saved or changed.
// In every doubtful case nothing is shown: a wrong video is worse than none.

const SPOTIFY = "com.spotify.client", FILMS = "/Library/Caches/Canvases", USERS = "/Library/Application Support/PersistentCache/Users", DATABASE = "primary.ldb";
const files = () => cls("NSFileManager").defaultManager(), upTime = () => Number(cls("NSProcessInfo").processInfo().systemUptime()), namesIn = folder => files().contentsOfDirectoryAtPath_error_(folder, 0) || [];

// ---- bytes: LevelDB's files, read as files ----

/**
 * A piece of data as a text with one sign per byte. The quick way is only for jinsb's engine that lives in SpringBoard, the one with newClass: the older one
 * ends a text at a zero, and it would ask an NSString that is not finished yet for its length, which ends SpringBoard. There the bytes come as Base64.
 */
const LIVES_THERE = typeof newClass === "function";
function bytesOf(data) {
  const text = LIVES_THERE ? String(cls("NSString").alloc().initWithData_encoding_(data, 5)) : fromBase64(String(data.base64EncodedStringWithOptions_(0)));      // 5: Latin-1
  if (text.length !== Number(data.length())) throw new Error("a file came over incomplete"); return text;
}
const SIGNS = new Uint8Array(128); [..."ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"].forEach((sign, i) => { SIGNS[sign.charCodeAt(0)] = i; });
function fromBase64(text) {
  const end = text.indexOf("="), long = end < 0 ? text.length : end, out = new Uint8Array(Math.floor(long * 3 / 4)); let kept = 0, bits = 0, n = 0;
  for (let i = 0; i < long; i++) { kept = (kept << 6 | SIGNS[text.charCodeAt(i)]) & 0xffffff; bits += 6; if (bits >= 8) { bits -= 8; out[n++] = kept >> bits & 255; } }
  return textOf(out);
}
function textOf(bytes) { const parts = []; for (let i = 0; i < bytes.length; i += 4096) parts.push(String.fromCharCode.apply(null, bytes.subarray(i, i + 4096))); return parts.join(""); }

/** A number of a fixed length, lowest byte first. */
function fixed(text, at, count) { let value = 0; for (let i = count - 1; i >= 0; i--) value = value * 256 + text.charCodeAt(at + i); return value; }
/** A number in groups of seven bits; place.at moves past it. */
function varint(text, place) {
  let value = 0, unit = 1, byte;
  do { if (place.at >= text.length) throw new Error("a number is cut off"); byte = text.charCodeAt(place.at++); value += (byte & 127) * unit; unit *= 128; } while (byte > 127);
  return value;
}

/** A text with its length before it. */
function sized(text, place) { const size = varint(text, place); return text.slice(place.at, place.at += size); }
/** Where a block of a table lies. */
const spot = (text, place) => ({ from: varint(text, place), size: varint(text, place) });

/** Undoes Snappy, the packing of LevelDB's blocks. */
function unpack(text) {
  const place = { at: 0 }, out = new Uint8Array(varint(text, place)); let n = 0;
  while (place.at < text.length) {
    const tag = text.charCodeAt(place.at++), kind = tag & 3; let length = (tag >> 2) + 1, back;
    if (kind === 0) {                                                          // bytes as they are
      if (length > 60) { const more = length - 60; length = fixed(text, place.at, more) + 1; place.at += more; }
      if (place.at + length > text.length || n + length > out.length) throw new Error("a packed block is damaged");
      for (let i = 0; i < length; i++) out[n++] = text.charCodeAt(place.at++);
      continue;
    }
    if (kind === 1) { length = (tag >> 2 & 7) + 4; back = (tag >> 5) * 256 + text.charCodeAt(place.at++); } else { const size = kind === 2 ? 2 : 4; back = fixed(text, place.at, size); place.at += size; }
    if (!(back > 0 && back <= n) || n + length > out.length) throw new Error("a packed block is damaged");
    for (let i = 0; i < length; i++, n++) out[n] = out[n - back];              // the copy may overlap itself
  }
  if (n !== out.length) throw new Error("a packed block is damaged"); return textOf(out);
}

/** The entries of a block, in order: each(key, value), until each returns false. A key repeats only what differs from the one before. */
function eachEntry(block, each) {
  const end = block.length - 4 - 4 * fixed(block, block.length - 4, 4), place = { at: 0 }; let key = ""; if (!(end >= 0)) throw new Error("a block is damaged");
  while (place.at < end) {
    const same = varint(block, place), more = varint(block, place), size = varint(block, place);
    key = key.slice(0, same) + block.slice(place.at, place.at += more); if (each(key, block.slice(place.at, place.at += size)) === false) return;
  }
}
/** An inner key: the key itself, its number in the order of writing, and whether it was written (1) or deleted (0). */
const innerKey = text => { const cut = text.length - 8; return { key: text.slice(0, cut), order: fixed(text, cut + 1, 7), put: text.charCodeAt(cut) === 1 }; };

/** Opens a file, lets part(read) read pieces as read(from, count), and closes it. undefined: there is no such file, as LevelDB removes its files while it works. */
function reading(path, part) {
  const handle = cls("NSFileHandle").fileHandleForReadingAtPath_(path); if (!handle) return undefined;
  try { return part((from, count) => { handle.seekToFileOffset_(from); return handle.readDataOfLength_(count); }, Number(handle.seekToEndOfFile())); } finally { handle.closeFile(); }
}
function blockAt(read, from, size) {
  const raw = bytesOf(read(from, size + 1)), kind = raw.charCodeAt(size); if (raw.length !== size + 1 || kind > 1) throw new Error("a block of an unknown kind");
  return kind ? unpack(raw.slice(0, size)) : raw.slice(0, size);
}

/** What a table holds: { first, blocks: [{ last, from, size }] }; null while LevelDB still writes it. A finished table never changes. */
const END_OF_TABLE = "\x57\xfb\x80\x8b\x24\x75\x47\xdb";
function openTable(path) {
  return reading(path, (read, size) => {
    if (size < 48) return null; const foot = bytesOf(read(size - 48, 48)); if (foot.slice(40) !== END_OF_TABLE) return null;
    const place = { at: 0 }, blocks = []; let first = null; spot(foot, place); const index = spot(foot, place);      // the first one is not needed
    eachEntry(blockAt(read, index.from, index.size), (key, value) => { blocks.push({ last: innerKey(key).key, ...spot(value, { at: 0 }) }); });
    if (blocks.length) eachEntry(blockAt(read, blocks[0].from, blocks[0].size), key => { first = innerKey(key).key; return false; });
    return { first, blocks };
  });
}

// ---- work in small steps, so that SpringBoard never waits for longer than a frame ----

let jobs = [], working = false, round = 0, longest = 0;
function work(mine) {
  if (mine !== round) return; const start = Date.now(); while (jobs.length && Date.now() - start < 5) { const job = jobs.shift(); try { job(); } catch (error) { complain("reading Spotify's files", error); } }
  longest = Math.max(longest, Date.now() - start); working = jobs.length > 0; if (working) after(0.02, () => work(mine));
}
function wake() { if (!working && jobs.length) { working = true; const mine = round; after(0.02, () => work(mine)); } }
/** Forgets all work. jinsb drops the timers of a tweak that is switched off, so nothing may wait for one of them. */
function dropWork() { jobs = []; working = false; round++; }
const doFirst = list => { jobs = list.concat(jobs); wake(); }, doLast = list => { jobs = jobs.concat(list); wake(); };

// ---- which video belongs to a song ----

const TRACK = "spotify:track:", SONG = new RegExp(TRACK + "[A-Za-z0-9]{22}"), VIDEO = /(?<![0-9a-f])[0-9a-f]{32}(?![0-9a-f])/g, NAMED_VIDEO = /(?<![0-9a-f])([0-9a-f]{32})\.cnvs\.mp4/g, FILE = /-video-([0-9a-f]{32})\.cnvs\.mp4$/;

/** The videos on the iPhone: Map { identifier: file name }. */
let stored = new Map();
function lookAtVideos(home) { stored = new Map(); for (const name of namesIn(home + FILMS)) { const found = FILE.exec(name); if (found) stored.set(found[1], name); } }

/**
 * One Spotify user's database. A record that names a song in its key and a video in its value is what is wanted. How such a key looks is not
 * written down here: it is learned from the records that name a video on this iPhone. So a new format leads to no video, never to a wrong one.
 */
function makeDatabase(folder) {
  const tables = new Map(), journals = new Map(), forms = new Map();           // forms: what stands around the song in a key -> the songs seen with it
  const SPLIT = "\u0000\u0000song\u0000\u0000";
  /** Looks at one entry, and keeps it in records if its key names a song and nothing newer is there. others may be anything that looks like a video's identifier: they count only if such a video is there. */
  function take(records, { key, order, put }, value) {
    const found = SONG.exec(key); if (!found) return; const old = records.get(key); if (old && old.order > order) return;
    const named = new Set(), others = new Set(); if (put) { for (const match of value.matchAll(NAMED_VIDEO)) named.add(match[1]); for (const id of value.match(VIDEO) || []) if (!named.has(id)) others.add(id); }
    if (named.size || [...others].some(id => stored.has(id))) { const form = key.slice(0, found.index) + SPLIT + key.slice(found.index + found[0].length); if (!forms.has(form)) forms.set(form, new Set()); const seen = forms.get(form); if (seen.size < 3) seen.add(found[0]); }
    records.set(key, { order, put, named, others });
  }
  function list() {
    const all = { ldb: [], log: [] }; for (const name of namesIn(folder)) { const found = /^(\d+)\.(ldb|log)$/.exec(name); if (found) all[found[2]].push({ number: Number(found[1]), path: `${folder}/${name}` }); }
    for (const part of Object.values(all)) part.sort((a, b) => b.number - a.number);
    for (const [known, now] of [[tables, all.ldb], [journals, all.log]]) { const there = new Set(now.map(file => file.path)); for (const path of known.keys()) if (!there.has(path)) known.delete(path); }
    return all;
  }
  function tableAt(path) { if (!tables.has(path)) { const table = openTable(path); if (!table) return table; tables.set(path, table); } return tables.get(path); }
  /** false: the table is gone. */
  function readBlock(records, path, block) { return reading(path, read => { eachEntry(blockAt(read, block.from, block.size), (key, value) => { take(records, innerKey(key), value); }); return true; }) === true; }

  /**
   * The journals hold what is newest. Only what was added since the last look is read, in LevelDB's pages of 32 KB. incomplete() is called if a journal is gone,
   * damaged, or only half written at its end: then something newer may be missing.
   */
  const PAGE = 32768;
  function readJournals(logs, incomplete) {
    return logs.map(({ path }) => () => {
      if (!journals.has(path)) journals.set(path, { at: 0, open: "", records: new Map() }); const journal = journals.get(path);
      const page = () => {
        const from = journal.at, room = PAGE - from % PAGE, piece = reading(path, (read, size) => size > from ? bytesOf(read(from, Math.min(room, size - from))) : ""); if (piece === undefined) return incomplete();
        let at = 0;
        while (at + 7 <= piece.length) {
          const size = fixed(piece, at + 4, 2), kind = piece.charCodeAt(at + 6); if (!kind || at + 7 + size > piece.length) break;
          const part = piece.slice(at + 7, at += 7 + size); journal.at = from + at; journal.open = kind < 3 ? part : journal.open + part;       // 1: whole, 2: begins, 3: goes on, 4: ends
          if (kind === 1 || kind === 4) { const batch = journal.open; journal.open = ""; takeBatch(journal.records, batch); }
        }
        if (room - at < 7 && piece.length === room) { journal.at = from + room; at = room; }      // the rest of a page is too short for an entry
        if (journal.at > from) return doFirst([step]); if (journal.open || /[^\0]/.test(piece.slice(at))) incomplete();      // zeros: room that nothing was written to yet
      };
      const step = () => { if (journals.get(path) !== journal) return; try { page(); } catch (error) { journals.delete(path); incomplete(); complain("reading Spotify's newest records", error); } };      // the next look reads it from its beginning
      step();
    });
  }
  function takeBatch(records, batch) {
    const place = { at: 12 }; let order = fixed(batch, 0, 7);
    for (let left = fixed(batch, 8, 4); left > 0; left--, order++) {
      const put = batch.charCodeAt(place.at++) === 1, key = sized(batch, place); take(records, { key, order, put }, put ? sized(batch, place) : "");
    }
  }

  /** Turns a step into a job that cannot stop the others. failed() is called if it throws or returns false. */
  const careful = (what, failed) => step => () => { try { if (step() === false) failed(); } catch (error) { failed(); complain(what, error); } };

  const SAMPLES = 60, MOST = 600, sampled = new Map();                            // sampled: path -> where the blocks begin that learning has read
  let learning = false, settled = false, sure = false, pause = 2, rested = 0, videosThen = new Set();
  /**
   * Learns the forms. A table is sorted by key, and its list of blocks names a key for each: all with the same text before the song are one group. Which table is
   * newest says nothing. Of each group blocks are read, spread over all of it, until three songs with a video have shown its form. Groups without videos exist, so
   * there is an end to it; the next time goes on with other blocks. Blocks outside all groups are tried too, as few songs may lie within one block.
   * Thousands of keys have something of their own before the song, such as an identifier; such a text ends hardly any block. A rare kind of record looks the same,
   * so their blocks are all read too, but last: with what the other groups leave of a round's MOST blocks.
   * settled: all tables have been looked at once. Before that no answer counts, as an outdated record could be the only one known. Then news() is called.
   */
  function learn(news) {
    if (learning) return; const { ldb, log: logs } = list(), groups = new Map(), began = upTime(), formsThen = forms.size, ELSEWHERE = null; let whole = true, read = 0, kinds = 0; const ends = new Map(), rare = [];
    if ([...stored.keys()].some(id => !videosThen.has(id))) sampled.clear(); videosThen = new Set(stored.keys()); for (const path of sampled.keys()) if (!tables.has(path)) sampled.delete(path);
    const carefully = careful("learning from Spotify's records", () => { whole = false; }), isRead = (path, block) => sampled.has(path) && sampled.get(path).has(block.from);
    const add = (head, path, block) => { if (!groups.has(head)) groups.set(head, []); groups.get(head).push({ path, block }); };
    const headOf = key => { const at = key.indexOf(TRACK); return at < 0 ? ELSEWHERE : key.slice(0, at); };
    const sort = ({ path }) => carefully(() => {
      const table = tableAt(path); if (table === undefined) return false; if (!table || table.first === null) return true;
      doFirst([carefully(() => { let before = headOf(table.first); for (const block of table.blocks) { const head = headOf(block.last); ends.set(head, (ends.get(head) || 0) + 1); if (!isRead(path, block)) { add(head, path, block); if (before !== head) add(before, path, block); } before = head; } })]); return true;
    });
    const sample = ({ path, block }) => carefully(() => { if (isRead(path, block)) return true; if (!readBlock(new Map(), path, block)) return false; if (!sampled.has(path)) sampled.set(path, new Set()); sampled.get(path).add(block.from); return true; });
    const knownHeads = () => { const heads = new Set(); for (const [form, songs] of forms) if (songs.size > 2) heads.add(form.slice(0, form.indexOf(SPLIT))); if (heads.size) heads.add(ELSEWHERE); return heads; };
    const setRareApart = () => {
      const listed = new Set(); for (const [head, places] of groups) if (head !== ELSEWHERE) { if (ends.get(head) > 2) { kinds++; continue; } groups.delete(head); for (const place of places) if (!listed.has(place.block)) { listed.add(place.block); rare.push(place); } }
    };
    const turn = number => () => {
      const heads = knownHeads(), steps = []; if (!number) setRareApart();
      for (const [head, places] of groups) {
        const at = Math.floor(number * Math.max(1, places.length / SAMPLES)); if (at >= places.length || heads.has(head)) groups.delete(head); else if (read < MOST) { read++; steps.push(sample(places[at])); }
      }
      if (!steps.length) while (rare.length && read < MOST && steps.length < 20) { read++; steps.push(sample(rare.pop())); }
      if (steps.length) { doFirst([...steps, safeTurn(number + 1)]); return; }
      const first = whole && !settled; settled = settled || whole; sure = whole && heads.size > 0 && read < MOST && !rare.length; rested = upTime();
      log(`learned in ${(rested - began).toFixed(1)} s: ${forms.size} kind(s) of records name a video, ${kinds} kind(s) name a song, ${rare.length} block(s) with rare ones left; ${read} blocks of ${tables.size} of ${ldb.length} tables; longest step ${longest} ms${sure ? "" : "; will be repeated"}`);
      learning = false; if (first || forms.size > formsThen) carefully(news)();
    };
    /** Whatever goes wrong, learning has an end, and can be done again. */
    const safeTurn = number => () => { try { turn(number)(); } catch (error) { learning = false; rested = upTime(); complain("learning from Spotify's records", error); } };
    const steps = [...readJournals(logs, () => {}), ...ldb.map(sort), safeTurn(0)]; learning = true; doFirst(steps);         // what a journal lacks is asked again for each song
  }
  /** Learns again if the last time was not good enough: after 2 seconds, then 4, 8, up to 10 minutes. */
  function again(news) { if (learning || sure || upTime() - rested < pause) return; pause = Math.min(600, pause * 2); learn(news); }

  /**
   * then({ live, deleted, films, whole }) with every record of the song: films are all the videos they name. whole is false if a file was gone or could
   * not be read: then a newer record may be missing, and an outdated one must not count.
   */
  function find(song, then, repeated = false) {
    let whole = true, keys = []; const safely = careful("reading Spotify's records", () => { whole = false; }), { ldb, log: logs } = list(), records = new Map();
    const look = () => {
      keys = [...forms.keys()].map(form => form.replace(SPLIT, () => song)); const steps = []; for (const { path } of ldb) steps.push(safely(() => {
        const table = tableAt(path); if (table === undefined) return false; if (!table || table.first === null) return true; const need = new Set(), { blocks } = table;
        for (const key of keys) {
          if (key < table.first) continue; let low = 0, high = blocks.length; while (low < high) { const middle = (low + high) >> 1; if (blocks[middle].last < key) low = middle + 1; else high = middle; }
          if (low < blocks.length) need.add(low); while (low + 1 < blocks.length && blocks[low].last === key) need.add(++low);       // versions of one key may go on in the next block
        }
        doFirst([...need].map(i => safely(() => readBlock(records, path, blocks[i])))); return true;
      }));
      doFirst([...steps, answer]);
    };
    const answer = () => {
      if (forms.size > keys.length) { if (!repeated) { find(song, then, true); return; } whole = false; }      // a form was learned meanwhile: the tables before it were not asked for it
      const films = new Set(); let live = 0, deleted = 0;
      for (const key of keys) {
        let newest = records.get(key); for (const journal of journals.values()) { const one = journal.records.get(key); if (one && !(newest && newest.order > one.order)) newest = one; }
        if (!newest) continue; if (!newest.put) { deleted++; continue; } live++; for (const id of newest.named) films.add(id); for (const id of newest.others) if (stored.has(id)) films.add(id);
      }
      then({ live, deleted, films, whole });
    };
    doFirst([...readJournals(logs, () => { whole = false; }), look]);
  }
  return { learn, again, find, isSettled: () => settled };
}

/** All users' databases. news() is called when a song may now have an answer. look(song, then) gives then({ film, live, deleted, reason }); film is a file name only if all records agree on one video that is there. */
function makeFinder(home, news) {
  const databases = new Map();                                                   // path -> database: one for each user
  /** What is there now: the videos, and the users' databases, as someone may have signed in since. */
  function refresh() {
    lookAtVideos(home); const paths = namesIn(home + USERS).map(user => `${home}${USERS}/${user}/${DATABASE}`).filter(path => files().fileExistsAtPath_(path));
    for (const path of databases.keys()) if (!paths.includes(path)) databases.delete(path);
    for (const path of paths) if (!databases.has(path)) { const database = makeDatabase(path); databases.set(path, database); database.learn(news); }
  }
  function begin() { refresh(); log(`${stored.size} videos on this iPhone, ${databases.size} user folder(s)`); }
  function reasonFor(films, whole, settled) {
    if (!settled) return "still learning how Spotify names its videos"; if (!whole) return "a file is missing or not whole"; if (films.size > 1) return "its records name different videos"; return films.size ? "its video is not on the iPhone" : "no record names a video";
  }
  function look(song, then) {
    const all = [...databases.values()], films = new Set(); let left = all.length, live = 0, deleted = 0, whole = true; if (!left) return then({ film: "", live, deleted, reason: "no database" });
    for (const database of all) database.find(song, one => {
      live += one.live; deleted += one.deleted; whole = whole && one.whole; for (const id of one.films) films.add(id); if (--left) return;
      const settled = all.every(each => each.isSettled()), id = settled && whole && films.size === 1 ? [...films][0] : "", film = stored.get(id) || "";
      for (const each of all) each.again(news); then({ film, id, live, deleted, reason: film ? "" : reasonFor(films, whole, settled) });
    });
  }
  return { begin, look, refresh, pathOf: film => `${home}${FILMS}/${film}` };
}

// ---- iOS: names, and what the lock screen does ----

/** What the tweak asks of iOS's own, undocumented classes; + is a method of the class itself. */
const ASKED = {
  SBLockScreenManager: ["+sharedInstance", "coverSheetViewController", "isLockScreenVisible", "isUILocked"],
  CSCoverSheetViewController: ["coverSheetView", "backgroundContentViewController", "backlightLuminance"], CSCoverSheetView: ["slideableContentView", "wallpaperFloatingLayerContainerView"],
  AVQueuePlayer: ["_setParticipatesInAudioSession:", "setPreventsDisplaySleepDuringVideoPlayback:", "setAllowsExternalPlayback:", "removeAllItems"], LSApplicationProxy: ["+applicationProxyForIdentifier:", "dataContainerURL"],
  MRDestination: ["+localDestination"], MRPlaybackQueueRequest: ["+defaultPlaybackQueueRequest", "setIncludeMetadata:"],
  MRNowPlayingControllerConfiguration: ["initWithDestination:", "setRequestPlaybackQueue:", "setPlaybackQueueRequest:"], MRNowPlayingController: ["initWithConfiguration:", "beginLoadingUpdates", "endLoadingUpdates", "response"],
  MRNowPlayingPlayerResponse: ["playbackQueue"], MRPlaybackQueue: ["contentItemWithOffset:"], MRContentItem: ["metadata"], MRContentItemMetadata: ["contentIdentifier", "playbackRate", "elapsedTime", "elapsedTimeTimestamp"],
};
/** And for the home screen; without these only the lock screen has the video. */
const ASKED_HOME = { SpringBoard: ["isShowingHomescreen"], SBIconController: ["+sharedInstance", "iconManager"], SBHIconManager: ["rootFolderController"] };
/** Everything of such a list that this iOS lacks. */
function missing(asked) {
  const has = (kind, method) => method[0] === "+" ? kind.respondsToSelector_(method.slice(1)) : kind.instancesRespondToSelector_(method);
  return Object.entries(asked).flatMap(([name, methods]) => { const kind = cls(name); return kind ? methods.filter(method => !has(kind, method)).map(method => `${name} ${method}`) : [name]; });
}
const lockScreen = () => cls("SBLockScreenManager").sharedInstance(), coverSheet = () => { const manager = lockScreen(); return manager && manager.coverSheetViewController(); };      // null for a moment after a respring

/** The window with the icons, widgets and dock; the wallpaper has one of its own below it. */
function homeWindow() { const root = cls("SBIconController").sharedInstance().iconManager().rootFolderController(); return (root && root.view().window()) || null; }
/** false in an app and in the app switcher, and while the lock screen or Notification Center covers the icons. */
const homeInView = () => !!cls("UIApplication").sharedApplication().isShowingHomescreen();

// ---- the video behind the clock and the icons ----

const quietly = step => { try { step(); } catch (error) { complain("taking the video away", error); } };
/** One waiting step at a time: a new one, or drop(), cancels the one before. */
function makeWait() { let serial = 0; return { drop: () => { serial++; }, then: (seconds, step) => { const mine = ++serial; after(seconds, () => { if (mine === serial) step(); }); } }; }

/** What holds the video at one place. Both show the same player, so they always show the same moment. */
function makePane(player) {
  const box = cls("UIView").call("new"), shade = cls("UIView").call("new"), layer = cls("AVPlayerLayer").playerLayerWithPlayer_(null), later = makeWait(); let since = 0; whenGone(box, "removeFromSuperview", 0);
  layer.setVideoGravity_("AVLayerVideoGravityResizeAspectFill"); box.layer().addSublayer_(layer); shade.setBackgroundColor_(cls("UIColor").blackColor()); box.addSubview_(shade);
  box.setUserInteractionEnabled_(false); box.setAccessibilityElementsHidden_(true); box.setClipsToBounds_(true);
  box.layer().setZPosition_(-1);      // drawn behind its neighbors wherever it stands: iOS sorts only its own views, which would leave the video over the clock
  const pane = { box, on: false, seen: false };                                  // on: it is in its place; seen: and has a picture
  /** Fades the whole view. iOS's render server does it, also if this script or SpringBoard is busy. */
  pane.fade = (from, to, seconds, wait = 0) => {
    const change = cls("CABasicAnimation").animationWithKeyPath_("opacity"); change.setValuesForKeysWithDictionary_({ fromValue: from, toValue: to, duration: seconds, beginTime: upTime() + wait, fillMode: "both", removedOnCompletion: false });
    box.layer().addAnimation_forKey_(change, "fade");
  };
  pane.unfade = () => box.layer().removeAnimationForKey_("fade");
  pane.setShade = () => shade.setAlpha_(Math.min(60, Math.max(0, Number(pref("shade")))) / 100 || 0);
  pane.enter = host => {
    later.drop(); layer.setPlayer_(null); layer.setPlayer_(player); pane.seen = false; pane.on = true; since = upTime(); const bounds = host.bounds(); for (const part of [box, layer, shade]) part.setFrame_(bounds);
    pane.setShade(); pane.unfade(); box.setHidden_(true); host.insertSubview_atIndex_(box, 0);
  };
  /** Once there is a picture, shows it. Returns "seen" then, "" else, or what went wrong. */
  pane.keep = () => {
    const host = box.superview(); if (!host) return TAKEN; if (!box.isEqual_(host.subviews()[0])) host.sendSubviewToBack_(box); if (pane.seen) return "";
    if (!layer.isReadyForDisplay()) return upTime() - since > 5 ? "no picture after 5 seconds" : "";
    pane.seen = true; box.setHidden_(false); pane.fade(0, 1, FADE); return "seen";
  };
  pane.remove = () => { later.drop(); box.removeFromSuperview(); layer.setPlayer_(null); pane.on = pane.seen = false; pane.unfade(); };      // without the player no picture of an old song can be left
  /** Fades out and goes; if this script ends in between, iOS removes it. */
  pane.leave = () => {
    if (!pane.on) return; if (!pane.seen) return pane.remove(); pane.on = pane.seen = false; pane.fade(1, 0, FADE * 0.7);
    later.then(FADE * 0.7, () => quietly(pane.remove));
  };
  return pane;
}

/**
 * One player for all songs, and a pane for each screen. What takes them away does not depend on this script: iOS is told in advance to remove the panes, stop
 * the player and show the wallpaper's front part again, and each sign of life puts that off by GRACE seconds.
 */
const TAKEN = "iOS has taken it away", GRACE = 3, FADE = 0.3, RUNLOOP = ["kCFRunLoopCommonModes"];
function makeStage() {
  let player = null, panes = null, loop = null, path = "", fronts = [], signed = 0, started = 0, dimmed = 0, moving = false; const later = makeWait();
  const both = () => panes ? Object.values(panes) : [];
  const exits = () => [...both().map(pane => [pane.box, "removeFromSuperview"]), [player, "pause"], ...fronts.map(front => [front, "setHidden:"])];
  function callOff() { for (const [object, method] of exits()) cls("NSObject").cancelPreviousPerformRequestsWithTarget_selector_object_(object, method, null); }
  function renew() { callOff(); for (const [object, method] of exits()) object.performSelector_withObject_afterDelay_inModes_(method, null, GRACE, RUNLOOP); signed = upTime(); }
  function stayAlive() { if (upTime() - signed > 0.7) renew(); }

  function build() {
    player = cls("AVQueuePlayer").call("new"); whenGone(player, "pause", 0);
    player.setMuted_(true); player.call("_setParticipatesInAudioSession:", false); player.setPreventsDisplaySleepDuringVideoPlayback_(false); player.setAllowsExternalPlayback_(false);      // the music must not notice it
    panes = { lock: makePane(player), home: makePane(player) };
  }
  /** The part of the wallpaper that iOS draws over the clock, as a head in a photo: it would cover the video. iOS may make a new one at any time; it is told to show it again before it is hidden. */
  function hideFronts(sheet) {
    const around = sheet.coverSheetView().wallpaperFloatingLayerContainerView(), kind = cls("PBUIPosterFloatingLayerReplica"); if (!around || !kind) return;
    for (const view of around.subviews()) if (view.isKindOfClass_(kind) && !view.isHidden()) { if (!fronts.some(front => front.isEqual_(view))) fronts.push(view); renew(); view.setHidden_(true); }
  }
  /** Shows that part again. From then on it is iOS's alone. */
  function showFronts() { for (const front of fronts) { front.setHidden_(false); cls("NSObject").cancelPreviousPerformRequestsWithTarget_selector_object_(front, "setHidden:", null); } fronts = []; }
  function setShade() { for (const pane of both()) pane.setShade(); }

  function load(file) {
    if (!player) build(); tidy(); path = file; started = upTime();
    loop = cls("AVPlayerLooper").playerLooperWithPlayer_templateItem_(player, cls("AVPlayerItem").playerItemWithURL_(cls("NSURL").fileURLWithPath_(file)));
  }
  /**
   * Called often while the video is wanted. sheet: the lock screen, or null if it shows no video; home: the window of the icons, or null. The video moves only if
   * move is true, else it stands still. Returns { trouble, homeTrouble, seen }: what went wrong, or only behind the icons, and the screens that show it since now.
   */
  function keep(sheet, home, move) {
    const hosts = { lock: sheet && sheet.coverSheetView().slideableContentView(), home }, seen = []; let trouble = "", homeTrouble = "";
    if (dimmed) { dimmed = 0; for (const pane of both()) pane.unfade(); }
    for (const [name, pane] of Object.entries(panes)) if (hosts[name]) { if (!pane.on) { pane.enter(hosts[name]); renew(); } } else if (pane.on) { if (name === "lock") showFronts(); pane.leave(); }
    stayAlive();
    if (move !== moving) { moving = move; if (move) player.play(); else player.pause(); }
    if (Number(loop.status()) === 2) return { trouble: "its file cannot be played", homeTrouble, seen };
    for (const [name, pane] of Object.entries(panes)) if (pane.on) { const news = pane.keep(); if (news === "seen") seen.push(name); else if (name === "home" && news !== TAKEN) homeTrouble = news; else trouble = trouble || news; }
    if (panes.lock.seen) hideFronts(sheet); return { trouble, homeTrouble, seen };
  }
  /** The display dims or goes dark. It may be for a moment only, so the video fades by itself, and false comes back until it has. */
  function dim() { if (!dimmed) { dimmed = upTime(); for (const pane of both()) if (pane.seen) pane.fade(1, 0, FADE, 0.5); stayAlive(); } return upTime() - dimmed > 0.8; }

  /** Everything back as it was. Each step stands for itself, and iOS is told that it need not help only once all of them are done. */
  function tidy() {
    later.drop(); path = ""; dimmed = 0; moving = false; if (!player) return; let trouble = null;
    for (const step of [...fronts.map(front => () => front.setHidden_(false)), ...both().map(pane => pane.remove), () => player.pause(), () => { if (loop) loop.disableLooping(); }, () => player.removeAllItems()]) try { step(); } catch (error) { trouble = trouble || error; }
    if (trouble) throw trouble; callOff(); fronts = []; loop = null;
  }
  const tidyQuietly = () => quietly(tidy);
  /** Fades out, then tidies up; if this script ends in between, iOS does it. */
  function leave() {
    if (!path) return; if (dimmed || !both().some(pane => pane.seen)) return tidy(); path = ""; showFronts(); for (const pane of both()) pane.leave();
    later.then(FADE * 0.7, tidyQuietly);
  }
  const where = () => both().every(pane => !pane.seen) ? "about to start" : `on ${Object.keys(panes).filter(name => panes[name].seen).join(" and ")} screen${moving ? "" : ", standing still"}`;
  return { load, keep, dim, leave, tidy, tidyQuietly, setShade, path: () => path, isStill: () => path !== "" && !moving, state: () => path ? `video ${where()}` : "no video on", age: () => upTime() - started };
}

// ---- the song ----

/** A MRNowPlayingController of our own. It loads in the background and keeps its answer up to date, so nothing waits here. */
function songSource() {
  const request = cls("MRPlaybackQueueRequest").defaultPlaybackQueueRequest(); request.setIncludeMetadata_(true);
  const wishes = cls("MRNowPlayingControllerConfiguration").alloc().initWithDestination_(cls("MRDestination").localDestination()); wishes.setRequestPlaybackQueue_(true); wishes.setPlaybackQueueRequest_(request);
  const made = cls("MRNowPlayingController").alloc().initWithConfiguration_(wishes); whenGone(made, "endLoadingUpdates", 0); return made;
}
/** { id, playing, zero }: the Spotify song, and when it began by the clock of the iPhone; null for anything else. */
function playingSong(source) {
  const answer = source.response(), queue = answer && answer.playbackQueue(), item = queue && queue.contentItemWithOffset_(0), data = item && item.metadata(); if (!data) return null;
  const found = SONG.exec(String(data.contentIdentifier() || "")); if (!found || answer.valueForKeyPath_("playerPath.client.bundleIdentifier") !== SPOTIFY) return null;
  return { id: found[0], playing: Number(data.playbackRate()) > 0, zero: Number(data.valueForKey_("elapsedTimeTimestamp")) - Number(data.valueForKey_("elapsedTime")) };
}

// ---- all together ----

const LOOKS = [0, 0.4, 1, 2.5, 5, 10, 20, 40, 60];                                     // seconds after a song's start: Spotify may write its record and its video only then
let finder = null, source = null, ticks = null, beat = 0, song = null, songs = 0, stand = "", failures = 0, complaint = "", bad = new Map(), homeWorks = false; const stage = makeStage();
function complain(what, error) { const text = `${what}: ${error}`; if (text !== complaint) log(complaint = text); }
function tell(text) { if (text !== stand) log(stand = text); }

/** Looks for the song's video now and a few times later. An answer already given is checked again: the record may have been replaced meanwhile. */
function search(mine) {
  if (song !== mine) return; const chain = mine.chain = {};      // a later search takes over from this one
  finder.refresh(); mine.had = mine.had || new Set(stored.keys());
  finder.look(mine.id, answer => {
    if (song !== mine || mine.chain !== chain) return; const passed = upTime() - mine.seen, film = answer.film, text = `song ${mine.number}: ${film ? "its video is found" : answer.reason}; records: ${answer.live}, deleted: ${answer.deleted}`;
    if (film && !mine.came) { mine.came = true; log(`song ${mine.number}: the video's file ${mine.had.has(answer.id) ? "was there before the song" : `came within ${passed.toFixed(1)} s`}`); }
    if (text !== mine.told) { mine.told = text; log(`${text} (after ${passed.toFixed(1)} s)`); } mine.film = film; guarded(tick);
    const next = film ? [3, 10].find(at => at > passed + 0.5) : LOOKS.find(at => at > passed + 0.2); if (next !== undefined) after(next - passed, () => { if (mine.chain === chain) search(mine); });
  });
}

/** Follows the song. Moves of the music's clock are logged with and without a video, so that the two can be compared: that is how a disturbance by the video would show. */
function follow() {
  const now = playingSong(source); if (!now) { song = null; return; }
  if (!song || song.id !== now.id) {
    song = { ...now, number: ++songs, seen: upTime(), film: "", told: "", had: null, came: false, failures: 0, moves: 0, chain: null, notHome: false }; stage.leave();
    log(`song ${song.number} begins, ${lockScreen().isUILocked() ? "locked" : "unlocked"}${now.playing ? "" : ", paused"}`); search(song); return;
  }
  const moved = now.zero - song.zero, seen = () => `${(upTime() - song.seen).toFixed(1)} s after it began, ${stage.state()}`;
  if (song.playing && now.playing && Math.abs(moved) > 0.25 && song.moves++ < 5) log(`song ${song.number}: the music's clock moved by ${(-moved).toFixed(2)} s, ${seen()}`);
  if (song.playing !== now.playing) log(`song ${song.number}: the music ${now.playing ? "plays" : "paused"}, ${seen()}`); song.playing = now.playing; song.zero = now.zero;
}

/** Why there is no video on any screen; "" if there is one. */
function obstacle() {
  if (!song) return "no Spotify song"; if (!song.playing) return "the music is paused"; if (!song.film) return "this song has no video"; if (song.failures > 2) return "errors";
  const failed = bad.get(song.film); if (failed && (failed.times > 2 || upTime() < failed.until)) return "the video cannot be played"; return cls("NSProcessInfo").processInfo().isLowPowerModeEnabled() ? "Low Power Mode is on" : "";
}
const DIM = "the display is dimmed or off", lockInView = sheet => !!sheet && !!lockScreen().isLockScreenVisible(), isLit = sheet => Number(sheet.backlightLuminance()) === 2;      // 0: off, 1: dimmed
/** Why there is none on the lock screen. */
function lockObstacle(sheet) { if (!lockInView(sheet)) return "the lock screen is not in view"; if (!isLit(sheet)) return DIM; return sheet.backgroundContentViewController() ? "the large cover is open" : ""; }

/**
 * Behind the icons the video stays also while an app or the lock screen covers them, but it stands still then: so nobody sees the wallpaper first when coming
 * back. It moves while the lock screen shows it or the icons are in view.
 */
function tick() {
  if (!finder) return; follow(); const sheet = coverSheet(), none = obstacle(), notLock = none || lockObstacle(sheet);
  if (notLock === DIM) { if (stage.path() && !stage.dim()) return; tell(`waiting: ${DIM}`); if (stage.path()) stage.tidy(); return; }
  const home = !none && homeWorks && !song.notHome && !!pref("home") ? homeWindow() : null; if (notLock && !home) { tell(`waiting: ${notLock}`); stage.leave(); return; }
  const file = finder.pathOf(song.film); if (stage.path() !== file) { stage.load(file); return; }
  const { trouble, homeTrouble, seen } = stage.keep(notLock ? null : sheet, home, !notLock || homeInView()); if (seen.length) tell(`song ${song.number}: ${stage.state()}`);
  if (homeTrouble) { song.notHome = true; log(`song ${song.number}: not on the home screen, ${homeTrouble}`); }
  if (trouble) {
    if (trouble !== TAKEN || stage.age() < 5) { const old = bad.get(song.film); bad.set(song.film, { times: (old ? old.times : 0) + 1, until: upTime() + 5 }); }      // after a rest of this script iOS takes it away rightly
    tell(`song ${song.number}: video off, ${trouble}`); stage.tidy();
  }
}

/** Runs a part of the tweak. If it fails, the video goes, after three failures for the rest of the song: it must not come and go. After thirty the tweak rests until it is switched on again. */
function guarded(part) {
  try { part(); } catch (error) {
    complain("error", error); try { stage.tidy(); } catch (e) { /* iOS takes away what is left */ }
    if (song && ++song.failures === 3) log(`song ${song.number}: no video after three errors`);
    if (++failures === 30) { log("stops after thirty errors; turn the tweak off and on to try again"); stop(); }
  }
}

/** Looks three times a second while a screen with the video can be seen, once a second while the video stands still, else every three seconds. */
function look() {
  beat++; const sheet = coverSheet(), lit = lockInView(sheet) && isLit(sheet);
  if (lit || beat % 10 === 1 || (stage.path() && (!stage.isStill() || beat % 3 === 0 || homeInView()))) tick();
}
function begin() {
  if (ticks) return; failures = 0; const names = missing(ASKED); if (names.length) { log(`no video, this iOS lacks: ${names.join(", ")}`); return; }
  const lacks = missing(ASKED_HOME); homeWorks = !lacks.length; if (!homeWorks) log(`no video on the home screen, this iOS lacks: ${lacks.join(", ")}`);
  const app = cls("LSApplicationProxy").applicationProxyForIdentifier_(SPOTIFY), address = app && app.dataContainerURL(); if (!address) { log("no video: Spotify is not installed"); return; }
  finder = makeFinder(String(address.path()), () => { if (song) search(song); }); finder.begin(); source = songSource(); source.beginLoadingUpdates();
  beat = 0; ticks = every(0.3, () => guarded(look));
}
function stop() {
  if (ticks) ticks(); ticks = null; dropWork(); song = null; stand = ""; bad = new Map(); stored = new Map(); const old = source; source = finder = null;
  stage.tidyQuietly(); if (old) old.endLoadingUpdates();
}

onPrefs(() => guarded(() => { stage.setShade(); tick(); }));
onSwitch(on => { if (on) guarded(begin); else stop(); });
guarded(begin);
