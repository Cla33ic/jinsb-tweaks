// LockLyrics: the lyrics of the playing song on the lock screen, line by line, in time with the music.
// The lyrics come from lrclib.net, and only while "Get lyrics from lrclib.net" is on. They are shown and kept in memory, never saved.

// ---- lyrics: text in, lines out ----

/** "[01:05.50] words" -> [{ at: 65.5, text: "words" }, ...] by time. A line without words is a break. */
function parseLyrics(source) {
  const byTime = new Map(); let shift = 0;
  for (const raw of String(source || "").split(/\r\n|\r|\n/)) {
    const offset = /^\s*\[offset:\s*([+-]?\d+)\s*\]/i.exec(raw);
    if (offset) { shift = Number(offset[1]) / 1000; continue; }               // a plus means: show the words sooner
    const times = []; let rest = raw.trim(), tag;
    while ((tag = /^\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]\s*/.exec(rest))) {
      times.push(Number(tag[1]) * 60 + Number(tag[2]) + (tag[3] ? Number(tag[3]) / 10 ** tag[3].length : 0));
      rest = rest.slice(tag[0].length);
    }
    const text = rest.replace(/<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/g, "").replace(/\s+/g, " ").trim().slice(0, 300);
    // Two texts for one moment are the words and their translation: the words come first.
    for (const at of times) if (!byTime.get(at)) byTime.set(at, text);
  }
  const lines = [...byTime].map(([at, text]) => ({ at: Math.max(0, at - shift), text })).sort((a, b) => a.at - b.at);
  return lines.some(line => line.text) ? lines.slice(0, 2000) : [];
}

/** The number of the line being sung at a moment of the song; -1 before the first one. */
function lineAt(lines, song) {
  let low = 0, high = lines.length;
  while (low < high) { const middle = (low + high) >> 1; if (lines[middle].at <= song) low = middle + 1; else high = middle; }
  return low - 1;
}

// ---- the song: what to ask for, and whether the answer is the same song ----

const EXTRAS = /\b(official|video|audio|lyrics?|visuali[sz]er|music video|hd|hq|4k|m\/?v|remaster(ed)?|explicit|feat|ft|featuring|with|from)\b/i;
const VERSIONS = ["live", "remix", "cover", "acoustic", "karaoke", "instrumental", "sped up", "slowed", "nightcore", "demo", "unplugged"];

/** Text as it is compared: no accents, no signs, small letters. A name of signs alone, as the band "!!!", stays as it is. */
function plain(text) {
  const small = String(text || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").normalize("NFKC").toLowerCase().trim();
  return small.replace(/&/g, " and ").replace(/['’`]/g, "").replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim() || small;
}

const versionsIn = title => { const words = ` ${plain(title)} `; return VERSIONS.filter(version => words.includes(` ${version} `)).join(); };

/** The artist alone. Spotify adds a note after a bullet: "The Band • Video Available", perhaps in the phone's language. */
const cleanArtist = artist => String(artist || "").replace(/(\S)\s+•\s.*$/s, "$1").replace(/\s+-\s+topic$/i, "").replace(/\s*vevo$/i, "").trim() || String(artist || "").trim();

/** "The Band - Song (Official Video) [HD]" -> "Song". What names another version, like (Live), stays. */
function cleanTitle(title, artist) {
  const drop = part => (EXTRAS.test(part) && !versionsIn(part) ? " " : part);
  let text = String(title || "").replace(/\([^()]*\)|\[[^\[\]]*\]|【[^【】]*】/g, drop).replace(/\s+[-–|]\s+[^-–|]*$/, drop)
    .replace(/\s(feat|ft|featuring)\.?\s.*$/i, "").replace(/\s+/g, " ").trim();
  const split = /^(.+?)\s+[-–]\s+(.+)$/.exec(text);
  if (split && plain(split[1]) === plain(cleanArtist(artist))) text = split[2];
  return text || String(title || "").trim();
}

const artistsOf = artist => cleanArtist(artist).split(/\s*(?:,|;|&|\/|\+|\bfeat\b\.?|\bft\b\.?|\bfeaturing\b|\band\b|\bx\b|\bwith\b)\s*/i).map(plain).filter(Boolean);

/** A title as it is compared: "Salt & Snow", "Salt and Snow" and "Salt / Snow" are one. "And Snow" is not "Snow". */
const titleKey = (title, artist) => plain(cleanTitle(title, artist)).replace(/(\S) (?:and|und) (?=\S)/g, "$1 ");

/** The title itself, without leaving out an "and". */
const isVeryTitle = (song, record) => plain(cleanTitle(song.title, song.artist)) === plain(cleanTitle(record.trackName, record.artistName));

/** Some records carry the number of the track: "13 - Salt & Snow", "01. Salt". */
const withoutNumber = title => String(title || "").replace(/^\s*(?:\d{1,2}\s*[-–]|0\d\.)\s+(?=\S)/, "");

function isSameTitle(song, record) {
  const key = titleKey(song.title, song.artist);
  return versionsIn(song.title) === versionsIn(record.trackName) && [...new Set([record.trackName, withoutNumber(record.trackName)])].some(title => titleKey(title, record.artistName) === key);
}

function isSameArtist(song, record) {
  const theirs = artistsOf(record.artistName);
  return plain(cleanArtist(song.artist)) === plain(cleanArtist(record.artistName)) || artistsOf(song.artist).some(name => theirs.includes(name));
}

/** 3 -> "3.0 s longer" */
const apartInWords = off => `${Math.abs(off).toFixed(1)} s ${off > 0 ? "longer" : "shorter"}`;

/** The song's real length. With crossfade the next song begins before this one has ended, and Spotify reports the length without that end. */
const fullLength = song => song.length + (song.crossfade || 0);

const secondsApart = (song, record) => Math.abs(Number(record.duration) - fullLength(song));

/** LRCLIB's records more than 2 s apart are often timed differently. With crossfade the reported length counts too: not every player or song is cut. */
const isAsLong = (song, record) => secondsApart(song, record) <= 2 || Math.abs(Number(record.duration) - song.length) <= 2;

/** What makes a record of LRCLIB another song than the one that plays; "" if it is the same. Rather no lyrics than the wrong ones. */
function differsIn(song, record) {
  if (!isSameTitle(song, record)) return "title";
  if (!isSameArtist(song, record)) return "artist";
  return isAsLong(song, record) ? "" : "length";
}

/** What a record of a search lacks; "" if its lyrics can be shown. A search tells only whether there are lyrics. */
const lacks = (song, record) => (record ? differsIn(song, record) : "title") || (record.hasSyncedLyrics && Number.isInteger(record.id) ? "" : "times");

/** The best record a search has found: of those that fit, one of the real length before one of the reported length, the very title before "and" for "&", then the closest in length. */
function bestOf(song, records) {
  const isCut = record => secondsApart(song, record) > 2, isOther = record => !isVeryTitle(song, record);
  return records.filter(record => !lacks(song, record)).sort((a, b) => isCut(a) - isCut(b) || isOther(a) - isOther(b) || secondsApart(song, a) - secondsApart(song, b))[0];
}

/**
 * For a song without a usable record of its length: the closest one with times, at most 5 s off, and up to two others to compare it with,
 * those of other lengths first. null if there is none, or if the song is known to be an instrumental.
 */
function nearestOf(song, records) {
  if (records.some(record => record && record.instrumental && !differsIn(song, record))) return null;
  const timed = records.filter(record => lacks(song, record) === "length" && record.hasSyncedLyrics && Number.isInteger(record.id) && record.duration > 0)
    .sort((a, b) => secondsApart(song, a) - secondsApart(song, b));
  const first = timed[0]; if (!first || secondsApart(song, first) > 5) return null;
  const isLikeFirst = record => Math.abs(record.duration - first.duration) <= 1, ids = [first, ...timed.filter(record => !isLikeFirst(record)), ...timed.filter(isLikeFirst)].map(record => record.id);
  return { off: first.duration - fullLength(song), ids: [...new Set(ids)].slice(0, 3) };
}

/**
 * Whether two records of a song have the same times: then its length hardly matters. If they differ, there are several versions of
 * the song. Too few lines in common count as different. Measured with 418 songs: what passes is in time as often as a record of the right length.
 */
function haveSameTimes(one, other) {
  const sung = lines => lines.filter(line => line.text), ours = sung(one), theirs = sung(other), places = new Map(), apart = [];
  for (const line of theirs) { const key = plain(line.text); if (places.has(key)) places.get(key).push(line); else places.set(key, [line]); }
  for (const { at, text } of ours) {
    const there = places.get(plain(text)); if (!there) continue;
    const i = lineAt(there, at), before = i < 0 ? Infinity : at - there[i].at, after = i + 1 < there.length ? there[i + 1].at - at : Infinity;
    apart.push(before <= after ? -before : after);
  }
  if (apart.length < 8 || apart.length < Math.min(ours.length, theirs.length) / 2) return false;
  return Math.abs(apart.sort((a, b) => a - b)[apart.length >> 1]) <= 0.5 && apart.filter(seconds => Math.abs(seconds) > 1).length <= apart.length / 10;
}

const LRCLIB = "https://lrclib.net/api/", SEARCH = LRCLIB + "v2/search?", PASSING = [408, 429, 502, 503, 504, 520, 521, 522, 523, 524];      // PASSING: errors of a busy server, asked again later

const withValues = (address, values) => address + Object.entries(values).filter(([, value]) => value).map(([key, value]) => [key, String(value)])
  .map(([key, value]) => `${key}=${encodeURIComponent(value.toWellFormed ? value.toWellFormed() : value)}`).join("&");

/**
 * What to ask for, in order: title and album as the player names them, which finds the record with the same length; the title cleaned
 * and no album; then a search, which also finds the song under "The Band - Topic" or with one artist of several. The artist is always cleaned.
 * With crossfade these ask for the real length, and two more for the reported one: the search may not hold every record.
 */
function questionsFor(song) {
  if (!plain(song.title) || !plain(song.artist) || !(song.length >= 1 && song.length <= 3600)) return [];
  const title = cleanTitle(song.title, song.artist), artist = cleanArtist(song.artist), duration = Math.min(3600, Math.round(fullLength(song))), cut = Math.round(song.length);
  return [...new Set([
    withValues(LRCLIB + "get?", { track_name: song.title, artist_name: artist, album_name: song.album, duration }),
    withValues(LRCLIB + "get?", { track_name: title, artist_name: artist, duration }),
    withValues(SEARCH, { track_name: title, artist_name: artistsOf(artist)[0] || artist }),
    ...(song.crossfade ? [song.title, title].map(name => withValues(LRCLIB + "get?", { track_name: name, artist_name: artist, duration: cut })) : []),
  ])];
}

// ---- asking: one question at a time, each song once ----

/**
 * Finds the lyrics of one song after the other. load(url, done) calls done({ status, retryAfter, body }), status 0 without an
 * answer, and gives back a function that stops it; later(seconds, run) likewise. found(song, lines) gets [] when there are none.
 * note(words) hears of a record of another length. At most six questions a song, three and three records; with crossfade eight.
 */
function makeFinder({ load, later, now, random, found, note = () => {} }) {
  const known = new Map(), tries = new Map(); let current = null, stop = null, quietUntil = 0;
  const keyOf = song => [song.title, cleanArtist(song.artist), song.album, Math.round(song.length), song.crossfade || 0].join("\n");
  const halt = () => { if (stop) stop(); stop = null; };
  function finish(song, lines) {
    tries.delete(keyOf(song)); known.set(keyOf(song), lines); if (known.size > 30) known.delete(known.keys().next().value);
    found(song, lines);
  }
  /** Three tries a song at most, also when the music is paused or skipped in between; then the song rests for ten minutes. A new try goes on with the question that failed. */
  function begin(song, questions, near) {
    const key = keyOf(song); let past = tries.get(key) || { count: 0, until: 0 };
    if (past.count >= 3 && now() < past.until) return;
    if (past.count >= 3) past = { count: 0, until: 0 };
    const wait = Math.max(past.until, quietUntil) - now();
    if (wait > 0) { stop = later(wait, () => begin(song, questions, near)); return; }
    const count = past.count + 1, rest = seconds => tries.set(key, { count, until: now() + (count < 3 ? seconds : Math.max(600, seconds)) });
    if (tries.size > 100) tries.delete(tries.keys().next().value);
    rest(5); ask(song, questions, rest, near);
  }
  /** near, once a search has found only records of another length: { off, urls, lines }, the seconds the closest one differs, where they are, and its lines. They are asked for last. */
  function ask(song, questions, rest, near) {
    const goOn = (left, nearest) => { stop = later(0.5, () => ask(song, left, rest, nearest)); };      // LRCLIB asks for a short rest between two questions
    stop = load(questions[0], ({ status, retryAfter, body }) => {
      if (song !== current) return;
      stop = null;
      // The search is a beta of LRCLIB. If it is gone or changed, it has found nothing.
      const nothing = status === 404 || (questions[0].startsWith(SEARCH) && status >= 400 && !PASSING.includes(status));
      if (near && near.urls.includes(questions[0]) && (status === 200 || nothing)) {
        const fits = body && !["title", "artist"].includes(differsIn(song, body)) && (near.lines || secondsApart(song, body) <= 5), lines = fits ? parseLyrics(body.syncedLyrics) : [];
        if (!lines.length) { note("not taken: a record could not be used"); return finish(song, []); }
        if (near.lines && !haveSameTimes(near.lines, lines)) { note("not taken: another record of the song does not confirm its times"); return finish(song, []); }
        near.lines = near.lines || lines; if (questions.length > 1) return goOn(questions.slice(1), near);
        note(`taken, although it is ${apartInWords(near.off)}`); return finish(song, near.lines);
      }
      if (status === 200 || nothing) {
        // An exact question may bring "Salt & Snow" for "Salt / Snow": then the search looks for a better one first.
        const same = status === 200 && body && !differsIn(song, body) && (isVeryTitle(song, body) || /\/get\/\d+$/.test(questions[0])), lines = same ? parseLyrics(body.syncedLyrics) : [];
        if (lines.length || (same && body.instrumental)) return finish(song, body.instrumental ? [] : lines);
        if (Array.isArray(body)) {
          const best = bestOf(song, body); if (best) return goOn([`${LRCLIB}get/${best.id}`, ...questions.slice(1)]);
          const { off, ids } = nearestOf(song, body) || {};
          if (ids) { note(`the closest record with times is ${apartInWords(off)}; others to compare it with: ${ids.length - 1}`); near = { off, urls: ids.map(id => `${LRCLIB}get/${id}`) }; return goOn([...questions.slice(1), ...near.urls], near); }
        }
        return questions.length > 1 ? goOn(questions.slice(1), near) : finish(song, []);
      }
      if (status >= 400 && status < 500 && !PASSING.includes(status)) {
        if (near && !near.urls.includes(questions[0])) return goOn(questions.slice(1), near);
        if (near) note("not taken: a record could not be used");
        return finish(song, []);
      }
      const seconds = retryAfter > 0 ? retryAfter * (1 + 0.3 * random()) : 30;
      if (status === 429 || status === 503) quietUntil = now() + seconds;
      rest(seconds); begin(song, questions, near);
    });
  }
  return {
    want(song) {
      const isSame = current && song && keyOf(current) === keyOf(song); if (isSame && (stop || known.has(keyOf(song)))) return;
      if (!isSame) { halt(); current = song; } if (!song) return;
      const lines = known.get(keyOf(song)); if (lines) return found(song, lines);
      const questions = questionsFor(song); if (questions.length) begin(current, questions); else found(song, []);
    },
    forget() { halt(); current = null; known.clear(); },
  };
}

/** after() with a way to call it off. */
function later(seconds, run) { let on = true; after(seconds, () => { if (on) run(); }); return () => { on = false; }; }

/**
 * Asks lrclib.net. SpringBoard's network session works in the background; here its state is only looked at four times a second,
 * so nothing ever waits. No block can be handed to SpringBoard, so the answer is fetched from the session's cache, which is in
 * memory only. An answer too large for that cache (about 200 KB) counts as none.
 */
function load(url, done) {
  const settings = cls("NSURLSessionConfiguration").ephemeralSessionConfiguration(), cache = cls("NSURLCache").alloc().initWithMemoryCapacity_diskCapacity_directoryURL_(4 << 20, 0, null);
  settings.setHTTPAdditionalHeaders_({ "User-Agent": "LockLyrics/1.0.1 (jinsb tweak)" });
  settings.setTimeoutIntervalForResource_(15); settings.setURLCache_(cache);
  const session = cls("NSURLSession").sessionWithConfiguration_(settings), request = cls("NSURLRequest").requestWithURL_(cls("NSURL").URLWithString_(url));
  const task = session.dataTaskWithRequest_(request);
  let looks = 0;
  task.resume();
  const stop = () => { rest(); session.invalidateAndCancel(); }, rest = every(0.25, () => {
    let answer; try { answer = look(); } catch (error) { log(`asking failed: ${error}`); answer = { status: 0, retryAfter: 0, body: null }; }
    if (answer) { stop(); done(answer); }
  });
  function look() {
    if (task.state() !== 3) return null;                                     // 3: completed
    // Read as plain numbers: JavaScriptCore would stop the main thread for some 40 ms to get to know the class of an error or a response.
    const status = task.valueForKeyPath_("error.code") ? 0 : task.valueForKeyPath_("response.statusCode") || 0, kept = status === 200 ? cache.cachedResponseForRequest_(request) : null;
    if (status === 200 && !kept && ++looks < 4) return null;                 // the cache is filled a moment after the task ends
    const wait = status === 429 || status === 503 ? task.valueForKeyPath_("response.allHeaderFields.Retry-After") : 0, data = kept && kept.data();
    const body = data && data.length() <= 256 * 1024 ? cls("NSJSONSerialization").JSONObjectWithData_options_error_(data, 0, 0) : null;
    return { status, retryAfter: Number(wait) || 0, body };
  }
  return stop;
}

// ---- the player: which song, and where in it ----

/**
 * What iOS knows of the playing song, or null. source is a MRNowPlayingController: it loads in the background and keeps its
 * answer up to date, so nothing waits here. Every value is fetched as a text or a number.
 */
function readSong(source) {
  const response = source.response(), queue = response && response.playbackQueue(), item = queue && queue.contentItemWithOffset_(0), data = item && item.metadata();
  if (!data) return null;
  const text = key => { const v = data.valueForKey_(key); return typeof v === "string" ? v : ""; }, number = key => { const v = Number(data.valueForKey_(key)); return Number.isFinite(v) ? v : 0; };
  const title = text("title"); if (!title) return null;
  return { title, artist: text("trackArtistName"), album: text("albumName"), length: number("duration"), elapsed: number("elapsedTime"), rate: Math.max(0, number("playbackRate")),
    since: number("elapsedTimeTimestamp") };                                 // since: when elapsed was true, in seconds since 2001
}

/** Seconds since 2001, as iOS counts. */
const clock = () => Date.now() / 1000 - 978307200;

/** Seconds as the animations count them: they rest while the phone sleeps. */
const upTime = () => cls("NSProcessInfo").processInfo().systemUptime();

/** Where the song is at a moment. Without a time of its own the last known place counts. */
function placeIn(song, moment) {
  const place = song.elapsed + (song.since > 0 ? Math.max(0, moment - song.since) * song.rate : 0);
  return Math.max(0, song.length > 0 ? Math.min(song.length, place) : place);
}

// ---- end of the parts without a look ----

// ---- the look: one line sung, the next one waiting beneath it ----
// Heights are baselines above the player's top edge, in points, for the normal text size of 26.

const LOOK = { sung: 86, waits: 52, alone: 30, need: 165, small: 0.692, sizes: [[26, 32, 2], [22, 27, 3], [19, 23, 4]], lead: 0.24, move: 0.52, left: 14, tall: 260 };
const BASE = 1000;                                       // second 0 of the song on the lines' own clock: 0 itself means "now" to Core Animation
const RIGHT_TO_LEFT = /^[^\p{L}]*[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}]/u;

/** A text in pieces between which a row may end. Japanese, Chinese and Thai have no spaces: there it is between words. */
function piecesOf(text) {
  if (!/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u.test(text) || typeof Intl === "undefined" || !Intl.Segmenter) return text.split(/(?<= )/);
  const pieces = [];
  for (const { segment } of new Intl.Segmenter(undefined, { granularity: "word" }).segment(text)) {
    const stays = /^[\p{P}\s]+$/u.test(segment) || /^\p{Script=Hiragana}{1,2}$/u.test(segment);      // a sign or a particle belongs to the word before it
    if (pieces.length && stays) pieces[pieces.length - 1] += segment; else pieces.push(segment);
  }
  return pieces;
}

/** The pieces in so many rows, as even as they can be; null if a row would be too wide. */
function rowsOf(pieces, widths, count, most) {
  const sum = (from, to) => { let all = 0; for (let i = from; i < to; i++) all += widths[i]; return all; };
  let best = null;
  const split = (from, left, rows, widest) => {
    if (best && widest >= best.widest) return;
    if (left === 1) { const last = sum(from, pieces.length); if (last <= most) { const all = Math.max(widest, last); if (!best || all < best.widest) best = { widest: all, rows: [...rows, [from, pieces.length]] }; } return; }
    for (let to = from + 1; to <= pieces.length - left + 1; to++) { const width = sum(from, to); if (width > most) break; split(to, left - 1, [...rows, [from, to]], Math.max(widest, width)); }
  };
  if (pieces.length >= count) split(0, count, [], 0);
  return best && best.rows.map(([from, to]) => pieces.slice(from, to).join("").trim());
}

/** Size, spacing and rows of a line. widthOf(text) is its width at size 1; most is the room in points at the normal size. */
function layOut(text, widthOf, most) {
  const pieces = piecesOf(text).slice(0, 60), widths = pieces.map(widthOf);
  for (const [size, gap, upTo] of LOOK.sizes) for (let count = 1; count <= upTo; count++) { const rows = rowsOf(pieces, widths, count, most / size); if (rows) return { size, gap, rows }; }
  const [size, gap] = LOOK.sizes[LOOK.sizes.length - 1], rows = [""];       // far too long, or one endless word: filled up row by row, and drawn narrower
  pieces.forEach((piece, i) => { if (rows.length < 4 && widthOf(rows[rows.length - 1] + piece) > most / size && rows[rows.length - 1]) rows.push(""); rows[rows.length - 1] += piece; });
  return { size, gap, rows: rows.map(row => row.trim()) };
}

/**
 * When each line comes, is sung and goes, in seconds of the song. A line waits from the moment the one before it is sung. It
 * goes when the next one is sung, at a break, or after 6 seconds if the next one is more than 8 seconds away.
 */
function timesOf(lines) {
  const sung = lines.map((line, i) => ({ ...line, next: lines[i + 1] })).filter(line => line.text);
  return sung.map((line, i) => {
    const before = sung[i - 1], after = sung[i + 1], gap = after ? after.at - line.at : Infinity, pause = line.next && !line.next.text ? line.next.at : Infinity;
    const quick = d => Math.min(1, Math.max(0.05, d / 2 / LOOK.move)), pace = before ? quick(line.at - before.at) : 1, pace2 = quick(gap);
    const grows = Math.max(0, line.at - LOOK.lead * pace), comes = before ? Math.max(0, before.at - LOOK.lead * pace) + 0.18 * pace : -BASE / 2;
    const rest = Math.min(pause, gap > 8 ? line.at + 6 : Infinity), goes = after ? Math.max(0, after.at - LOOK.lead * pace2) : Infinity, fades = rest < goes;
    return { text: line.text, comes, come: comes + 0.32 * pace, grows: grows + 0.12 * pace, grown: grows + LOOK.move * pace, goes: fades ? rest : goes, gone: fades ? rest + 0.6 : goes + 0.16 * pace2, fades };
  });
}

// ---- the lock screen ----

/** What the tweak asks of iOS's own, undocumented classes; + is a method of the class itself. A version of iOS may lack some of it, so it is checked once at the start. */
const ASKED = {
  SBLockScreenManager: ["+sharedInstance", "coverSheetViewController", "isLockScreenVisible"],
  CSCoverSheetViewController: ["mainPageContentViewController", "backgroundContentViewController", "backlightLuminance", "complicationContainerViewController", "complicationContainerUsesBottomPosition",
    "_addBackgroundContentViewControllerForAction:", "_removeBackgroundContentViewController"],
  CSMainPageContentViewController: ["combinedListViewController"], CSCombinedListViewController: ["supplementaryItemManager"], CSListItemManager: ["nowPlayingItem"], CSListItem: ["contentHost"],
  CSWidgetGridViewController: ["isEmpty", "view"], CSProminentTimeView: ["window"], SBFLockScreenDateView: ["customSubtitleView", "inlineComplicationView"], NCNotificationListCell: ["window"], AXSettings: ["+sharedInstance", "reduceMotionEnabled"], CAFilter: ["+filterWithType:", "setName:"], MRDestination: ["+localDestination"],
  MRNowPlayingControllerConfiguration: ["initWithDestination:", "setRequestPlaybackQueue:"], MRNowPlayingController: ["initWithConfiguration:", "beginLoadingUpdates", "endLoadingUpdates", "response"],
  MRNowPlayingPlayerResponse: ["playbackQueue"], MRPlaybackQueue: ["contentItemWithOffset:"], MRContentItem: ["metadata"],
  MRContentItemMetadata: ["title", "trackArtistName", "albumName", "duration", "elapsedTime", "elapsedTimeTimestamp", "playbackRate"],
};

/** Everything of a list like ASKED that this iOS lacks, at once: otherwise each new attempt would show only the next missing name. */
function missing(asked) {
  const has = (kind, method) => method[0] === "+" ? kind.respondsToSelector_(method.slice(1)) : kind.instancesRespondToSelector_(method);
  return Object.entries(asked).flatMap(([name, methods]) => { const kind = cls(name); return kind ? methods.filter(method => !has(kind, method)).map(method => `${name} ${method}`) : [name]; });
}

/** iOS's controller of the lock screen; null for a moment after a respring. */
function coverSheet() { const manager = cls("SBLockScreenManager").sharedInstance(); return manager && manager.coverSheetViewController(); }

/** What the lyrics can do without: if iOS refuses it, only that is gone, and the log says so once. */
const without = new Set();
function optional(what, part, otherwise) {
  try { return part(); } catch (error) { if (!without.has(what)) { without.add(what); log(`goes on without ${what}: ${error}`); } return otherwise; }
}

/**
 * The player on the lock screen: { cell, dark }, or a text that says why there is none. iOS draws it as a Live Activity in a cell of the notification list. None
 * while the large cover is open: that one lies behind the list as the lock screen's "background content".
 */
const AWAY = "the lock screen is not in view"; let cell = null, covered = false;       // covered: by the hooks at the end, for an iOS that cannot be asked
function findPlayer() {
  const sheet = coverSheet();
  if (!sheet || !optional("the check for the lock screen", () => cls("SBLockScreenManager").sharedInstance().isLockScreenVisible(), true)) return AWAY;
  if (optional("the check for the large cover", () => sheet.backgroundContentViewController(), covered)) return "the large cover is open";
  // Each step may be empty for a moment; the log names the one that is.
  const page = sheet.mainPageContentViewController(), list = page && page.combinedListViewController(), items = list && list.supplementaryItemManager(); if (!items) return "the lock screen has no list yet";
  const item = items.nowPlayingItem(); if (!item) return "no player on the lock screen";
  const host = item.contentHost(), content = host && host.view(); if (!content || !content.window()) return "the player is not drawn yet";
  if (!cell || !content.isDescendantOfView_(cell)) {
    const kind = cls("NCNotificationListCell"); cell = content.superview();
    for (let i = 0; cell && !cell.isKindOfClass_(kind); i++) cell = i < 12 ? cell.superview() : null;
  }
  return cell ? { cell, dark: content.traitCollection().userInterfaceStyle() === 2 } : "the player's place was not found";
}

/** The lines above the player. Every line is given to iOS with its whole course in time, so while the song runs it ends by itself, whatever becomes of this script. */
function makeShow() {
  const fonts = new Map(), plainFont = size => { if (!fonts.has(size)) { if (fonts.size > 20) fonts.clear(); fonts.set(size, cls("UIFont").systemFontOfSize_weight_(size, 0.4)); } return fonts.get(size); }, easing = (a, b, c, d) => cls("CAMediaTimingFunction").functionWithControlPoints____(a, b, c, d);
  const out = easing(0, 0, 0.58, 1), move = easing(0.32, 0.72, 0, 1), even = easing(0.42, 0, 0.58, 1), widths = new Map(), shown = new Map();
  let stage = null, reel = null, host = null, times = [], width = 0, k = 1, lift = 0, dark = null, calm = false, alone = false, visible = false;

  const styled = (text, size) => cls("NSAttributedString").alloc().initWithString_attributes_(text, { NSFont: plainFont(size) });
  const widthOf = text => { let w = widths.get(text); if (w === undefined) { if (widths.size > 3000) widths.clear(); w = styled(text, 100).size()[0] / 100; widths.set(text, w); } return w; };
  const color = () => cls("UIColor").colorWithRed_green_blue_alpha_(...(dark ? [1, 1, 1] : [54 / 255, 70 / 255, 77 / 255]), 1);

  /** One property's course: [[second of the song, value, curve to get there], ...]. */
  function course(layer, key, steps) {
    const begin = steps[0][0], span = Math.max(0.01, steps[steps.length - 1][0] - begin), a = cls("CAKeyframeAnimation").animationWithKeyPath_(key);
    a.setValuesForKeysWithDictionary_({ values: steps.map(s => s[1]), keyTimes: steps.map(s => (s[0] - begin) / span), timingFunctions: steps.slice(1).map(s => s[2] || even), beginTime: BASE + begin, duration: span, removedOnCompletion: false });
    layer.addAnimation_forKey_(a, key);
  }

  /** The rows of a line with everything that must be measured: half the work of a line, done in a turn of its own. */
  function measured(text) {
    const { size, gap, rows } = layOut(text, widthOf, (width - 2 * LOOK.left - 1) / k), rtl = RIGHT_TO_LEFT.test(text);
    return { size, gap, rtl, rows: rows.map(row => ({ row, wide: Math.min(width - 2 * LOOK.left, widthOf(row) * size * k + 4),
      ink: rtl ? 0 : styled(row, size * k).boundingRectWithSize_options_context_([10000, 1000], 8, null)[0] })) };       // 8: the ink itself, without the space before the first letter
  }

  function put(number) {
    const t = times[number], { size, gap, rows, rtl } = t.measured, tall = LOOK.tall * k, high = (rtl && size === 26 ? 36 : gap) * k;
    const font = plainFont(size * k), first = tall - LOOK.sung * k - (rows.length - 1) * high, line = cls("UIView").call("new"), x = rtl ? width - LOOK.left : LOOK.left;
    // The line turns and grows around the place where its first row begins; the rows hang on it.
    line.setFrame_([x, first, 0, 0]); line.setAlpha_(0);
    rows.forEach(({ row, wide, ink }, i) => {
      const label = cls("UILabel").call("new"), up = font.ascender(), box = font.lineHeight();
      label.setFont_(font); label.setText_(row); label.setTextColor_(color()); label.setTextAlignment_(rtl ? 2 : 0); label.setAdjustsFontSizeToFitWidth_(true); label.setMinimumScaleFactor_(0.5);
      label.setFrame_([rtl ? -wide : -ink, i * high - up, wide, box]); shade(label); line.addSubview_(label);
    });
    shown.set(number, line); reel.addSubview_(line);                         // known before anything can fail, so that it is always taken away again
    // Alone, a line is not seen waiting: it comes in its own place.
    const layer = line.layer(), wait = alone ? 8 * k : (LOOK.sung - LOOK.waits) * k + (rows.length - 1) * high - (rows.length > 3 ? 12 * k : 0), dim = alone ? 0 : 0.8, small = alone ? 0.96 : LOOK.small;
    const grows = Math.max(t.come, t.grows), goes = Math.max(t.grown, t.goes), gone = goes + (t.gone - t.goes);
    if (calm) {                                                              // Reduce Motion: nothing travels or grows, the line fades out below and in above
      const half = Math.min(0.125, (t.grown - grows) / 2), there = grows + half, leaves = Math.max(there + half, goes);
      course(layer, "opacity", [[t.comes, 0], [t.come, dim], [grows, dim], [there, 0], [there + half, 1], [leaves, 1], [leaves + 2 * half, 0]]);
      course(layer, "transform.scale", [[t.comes, small], [there, small], [there + 0.001, 1], [gone + 1, 1]]);
      course(layer, "transform.translation.y", [[t.comes, wait], [there, wait], [there + 0.001, 0], [gone + 1, 0]]);
    } else {
      course(layer, "opacity", [[t.comes, 0], [t.come, dim, move], [grows, dim], [t.grown, 1, move], [goes, 1], [gone, 0, t.fades ? even : out]]);
      course(layer, "transform.scale", [[t.comes, small], [grows, small], [t.grown, 1, move], [gone + 1, 1]]);
      course(layer, "transform.translation.y", [[t.comes, wait + 8 * k], [t.come, wait, move], [grows, wait], [t.grown, 0, move], [goes, 0], [gone, t.fades ? 0 : -10 * k, out]]);
      if (!t.fades) {
        optional("the blur", () => {
          const blur = cls("CAFilter").filterWithType_("gaussianBlur"); blur.setName_("blur"); blur.setValue_forKey_(0, "inputRadius"); layer.setFilters_([blur]);
          course(layer, "filters.blur.inputRadius", [[t.comes, 0], [goes, 0], [gone, 6, out]]);
        });
      }
    }
  }

  const shade = label => { if (!dark) return; const l = label.layer(); l.setShadowColor_(cls("UIColor").blackColor().CGColor()); l.setShadowOffset_([0, 0.5]); l.setShadowRadius_(1); l.setShadowOpacity_(0.25); };
  const clear = () => { for (const line of shown.values()) line.removeFromSuperview(); shown.clear(); for (const t of times) t.measured = null; };
  const fade = (alpha, seconds) => { const a = cls("CABasicAnimation").animationWithKeyPath_("opacity"), now = stage.layer().presentationLayer(); a.setFromValue_(now ? now.opacity() : stage.alpha()); a.setDuration_(seconds); stage.setAlpha_(alpha); stage.layer().addAnimation_forKey_(a, "fade"); };

  return {
    isVisible: () => visible,
    /** On this player, with this size and height, and with the next line or without it. Everything is made anew only if one of them has changed. */
    attach(player, size, height, single) {
      const wide = player.cell.bounds()[2];
      if (!stage) {
        stage = cls("UIView").call("new"); reel = cls("UIView").call("new"); whenGone(stage, "removeFromSuperview", 0);
        stage.setUserInteractionEnabled_(false); stage.setAccessibilityElementsHidden_(true); stage.setAccessibilityIdentifier_("LockLyrics"); stage.setAlpha_(0); stage.addSubview_(reel);
      }
      const still = optional("Reduce Motion", () => !!cls("AXSettings").sharedInstance().reduceMotionEnabled(), false), other = k !== size / 26 || width !== wide || dark !== player.dark || calm !== still || alone !== single;
      if (other && visible) { const change = cls("CATransition").animation(); change.setType_("fade"); change.setDuration_(0.3); stage.layer().addAnimation_forKey_(change, "change"); }
      if (other) { clear(); calm = still; alone = single; k = size / 26; width = wide; dark = player.dark; }
      if (!host || !host.isEqual_(player.cell) || !stage.superview()) { host = player.cell; host.addSubview_(stage); }
      if (other || lift !== height) { lift = height; stage.setFrame_([0, (alone ? LOOK.sung - LOOK.alone : 0) * k - LOOK.tall * k - lift, width, LOOK.tall * k]); reel.setFrame_([0, 0, width, LOOK.tall * k]); }
      return other;
    },
    setLines(lines) { clear(); times = timesOf(lines); },
    /** Has iOS load the fonts of other scripts in the background: the first Japanese line would hold the main thread for 0.2 s. */
    prepare(lines) { const other = lines.map(line => line.text).filter(text => /[^\u0000-\u024f\u2000-\u206f]/.test(text)).join(" ").slice(0, 600); if (other) styled(other, 26).performSelectorInBackground_withObject_("size", null); return !!other; },
    /** Sets the lines' clock: this second of the song is now, and it runs this fast. One message, so that it is never half set. */
    setClock(song, rate) { const clock = reel.layer(), now = clock.superlayer().convertTime_fromLayer_(upTime(), null); clock.setValuesForKeysWithDictionary_({ beginTime: now, timeOffset: BASE + song, speed: rate }); },
    /** Takes away the lines that are over, and does one step for the earliest missing one of the next half minute. Says whether another step should follow soon. */
    fill(song) {
      for (const [number, line] of [...shown]) if (times[number].gone < song - 1 || times[number].comes > song + 60) { shown.delete(number); line.removeFromSuperview(); }
      const i = times.findIndex((t, n) => t.gone > song && t.comes < song + 30 && !shown.has(n)); if (i < 0) return false;
      if (!times[i].measured) { times[i].measured = measured(times[i].text); return true; }
      put(i); return shown.size < 2;                                         // the sung line and the next one at once, the others with the next looks
    },
    show(seconds) { if (visible || !stage) return; visible = true; fade(1, seconds); },
    hide(seconds) { if (!visible) return; visible = false; fade(0, seconds); },
    /** Fades out, then lets go of the player. */
    leave(seconds) { if (!host) return; this.hide(seconds); const was = host; after(seconds + 0.05, () => { if (!visible && host === was) this.remove(); }); },
    remove() { visible = false; if (!host && !shown.size) return; host = null; width = 0; stage.removeFromSuperview(); stage.setAlpha_(0); clear(); },      // width 0: everything is set anew next time
  };
}

// ---- the display ----

/** "Keep the screen on": for how many seconds after the last touch or wake. "Apple's default" is not among them. */
const KEEP = { "30 seconds": 30, "60 seconds": 60, "While lyrics play": 600 };

/** What only that setting asks of iOS. All of it is needed: without one of them the time could not be counted, or would not end where it must. */
const KEEP_ASKED = {
  CSAction: ["+actionWithType:"], CSCoverSheetViewController: ["handleAction:fromSender:", "backlightLuminance"], SBLockScreenManager: ["isUILocked"], SpringBoard: ["idleTimerGlobalCoordinator", "idleTimerGlobalStateMonitor"],
  SBIdleTimerGlobalCoordinator: ["idleTimer", "idleTimerDidResetForUserAttention:"], SBBacklightIdleTimer: ["descriptor"], SBIdleTimerDescriptor: ["totalInterval"],
  SBIdleTimerGlobalStateMonitor: ["isBatterySaverModeActive", "isThermalBlocked", "isFaceDownOnTable"], SBPocketStateMonitor: ["+sharedInstance", "pocketState"],
};

/**
 * Keeps the display on by asking iOS, once a second, to start the lock screen's time again, as its own wallpapers do. Nothing is switched off and nothing has to
 * be taken back: whenever the requests end, for whatever reason, iOS's time runs out. With "Apple's default" nothing at all is asked of iOS.
 */
function makeKeeper() {
  let usable = null, touched = null, keeps = false, turn = false, echoes = 0, fresh = false, logged = 0;       // touched: null until the next look sets it
  const say = what => { if (logged++ < 60) log(what); };
  const stop = why => { if (keeps) { keeps = false; say(`no longer keeps the screen on: ${why}`); } };

  /** Only for a real touch or button iOS calls this method; for a request like ours it calls another one. */
  function prepare() {
    const names = missing(KEEP_ASKED); if (names.length) { log(`cannot keep the screen on, this iOS lacks: ${names.join(", ")}`); return false; }
    return hook("SBIdleTimerGlobalCoordinator", "idleTimerDidResetForUserAttention:", (self, orig, timer) => { touched = null; return orig(timer); });
  }

  function keep(choice) {
    const sheet = coverSheet(), board = cls("UIApplication").sharedApplication(), states = board.idleTimerGlobalStateMonitor(), times = board.idleTimerGlobalCoordinator(), pockets = cls("SBPocketStateMonitor").sharedInstance();
    if (!sheet || !states || !times || !pockets) return stop("iOS is not ready");
    if (sheet.backlightLuminance() !== 2) return stop("the display is off or dimmed");       // a request would light it up again
    if (!cls("SBLockScreenManager").sharedInstance().isUILocked()) return stop("the iPhone is unlocked");
    if (states.isBatterySaverModeActive()) return stop("Low Power Mode is on");
    if (states.isThermalBlocked()) return stop("the iPhone is too hot");
    const pocket = Number(pockets.pocketState());                            // 1: in a pocket, 2: face down, 3: face down on a table
    if (pocket === 1) return stop("the iPhone is in a pocket");
    if (pocket === 2 || pocket === 3 || states.isFaceDownOnTable()) return stop("the iPhone is face down");
    const timer = times.idleTimer(), setting = timer && timer.respondsToSelector_("descriptor") ? timer.descriptor() : null, own = setting ? Number(setting.totalInterval()) : Infinity;
    if (!(own > 0 && own < 3600)) return stop("iOS keeps it on by itself");
    // After the last request iOS's own time still runs: it is part of the seconds chosen.
    const since = upTime() - touched; if (since + own > KEEP[choice]) return stop(`${Math.round(since)} s since the last touch or wake, iOS's own ${Math.round(own)} s follow`);
    // A touch after every single request, ten times in a row: then iOS takes the requests for touches, and the time would never end.
    echoes = fresh ? echoes + 1 : 0; fresh = false; if (echoes > 10) return stop("every request is followed by a touch");
    if (!keeps) { keeps = true; say(`keeps the screen on, "${choice}"; iOS's own time is ${Math.round(own)} s, pocket state ${pocket}`); }
    turn = false; sheet.handleAction_fromSender_(cls("CSAction").actionWithType_(3), sheet);       // 3: start the lock screen's time again
  }

  return {
    /** The display is off or dimmed: the time will count from about when it lights up. */
    slept() { touched = null; echoes = 0; },
    /** With every look of the tweak: why the display need not stay on, or "". */
    look(why) {
      const choice = pref("awake"); if (!KEEP[choice]) return stop("the setting was changed");
      if (usable === false) return;
      try {
        if (usable === null) usable = prepare(); if (!usable) return;
        if (touched === null) { touched = upTime() - 1; fresh = true; }      // 1: since the look before, so rather too early than too late
        if (why) return stop(why);
        if (echoes > 10 || keeps && (turn = !turn)) return;                  // a request with every second look
        keep(choice);
      } catch (error) { usable = keeps = false; log(`cannot keep the screen on: ${error}`); }
    },
  };
}

// ---- the tweak ----

const show = makeShow(), keeper = makeKeeper(), sameSong = (a, b) => !!a && !!b && a.title === b.title && cleanArtist(a.artist) === cleanArtist(b.artist) && Math.abs(a.length - b.length) < 1;
let source = null, loading = false, looked = 0, song = null, asked = false, told = null, lines = [], laid = false, alone = false, filling = false, ready = 0, moving = 0, ticks = null, complaint = "", stand = "", songs = 0, placed = false, place = { top: 0, clockEnd: 0, at: 0 }, answered = false, soon = false, shownAt = 0; const everyday = new Set();

/**
 * Writes to jinsb's log where the tweak stands, each time that changes. What comes with every unlock is written only once: the log
 * keeps 400 lines. Never a title, a name or a line of a song: people post their logs.
 */
function tell(now, usual) { if (now === stand || everyday.has(now)) return false; if (usual) everyday.add(now); stand = now; log(now); return true; }

/** { album: true, time: false } -> "album: yes, time: no" */
const yesNo = has => Object.entries(has).map(([key, value]) => `${key}: ${value ? "yes" : "no"}`).join(", ");

/** What a question to LRCLIB is, in words for the log. */
function kindOf(url) {
  if (url.startsWith(SEARCH)) return "the search";
  if (/\/get\/\d+$/.test(url)) return "a record by its number";
  return (url.includes("&album_name=") ? "the song with its album" : "the song without its album") + (song && song.crossfade ? `, ${/duration=(\d+)/.exec(url)[1]} s long` : "");
}

/** Of the records that fail only by their length, how far the closest one is, for the log; one with synced lyrics if there is any. */
function closest(song, records) {
  const near = records.filter(record => lacks(song, record) === "length" && Number.isFinite(Number(record.duration)))
    .sort((a, b) => !!b.hasSyncedLyrics - !!a.hasSyncedLyrics || secondsApart(song, a) - secondsApart(song, b))[0];
  return near ? `, the closest ${apartInWords(near.duration - fullLength(song))}${near.hasSyncedLyrics ? "" : ", without times"}` : "";
}

/** What an answer is worth, in words for the log. */
function worthOf(body) {
  if (!Array.isArray(body)) { const other = differsIn(song, body); return other && other !== "length" ? `another ${other}` : `the same song${other && " in another length"}, ${yesNo({ "lyrics with times": body.syncedLyrics })}`; }
  const counts = {}; for (const record of body) { const lack = lacks(song, record); if (lack) counts[lack] = (counts[lack] || 0) + 1; }
  const why = Object.entries(counts).map(([lack, count]) => `, ${count} ${lack === "times" ? "without times" : "with another " + lack}${lack === "length" ? closest(song, body) : ""}`).join("");
  return `${body.length} records${why}; ${bestOf(song, body) ? "one" : "none"} taken`;
}

/** load(), with what was asked and answered in the log. */
function loadAndTell(url, done) {
  const since = Date.now(), kind = kindOf(url); log(`asked lrclib.net: ${kind}`);
  return load(url, answer => {
    const { status, body } = answer, what = body ? "; " + worthOf(body) : status === 200 ? "; the answer could not be read" : "";
    log(`lrclib.net, ${kind}: ${status ? "status " + status : "no answer"} after ${((Date.now() - since) / 1000).toFixed(1)} s${what}`); done(answer);
  });
}

const finder = makeFinder({ load: loadAndTell, later, now: () => Date.now() / 1000, random: Math.random, note: log, found(for_, all) {
  if (!sameSong(for_, song) || for_.crossfade !== song.crossfade) return;
  answered = true; lines = all; laid = false; log(`lyrics: ${lines.length ? lines.length + " lines" : questionsFor(for_).length ? "none for this song" : "not asked for, the artist or a usable length is missing"}`);
  if (lines.length) ready = upTime() + (show.prepare(lines) ? 0.7 : 0.3);      // until then the last song's lines fade out
} });

/** Runs a part of the tweak. If it fails, the lyrics go away: a line must never stay behind. */
function guarded(part) { try { part(); } catch (error) { soon = false; if (complaint !== String(error)) { log(complaint = String(error)); stand = ""; } try { show.remove(); } catch (e) { /* nothing is left to take away */ } } }

const inWindow = view => view.convertRect_toView_(view.bounds(), null);

/** A view and every view around it, up to its window. */
function withAround(view) { const all = []; for (let v = view; v; v = v.superview()) all.push(v); return all; }

const isHidden = around => around.some(view => view.isHidden()), isFaded = around => around.some(view => view.alpha() < 0.05);

/**
 * Where the texts, pictures and colored areas in a view end, in the window; an empty frame around them does not count, nor does what begins below
 * the player's top. A picture or an area that reaches past it is an effect for the whole screen, no clock.
 */
function visibleEnd(view, top, left = { views: 60 }) {
  if (left.views-- <= 0 || view.isHidden() || view.alpha() < 0.05) return 0;
  const parts = view.subviews(), [, y, , height] = inWindow(view); let end = 0;
  if (view.isKindOfClass_(cls("UILabel"))) { if (view.text() && y < top) end = y + (height + Math.min(height, view.sizeThatFits_([view.bounds()[2], 10000])[1])) / 2; }      // a label's text stands in its middle
  else {
    const layer = view.layer(), drawn = layer.sublayers(), color = view.backgroundColor();
    if (layer.contents() || (drawn ? drawn.length : 0) > parts.length || color && color.alphaComponent() > 0.05) end = y + height <= top ? y + height : 0;
  }
  return parts.reduce((lowest, part) => Math.max(lowest, visibleEnd(part, top, left)), end);
}

/**
 * Where the clock and the widgets beneath it end, in the window: { end, by, skipped }, the last two in words for the log. The clock's view ends 29 points below
 * its digits. What another tweak has hidden takes no room, but what it shows in its place does. iOS itself hides nothing there: it fades
 * the clock while notifications pass over it, and that room stays the clock's.
 */
let clockView = null, searched = 0;
function topEnd(top) {
  const skipped = [], ends = [];
  optional("the place of the widgets", () => {
    const sheet = coverSheet(), grid = sheet.complicationContainerViewController(); if (!grid || grid.isEmpty() || optional("the check for widgets at the bottom", () => sheet.complicationContainerUsesBottomPosition(), false)) return;
    const view = grid.view(), [, y, , height] = inWindow(view);
    if (y >= top) skipped.push("widgets below the top of the player"); else if (isHidden(withAround(view))) skipped.push("hidden widgets"); else ends.push([y + height, "based on the widgets"]);
  });
  optional("the place of the clock", () => {
    if ((!clockView || !clockView.window()) && Date.now() > searched + 5000) { searched = Date.now(); clockView = views("CSProminentTimeView").find(v => v.window()) || null; }
    if (!clockView) return;
    // Other tweaks add their clock to the view that holds iOS's own. What else is in there can be iOS's too: a subtitle or a widget beside the date.
    const around = withAround(clockView), [, y, , height] = inWindow(clockView), other = optional("the check for another tweak's clock", () => {
      const kind = cls("SBFLockScreenDateView"), place = kind && around.find(view => view.isKindOfClass_(kind)); if (!place || isHidden(withAround(place))) return 0;
      const own = [clockView, place.customSubtitleView(), place.inlineComplicationView()].filter(Boolean);
      return place.subviews().filter(view => !own.some(part => part.isDescendantOfView_(view))).reduce((lowest, view) => Math.max(lowest, visibleEnd(view, top)), 0);
    }, 0);
    if (other) ends.push([other, "based on another tweak's view"]);
    if (isHidden(around) || other && isFaded(around)) skipped.push("a hidden clock"); else ends.push([y + height - 29, "based on the clock"]);
  });
  const [end, by] = ends.filter(([end]) => end).sort(([a], [b]) => b - a)[0] || [200, "nothing found; based on the clock's usual position"];
  return { end, by, skipped };
}

const option = (key, usual, low, high) => { const set = pref(key), v = Number(set); return set !== null && Number.isFinite(v) ? Math.min(high, Math.max(low, v)) : usual; };

const delay = () => option("later", 0, -5, 5);

/** Why the display need not stay on, or "": while the lyrics of playing music are shown, and for 10 seconds without them where the next ones may follow. */
function whyRest() {
  if (!song || !song.rate) return "no music is playing";
  if (show.isVisible()) { shownAt = upTime(); return ""; }
  return soon && upTime() - shownAt < 10 ? "" : "no lyrics are shown";
}

function tick() {
  soon = false;
  if (!pref("lrclib")) { tell("waiting: \"Get lyrics from lrclib.net\" is off"); return stopAll(); }
  const late = Date.now() - looked > 3000; looked = Date.now();
  const sheet = coverSheet(); if (!sheet) return show.remove();
  if (optional("the check for the dimmed display", () => sheet.backlightLuminance(), 2) !== 2) { tell("waiting: the display is off or dimmed", true); told = null; keeper.slept(); return show.remove(); }      // 0: off, 1: dimmed, as always-on
  if (!source) {
    const wishes = cls("MRNowPlayingControllerConfiguration").alloc().initWithDestination_(cls("MRDestination").localDestination()); wishes.setRequestPlaybackQueue_(true);
    source = cls("MRNowPlayingController").alloc().initWithConfiguration_(wishes); whenGone(source, "endLoadingUpdates", 0);
  }
  if (!loading || late) { if (loading) source.endLoadingUpdates(); source.beginLoadingUpdates(); loading = true; return; }      // after a long pause SpringBoard may have ended it by itself
  const player = findPlayer(); if (typeof player === "string") { tell("waiting: " + player, player === AWAY); return show.leave(0.15); }
  const now = readSong(source), moment = clock(); if (now) now.crossfade = option("crossfade", 0, 0, 12);
  const isSame = sameSong(now, song), isReset = isSame && now.crossfade !== song.crossfade;
  if (!isSame || isReset) { show.leave(0.2); lines = []; told = null; song = now; asked = false; soon = true; finder.want(null); if (isReset) log(`crossfade is now ${now.crossfade} s: the song is looked up again`); else tellSong(now); return; }
  song = now;
  // Starting a question takes the main thread some 40 ms: it comes a look later, when the last song's lines have faded and the song was not skipped again.
  if (!asked) { asked = soon = true; answered = false; finder.want(song); return; }
  if (!lines.length) { soon = !answered; if (!answered) finder.want(song); return tell("waiting: no lyrics yet, or none for this song"); }
  // iOS moves the player up for notifications. The lyrics give way at once, but come back only when two looks, not too close and not too far apart, have found everything in the same place.
  const top = inWindow(player.cell)[1], { end: clockEnd, ...how } = topEnd(top), age = looked - place.at, rests = age >= 120 && age < 1500 && Math.abs(place.top - top) < 1 && Math.abs(place.clockEnd - clockEnd) < 1;
  if (age >= 120 || age < 0) place = { top, clockEnd, at: looked };           // below 0: the phone's clock was set back
  soon = true;
  const up = upTime(); if (up < ready || up < moving) return;
  const size = option("size", 26, 20, 34), space = top - clockEnd - 24 - LOOK.need * size / 26;
  if (space < (alone ? 12 : 0)) alone = true; else if (rests) alone = false;      // too little room for two lines; 12: it does not change to and fro
  const room = space + (alone ? (LOOK.sung - LOOK.alone) * size / 26 : 0); if (room < 0) { soon = false; tellRoom("waiting: too little room below the clock", top, clockEnd, how); return show.hide(0.15); }
  if (!show.isVisible() && !rests) return;
  if (!laid) { show.setLines(lines); laid = true; }
  // A pause is noticed up to half a second late: that is no jump.
  const at = placeIn(song, moment), jumped = told && Math.abs(placeIn(told, up) - at) > (told.rate === song.rate ? 0.25 : 1), sung = at - delay();
  if (jumped && show.isVisible()) { show.hide(0.12); told = null; moving = up + 0.13; after(0.15, () => guarded(tick)); return; }
  const fresh = show.attach(player, size, Math.min(room, option("height", 0, 0, 200)), alone);
  if (fresh || !told || jumped || told.rate !== song.rate) { show.setClock(sung, song.rate); told = { elapsed: at, since: up, rate: song.rate, length: song.length }; }
  if (!filling) { filling = true; after(0.02, fill); }
  show.show(0.3); tellRoom(`lyrics shown${alone ? ", one line only" : ""}, music ${song.rate ? "playing" : "paused"}`, top, clockEnd, how);
  if (!placed) { placed = true; after(1, () => optional("the log of the place", () => tellPlace(player.cell, room))); }      // once the lines have faded in
}

/** tell(), followed by where the player and the clock are, as the room for the lyrics depends on them: that at most 40 times, for the log's sake. */
let roomsTold = 0;
function tellRoom(now, top, clockEnd, { by, skipped }) { if (tell(now) && roomsTold++ < 40) log(`the player begins at ${Math.round(top)}, the clock and widgets end at ${Math.round(clockEnd)} (${by}${skipped.length ? `; ignored: ${skipped.join(", ")}` : ""})`); }

/** Which of its details iOS has of a new song. */
function tellSong(now) {
  if (!now) return tell("waiting: iOS names no song");
  tell(`song ${++songs} found, ${now.rate ? "playing" : "paused"}, ${Math.round(now.length)} s long; ${yesNo({ artist: now.artist, album: now.album, time: now.since > 0, "artist shortened": cleanArtist(now.artist) !== now.artist.trim() })}${now.crossfade ? `; crossfade ${now.crossfade} s` : ""}`);
}

/**
 * Where the lines stand, and which views around them would cut off what lies outside. Read as plain numbers, as in load().
 * 0 is the player's cell itself, 1 the view around it, and so on.
 */
function tellPlace(cell, room) {
  const cuts = [], at = key => cell.valueForKeyPath_(key);
  for (let i = 0, path = ""; i < 20; i++, path += "superview.") {
    const clips = at(path + "clipsToBounds"); if (clips === null || clips === undefined) break;
    if (Number(clips) || Number(at(path + "layer.mask.opacity"))) cuts.push(`${i} (${Math.round(Number(at(path + "layer.bounds.size.height")))} high)`);
  }
  log(`the player is ${Math.round(inWindow(cell)[2])} wide; ${Math.round(room)} to spare; views that cut: ${cuts.join(", ") || "none"}`);
}

/** Small steps with a rest between them: together they would hold SpringBoard's main thread for longer than a frame. */
function fill() { filling = false; guarded(() => { if (told && show.fill(placeIn(told, upTime()) - delay())) { filling = true; after(0.02, fill); } }); }


function stopAll() { finder.forget(); song = told = null; lines = []; if (loading) { loading = false; source.endLoadingUpdates(); } show.remove(); }

function begin() { if (!ticks) ticks = every(0.5, () => { guarded(tick); keeper.look(whyRest()); }); guarded(tick); }

// The large cover has no lyrics: they go as it opens, not at the next look, and come back once it has closed.
hook("CSCoverSheetViewController", "_addBackgroundContentViewControllerForAction:", (self, orig, action) => { covered = true; guarded(() => { if (show.isVisible()) show.leave(0.15); moving = upTime() + 0.6; }); return orig(action); });
hook("CSCoverSheetViewController", "_removeBackgroundContentViewController", (self, orig) => { covered = false; moving = upTime() + 0.08; for (const wait of [0.1, 0.3]) after(wait, () => guarded(tick)); return orig(); });
optional("the check for missing names", () => { const names = missing(ASKED); log(names.length ? `this iOS lacks: ${names.join(", ")}` : "names of iOS checked, none is missing"); });
onPrefs(() => guarded(() => { told = null; tick(); }));
onSwitch(on => { filling = false; if (on) begin(); else { if (ticks) ticks(); ticks = null; guarded(stopAll); keeper.look("the tweak is off"); } });
begin();
