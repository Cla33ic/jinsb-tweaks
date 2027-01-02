// LockLyrics: the lyrics of the playing song in time with the music, line by line on the lock screen or all of them on the whole screen.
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
function lineAt(lines, song, key = "at") {
  let low = 0, high = lines.length;
  while (low < high) { const middle = (low + high) >> 1; if (lines[middle][key] <= song) low = middle + 1; else high = middle; }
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
    /** Whether the song has had its three tries and rests: then no answer is on its way. */
    rests(song) { const past = song && tries.get(keyOf(song)); return !!past && past.count >= 3 && now() < past.until && !stop; },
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
  settings.setHTTPAdditionalHeaders_({ "User-Agent": "LockLyrics/1.2 (jinsb tweak)" });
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

/** A MRNowPlayingController of our own; more adds wishes to what it is asked for. */
function songSource(more) {
  const wishes = cls("MRNowPlayingControllerConfiguration").alloc().initWithDestination_(cls("MRDestination").localDestination()); wishes.setRequestPlaybackQueue_(true); if (more) more(wishes);
  const made = cls("MRNowPlayingController").alloc().initWithConfiguration_(wishes); whenGone(made, "endLoadingUpdates", 0); return made;
}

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

/** Where a text stands and grows from: 0 is the left edge, 0.5 the middle, 1 the right edge. With "Left", a right-to-left text keeps its own side. */
const sideOf = (align, rtl) => (align === "Center" ? 0.5 : align === "Right" || rtl ? 1 : 0);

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
  const [size, gap] = LOOK.sizes[LOOK.sizes.length - 1]; return { size, gap, rows: filledRows(pieces, widthOf, most / size) };
}

/** Far too long, or one endless word: filled up row by row, four at most, and drawn narrower. */
function filledRows(pieces, widthOf, most) {
  const rows = [""]; for (const piece of pieces) { const last = rows[rows.length - 1]; if (rows.length < 4 && last && widthOf(last + piece) > most) rows.push(""); rows[rows.length - 1] += piece; }
  return rows.map(row => row.trim());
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

const fonts = new Map(), widths = new Map(), MOVE = [0.32, 0.72, 0, 1], EVEN = [0.42, 0, 0.58, 1];
/** weight: 0.4 is bold, 0.3 semibold. */
function systemFont(size, weight = 0.4) { const key = `${size} ${weight}`; if (!fonts.has(key)) { if (fonts.size > 20) fonts.clear(); fonts.set(key, cls("UIFont").systemFontOfSize_weight_(size, weight)); } return fonts.get(key); }
const easing = (a, b, c, d) => cls("CAMediaTimingFunction").functionWithControlPoints____(a, b, c, d), styled = (text, size, weight) => cls("NSAttributedString").alloc().initWithString_attributes_(text, { NSFont: systemFont(size, weight) });
const inkOf = string => string.boundingRectWithSize_options_context_([10000, 1000], 8, null)[0];       // 8: the ink itself, without the space before the first letter
function rowLabel(row, font, color, side, frame) {
  const label = cls("UILabel").call("new"); label.setFont_(font); label.setText_(row); label.setTextColor_(color); label.setTextAlignment_(2 * side);
  label.setAdjustsFontSizeToFitWidth_(true); label.setMinimumScaleFactor_(0.5); label.setFrame_(frame); return label;
}
const isCalm = () => optional("Reduce Motion", () => !!cls("AXSettings").sharedInstance().reduceMotionEnabled(), false);
/** How wide a text is at size 1, in the bold letters of the lyrics. */
function widthOf(text) { let w = widths.get(text); if (w === undefined) { if (widths.size > 3000) widths.clear(); w = styled(text, 100).size()[0] / 100; widths.set(text, w); } return w; }

/** The lines above the player. Every line is given to iOS with its whole course in time, so while the song runs it ends by itself, whatever becomes of this script. */
function makeShow() {
  const out = easing(0, 0, 0.58, 1), move = easing(...MOVE), even = easing(...EVEN), shown = new Map();
  let stage = null, reel = null, host = null, times = [], width = 0, k = 1, lift = 0, dark = null, calm = false, alone = false, align = null, visible = false;

  const color = () => cls("UIColor").colorWithRed_green_blue_alpha_(...(dark ? [1, 1, 1] : [54 / 255, 70 / 255, 77 / 255]), 1);

  /** One property's course: [[second of the song, value, curve to get there], ...]. */
  function course(layer, key, steps) {
    const begin = steps[0][0], span = Math.max(0.01, steps[steps.length - 1][0] - begin), a = cls("CAKeyframeAnimation").animationWithKeyPath_(key);
    a.setValuesForKeysWithDictionary_({ values: steps.map(s => s[1]), keyTimes: steps.map(s => (s[0] - begin) / span), timingFunctions: steps.slice(1).map(s => s[2] || even), beginTime: BASE + begin, duration: span, removedOnCompletion: false });
    layer.addAnimation_forKey_(a, key);
  }

  /** The rows of a line with everything that must be measured: half the work of a line, done in a turn of its own. */
  function measured(text) {
    const { size, gap, rows } = layOut(text, widthOf, (width - 2 * LOOK.left - 1) / k), rtl = RIGHT_TO_LEFT.test(text), side = sideOf(align, rtl);
    return { size, gap, rtl, side, rows: rows.map(row => ({ row, wide: Math.min(width - 2 * LOOK.left, widthOf(row) * size * k + 4),
      ink: side ? 0 : inkOf(styled(row, size * k)) })) };
  }

  function put(number) {
    const t = times[number], { size, gap, rows, rtl, side } = t.measured, tall = LOOK.tall * k, high = (rtl && size === 26 ? 36 : gap) * k;
    const font = systemFont(size * k), first = tall - LOOK.sung * k - (rows.length - 1) * high, line = cls("UIView").call("new"), x = LOOK.left + side * (width - 2 * LOOK.left);
    // The line turns and grows around the place where its first row begins; the rows hang on it.
    line.setFrame_([x, first, 0, 0]); line.setAlpha_(0);
    rows.forEach(({ row, wide, ink }, i) => {
      const label = rowLabel(row, font, color(), side, [side ? -side * wide : -ink, i * high - font.ascender(), wide, font.lineHeight()]); shade(label); line.addSubview_(label);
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
      const still = isCalm(), chosen = pref("align"), other = k !== size / 26 || width !== wide || dark !== player.dark || calm !== still || alone !== single || align !== chosen;
      if (other && visible) { const change = cls("CATransition").animation(); change.setType_("fade"); change.setDuration_(0.3); stage.layer().addAnimation_forKey_(change, "change"); }
      if (other) { clear(); calm = still; alone = single; align = chosen; k = size / 26; width = wide; dark = player.dark; }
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

// ---- all lyrics on the whole screen: the page, calculated ----
// Distances in points from baseline to baseline, for the normal text size of 26. A line waits small and is sung large; its rows stay the same.

const PAGE = { small: 22 / 28, high: 34, gap: 44, into: 52, out: 48, pause: 28, left: 28, line: 241, lead: 0.24, move: 0.52, gone: 0.42, soon: 0.6, next: 0.8, still: 0.86 };

/** Size and rows of a line: as large as the sung line can be, rather another row than smaller letters, four rows at most. */
function pageRows(text, widthOf, most) {
  const pieces = piecesOf(text).slice(0, 60), widths = pieces.map(widthOf);
  for (const [sizes, from] of [[[28, 27, 26], 1], [[24, 22, 20], 4]]) for (let count = from; count <= 4; count++) for (const size of sizes) { const rows = rowsOf(pieces, widths, count, most / size); if (rows) return { size, rows }; }
  return { size: 20, rows: filledRows(pieces, widthOf, most / 20) };
}

/**
 * The page of a song: its items from top to bottom, and the states it goes through. An item is a line, or the three dots that count a
 * wait: the one before the first line (item 0) and every wait of 8 seconds or more. Heights count from the last row of the song's head.
 * up is how much lower an item stands while it is the current one, shift how much lower all that follow it stand then.
 */
function pageOf(lines, rowsFor, headRows) {
  const sung = lines.map((line, i) => ({ ...line, next: lines[i + 1] })).filter(line => line.text); if (!sung.length) return { items: [], states: [] };
  const up = PAGE.into - PAGE.gap, dots = { y: PAGE.gap, up, shift: up + PAGE.out, drop: (headRows - 1) * PAGE.high, from: 0, until: sung[0].at }, items = [dots], states = [{ at: -Infinity, item: 0 }];
  let end = 0;
  sung.forEach((line, i) => {
    const { size, rows } = rowsFor(line.text), rtl = RIGHT_TO_LEFT.test(line.text), small = size >= 26 ? 22 / size : PAGE.small, high = PAGE.high * size / 28, y = end + PAGE.gap + (rtl ? 4 : 0), after = sung[i + 1];
    states.push({ at: line.at, item: items.length }); items.push({ text: line.text, at: line.at, size, rows, rtl, small, high, y, up, shift: up + (rows.length - 1) * high * (1 - small) + PAGE.out - PAGE.gap });
    end = y + (rows.length - 1) * high * small;
    const over = line.next && !line.next.text ? line.next.at : !after || after.at - line.at > 14 ? line.at + 6 : Infinity;      // without a word of it, a line counts as sung for 6 seconds
    if (!after) states.push({ at: over, item: items.length - 1, rests: true });
    else if (after.at - over >= 8) { states.push({ at: over, item: items.length }); items.push({ y: end + PAGE.gap, up, shift: PAGE.pause, from: over, until: after.at }); end += PAGE.pause; }
  });
  states.forEach((state, i) => {
    const near = Math.min(i > 1 ? state.at - states[i - 1].at : Infinity, i + 1 < states.length ? states[i + 1].at - state.at : Infinity), pace = Math.min(1, Math.max(0.05, near / 2 / PAGE.move));
    state.begin = state.at - (items[state.item].text && !state.rests ? PAGE.lead * pace : 0); state.end = state.begin + (state.rests ? 1.2 : PAGE.move * pace);
  });
  return { items, states };
}

/** The number of the state at a moment of the song. */
const stateAt = (states, song) => Math.max(0, lineAt(states, song, "begin"));

/** Where the page's head (its last row) stands in a state, from the place of the sung line. */
const headAt = ({ items, states }, state) => { const now = items[states[state].item]; return (now.drop || 0) - now.y - now.up; };

/** How an item looks in a state: { y, s, a }: from the place of the sung line, its size and its strength. */
function lookOf(page, index, state) {
  const now = page.states[state], current = page.items[now.item], item = page.items[index], own = index === now.item, y = headAt(page, state) + item.y + (own ? item.up : index > now.item ? current.shift : 0);
  if (!item.text) return { y, s: 1, a: own ? 1 : 0 };
  return { y, s: own ? 1 : item.small, a: own ? (now.rests ? PAGE.still : 1) : index < now.item ? PAGE.gone : !current.text && index === now.item + 1 ? PAGE.next : PAGE.soon };
}

const smooth = t => { const x = Math.min(1, Math.max(0, t)); return x * x * (3 - 2 * x); };

/** A curve of Core Animation, calculated: how far a movement is after this part of its time. */
function along([a, b, c, d], part) {
  const at = (one, two, t) => 3 * (1 - t) * (1 - t) * t * one + 3 * (1 - t) * t * t * two + t * t * t; let low = 0, high = 1;
  if (part <= 0 || part >= 1) return part <= 0 ? 0 : 1;
  for (let i = 0; i < 20; i++) { const middle = (low + high) / 2; if (at(a, c, middle) < part) low = middle; else high = middle; }
  return at(b, d, low);
}

/** What a course [[moment, look, curve to get there], ...] shows at a moment; t is the strength of each row. */
function seenAt(steps, moment) {
  const i = steps.findIndex(step => step[0] > moment); if (i < 0) return steps[steps.length - 1][1]; if (!i) return steps[0][1];
  const [from, one] = steps[i - 1], [to, two, curve = [0, 0, 1, 1]] = steps[i], f = along(curve, (moment - from) / (to - from)), mix = (a, b) => a + (b - a) * f;
  return { y: mix(one.y, two.y), s: mix(one.s, two.s), a: mix(one.a, two.a), t: one.t.map((t, n) => mix(t, two.t[n])) };
}

// ---- the ground: the colors of the cover, as quiet as an evening ----
// Calculated in OKLab, where equal numbers are equally light to the eye.

const GRID = { wide: 24, tall: 52, cover: 32 }, RAD = Math.PI / 180;
const toLight = v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), toScreen = v => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
/** Red, green and blue from 0 to 255 -> [lightness, a, b] */
function labOf([red, green, blue]) {
  const r = toLight(red / 255), g = toLight(green / 255), b = toLight(blue / 255);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function colorOf([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map(v => 255 * toScreen(Math.min(1, Math.max(0, v))));
}

/** The cover without a cover: the quiet blue of the icon. */
const plainCover = () => Array.from({ length: GRID.cover ** 2 }, (_, i) => { const t = Math.floor(i / GRID.cover) / (GRID.cover - 1); return [0x37 + (0x27 - 0x37) * t, 0x70 + (0x57 - 0x70) * t, 0x9a + (0x7f - 0x9a) * t]; });

/** Share of each of the cover's 32 rows or columns in the blurred ground at a place; the outermost ones go on for ever. */
function sharesAt(place, from, side, sigma) {
  const below = x => { const t = 1 / (1 + 0.3275911 * Math.abs(x)), v = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); return 0.5 * (1 + (x < 0 ? -v : v)); };
  const edge = i => (i <= 0 ? 0 : i >= GRID.cover ? 1 : below((from + i * side / GRID.cover - place) / sigma / Math.SQRT2)), edges = Array.from({ length: GRID.cover + 1 }, (_, i) => edge(i));
  return edges.slice(1).map((v, i) => v - edges[i]);
}

/**
 * The ground for a cover of 32 x 32 colors on a screen W x H: { colors: [[r, g, b], ...] row by row at GRID.wide x GRID.tall places that
 * reach from edge to edge, mist: a light color of the same hue }. The cover lies enlarged and blurred on the screen; its colors keep their
 * hue, but stay dark and muted, the light falls from above, and a small accent of the cover leaves one warm trace at the right.
 */
function groundOf(cover, W, H) {
  const pixels = cover.map(labOf), count = pixels.length, mean = f => pixels.reduce((sum, p) => sum + f(p), 0) / count, hue = (a, b) => Math.atan2(b, a) / RAD, strong = ([, a, b]) => Math.hypot(a, b);
  const middle = mean(p => p[0]), grey = mean(strong) < 0.015, main = grey ? 245 : hue(mean(p => p[1]), mean(p => p[2])), apart = h => Math.abs(((h - main) % 360 + 540) % 360 - 180), noOlive = h => { const x = (h + 360) % 360; return x >= 55 && x <= 110 ? 55 : x; };      // dark yellow looks olive
  const own = pixels.map(p => {
    let c = Math.min(0.045, 0.85 * strong(p)), h = hue(p[1], p[2]); if (grey) { c = 0.035; h = 245; } else if (c < 0.028) { c = 0.028; h = main; }
    return [Math.min(0.33, Math.max(0.2, 0.285 + 0.42 * (p[0] - middle))), c * Math.cos(noOlive(h) * RAD), c * Math.sin(noOlive(h) * RAD)];
  });
  // Large areas without a color, as snow: they take the cover's own color and give no light.
  const bare = pixels.map(p => strong(p) < 0.02), calm = !grey && bare.filter(Boolean).length >= 0.1 * count;
  if (calm) {
    const rest = own.filter((_, i) => !bare[i] && apart(hue(pixels[i][1], pixels[i][2])) <= 60), usual = rest.length ? [0, 1, 2].map(n => rest.reduce((sum, p) => sum + p[n], 0) / rest.length) : [0.214, 0.032 * Math.cos(main * RAD), 0.032 * Math.sin(main * RAD)];
    bare.forEach((is, i) => { if (is) own[i] = usual; });
  }
  const loud = pixels.filter(p => strong(p) >= 0.045 && apart(hue(p[1], p[2])) > 60), sum = n => loud.reduce((all, p) => all + p[n] / strong(p), 0), warm = loud.length >= 0.01 * count ? noOlive(hue(sum(1), sum(2))) : null;
  const light = [[0, 0.322], [0.35, 0.3], [0.575, 0.305], [0.72, 0.262], [1, 0.192]], lightAt = y => { const f = Math.min(1, Math.max(0, y)), i = Math.max(1, light.findIndex(p => p[0] >= f)), [[a, one], [b, two]] = [light[i - 1], light[i]]; return one + (two - one) * (f - a) / (b - a); };
  const softLight = y => { let all = 0, weight = 0; for (let d = -60; d <= 60; d += 5) { const w = Math.exp(-d * d / 800); weight += w; all += w * lightAt((y + d) / H); } return all / weight; };
  const n = GRID.cover, sigma = 0.105 * H, columns = Array.from({ length: GRID.wide }, (_, i) => sharesAt(W * i / (GRID.wide - 1), 0.95 * W - H / 2, H, sigma)), field = [];
  for (let row = 0; row < GRID.tall; row++) {
    const y = H * row / (GRID.tall - 1), rows = sharesAt(y, 0.14 * H, H, sigma), across = Array.from({ length: n }, () => [0, 0, 0, 0]), P = softLight(y);
    for (let j = 0; j < n; j++) if (rows[j] > 1e-6) for (let i = 0; i < n; i++) { const p = own[j * n + i], to = across[i], share = rows[j]; to[0] += share * p[0]; to[1] += share * p[1]; to[2] += share * p[2]; if (calm && bare[j * n + i]) to[3] += share; }
    columns.forEach((shares, column) => {
      const at = [0, 0, 0, 0]; for (let i = 0; i < n; i++) for (let m = 0; m < 4; m++) at[m] += shares[i] * across[i][m];
      field.push({ x: W * column / (GRID.wide - 1), y, a: at[1], b: at[2], L: P + (1 - at[3]) * Math.min(0.02, Math.max(-0.02, at[0] - 0.285)) - at[3] * 0.02 });
    });
  }
  const trace = warm !== null && field.every(({ a, b }) => apart(hue(a, b)) <= 60);
  const colors = field.map(({ x, y, a, b, L }) => { const g = trace ? 0.85 * Math.exp(-((x - 0.95 * W) ** 2 + (y - 0.575 * H) ** 2) / 2 / (0.135 * H) ** 2) : 0; return colorOf([L + 0.01 * g / 0.85, a + (0.045 * Math.cos((warm || 0) * RAD) - a) * g, b + (0.045 * Math.sin((warm || 0) * RAD) - b) * g]); });
  return { colors, mist: colorOf([0.6, 0.07 * Math.cos(main * RAD), 0.07 * Math.sin(main * RAD)]) };
}

// ---- pictures in and out: no pointer can be handed to SpringBoard, but a text can ----

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function toText(bytes) { let text = ""; for (let i = 0; i < bytes.length; i += 3) { const n = bytes[i] << 16 | (bytes[i + 1] || 0) << 8 | (bytes[i + 2] || 0); text += LETTERS[n >> 18] + LETTERS[n >> 12 & 63] + (i + 1 < bytes.length ? LETTERS[n >> 6 & 63] : "=") + (i + 2 < bytes.length ? LETTERS[n & 63] : "="); } return text; }
function toBytes(text) { const clean = text.replace(/[^A-Za-z0-9+/]/g, ""), bytes = []; for (let i = 0; i + 1 < clean.length; i += 4) { const n = [0, 1, 2, 3].reduce((all, m) => all << 6 | Math.max(0, LETTERS.indexOf(clean[i + m] || "A")), 0); bytes.push(n >> 16 & 255); if (i + 2 < clean.length) bytes.push(n >> 8 & 255); if (i + 3 < clean.length) bytes.push(n & 255); } return bytes; }

/** A PNG without compression, as base64. rows: bytes per row; chunks: further ones, [[name, bytes], ...]. */
function pngOf(wide, tall, depth, kind, rows, chunks = []) {
  const four = n => [n >>> 24, n >>> 16 & 255, n >>> 8 & 255, n & 255], table = Array.from({ length: 256 }, (_, n) => { for (let i = 0; i < 8; i++) n = n & 1 ? 0xedb88320 ^ n >>> 1 : n >>> 1; return n >>> 0; });
  const chunk = (name, data) => { const body = [...name].map(c => c.charCodeAt(0)).concat(data); let crc = ~0; for (const byte of body) crc = table[(crc ^ byte) & 255] ^ crc >>> 8; return [...four(data.length), ...body, ...four(~crc >>> 0)]; };
  const raw = rows.flatMap(row => [0, ...row]), packed = [0x78, 1]; let a = 1, b = 0; for (const byte of raw) { a = (a + byte) % 65521; b = (b + a) % 65521; }
  for (let i = 0; i < raw.length; i += 65535) { const part = raw.slice(i, i + 65535), n = part.length; packed.push(i + n >= raw.length ? 1 : 0, n & 255, n >> 8, ~n & 255, ~n >> 8 & 255, ...part.slice(0, 30000), ...part.slice(30000, 60000), ...part.slice(60000)); }
  return toText([137, 80, 78, 71, 13, 10, 26, 10, ...chunk("IHDR", [...four(wide), ...four(tall), depth, kind, 0, 0, 0]), ...chunks.flatMap(([name, data]) => chunk(name, data)), ...chunk("IDAT", [...packed, ...four((b * 65536 + a) >>> 0)]), ...chunk("IEND", [])]);
}

const groundPicture = colors => pngOf(GRID.wide, GRID.tall, 8, 2, Array.from({ length: GRID.tall }, (_, row) => colors.slice(row * GRID.wide, (row + 1) * GRID.wide).flatMap(color => color.map(Math.round))));

/** A tile of fine noise, half of it clear, the rest one step lighter or darker: without it the eye sees bands in so soft a ground. */
function noisePicture(random) {
  const rows = Array.from({ length: 128 }, () => Array.from({ length: 32 }, () => Math.floor(random() * 256)));
  return pngOf(128, 128, 2, 3, rows, [["PLTE", [0, 0, 0, 0, 0, 0, 255, 255, 255, 0, 0, 0]], ["tRNS", [0, 0, 1, 5]]]);
}

/** One strip of a TIFF packed with LZW: codes of 9 to 12 bits, each a run of bytes seen before. */
function unpacked(bytes, from, size) {
  const out = []; let bits = 0, held = 0, wide = 9, table = [], last = null;
  for (let at = from; at < from + size;) {
    while (held < wide && at < from + size) { bits = (bits << 8 | bytes[at++]) & 0xfffff; held += 8; } if (held < wide) break;
    for (; held >= wide;) {
      const code = bits >> held - wide & (1 << wide) - 1; held -= wide; if (code === 257) return out; if (code === 256) { table = []; wide = 9; last = null; continue; }
      const run = code < 256 ? [code] : table[code - 258] || (last && [...last, last[0]]); if (!run) return out; for (const byte of run) out.push(byte);
      if (last) table.push([...last, run[0]]); last = run; wide = table.length >= 1789 ? 12 : table.length >= 765 ? 11 : table.length >= 253 ? 10 : 9;
    }
  }
  return out;
}

/** The colors of a small TIFF, as Core Image writes it; null if it is anything else. */
function colorsOfTiff(bytes, wide, tall) {
  const big = bytes[0] === 0x4d, number = (at, size) => { let n = 0; for (let i = 0; i < size; i++) n = n * 256 + (bytes[at + (big ? i : size - 1 - i)] || 0); return n; }, start = number(4, 4), tags = {};
  for (let i = 0; i < number(start, 2); i++) { const at = start + 2 + 12 * i, size = number(at + 2, 2) === 3 ? 2 : 4, count = number(at + 4, 4), from = count * size > 4 ? number(at + 8, 4) : at + 8; tags[number(at, 2)] = Array.from({ length: Math.min(count, 64) }, (_, n) => number(from + n * size, size)); }
  const one = (tag, usual) => (tags[tag] || [usual])[0], parts = one(277, 1), strips = tags[273], high = one(278, tall);
  if (one(256) !== wide || one(257) !== tall || one(258, 1) !== 8 || ![1, 5].includes(one(259, 1)) || parts < 3 || one(284, 1) !== 1 || !strips) return null;
  const colors = [], plain = one(259, 1) === 1 ? null : strips.map((at, i) => unpacked(bytes, at, tags[279][i])), steps = one(317, 1) === 2;      // steps: each color as the difference to the one before it
  for (let y = 0; y < tall; y++) {
    const strip = Math.floor(y / high), from = plain ? plain[strip] : bytes, at = (plain ? 0 : strips[strip]) + (y % high) * wide * parts; let before = [0, 0, 0];
    for (let x = 0; x < wide; x++) { const c = [0, 1, 2].map(n => from[at + x * parts + n]); if (c.some(v => v === undefined)) return null; if (steps) before = c.map((v, n) => v + before[n] & 255); colors.push(steps ? before : c); }
  }
  return colors;
}

// ---- all lyrics on the whole screen: the view ----

/** What only this view asks of iOS. All of it is needed: a view that could not be closed in each of its ways must not open at all. */
const FULL_ASKED = {
  _UISystemGestureManager: ["+sharedInstance", "addGestureRecognizer:toDisplayWithIdentity:", "removeGestureRecognizer:fromDisplayWithIdentity:"], UIScreen: ["displayIdentity"], UIStepper: ["gestureRecognizerShouldBegin:"],
  SpringBoard: ["_frontMostAppOrientation", "transientOverlayPresentationManager"], SBWindowScene: ["coverSheetPresentationManager", "controlCenterController"], SBCoverSheetPresentationManager: ["isVisible"], SBControlCenterController: ["isVisible"],
  SBLockScreenManager: ["isUILocked", "lockUIFromSource:withOptions:"], SBFluidSwitcherGestureManager: ["_handleSwitcherPanGestureBegan:"], SBDisplayAppInteractionEventSource: ["layoutStateTransitionCoordinator:transitionDidBeginWithTransitionContext:"],
  SBMainSwitcherControllerCoordinator: ["+sharedInstance", "isAnySwitcherVisible"], SBTransientOverlayPresentationManager: ["hasActivePresentation"], UIWindow: ["initWithWindowScene:", "setWindowScene:"], SBMediaController: ["+sharedInstance", "_sendMediaCommand:options:"], MRPlaybackQueueRequest: ["+defaultPlaybackQueueRequest", "setArtworkWidth:", "setArtworkHeight:"], MRNowPlayingControllerConfiguration: ["setPlaybackQueueRequest:", "setRequestSupportedCommands:"],
  MRNowPlayingPlayerResponse: ["supportedCommands"], MRCommandInfo: ["command", "isEnabled"], MRContentItem: ["artwork"], MRArtwork: ["imageData"],
};
/** No class can be made and no block be handed over. A UIStepper has this method already, so unseen ones hear of taps and buttons through a hook on it. */
const HEARS = "gestureRecognizerShouldBegin:";
const LINEAR = [0, 0, 1, 1], ROUND = 1400, STOPS = [0, 0.25, 0.5, 0.75, 1];
const COMMAND = { play: 0, pause: 1, next: 4, previous: 5, seek: 24 }, SAYS = { off: "Lyrics are turned off", none: "No lyrics found", lost: "Couldn't load lyrics", idle: "Nothing is playing" };

/**
 * The view for all lyrics. It lies in a window of its own above the apps, below everything that matters more: Notification Center, lock screen, banners, calls,
 * alerts. Three things take it away without this script: the button's own action, a call that iOS makes 3 seconds after the last sign of life, and whenGone.
 * Every line is given to iOS with its course over the next 20 seconds; only the lines near the eye exist.
 * words: { lines, state } of the song that is shown: "off", "lost", "looking", "none" or "lyrics"; ask(song) says which song is wanted.
 */
function makeFull({ words, ask }) {
  const curves = new Map(), curveOf = curve => { const key = curve.join(); if (!curves.has(key)) curves.set(key, easing(...curve)); return curves.get(key); };
  const receivers = {}, white = alpha => cls("UIColor").colorWithWhite_alpha_(1, alpha), box = (x, y, w, h) => { const v = cls("UIView").call("new"); v.setFrame_([x, y, w, h]); return v; };
  let armed = null, usable = null, window = null, content = null, ghost = null, open = false, beat = 0, stopLooks = null, ahead = 0, openedAt = 0, stirred = 0, revealed = false, bar = null, source = null, context = null, plain = null, calm = false, align = null;
  let W = 0, H = 0, top = 0, k = 1, lineY = 0, port = null, portMask = null, scroll = null, reel = null, dim = null, ground = null, dock = null, button = null;
  let song = null, mode = "", at = { real: 0, song: 0, rate: 0 }, held = 0, page = null, head = null, entries = new Map(), jobs = [], working = false, sheet = 0, reading = null, lastOffset = 0, moved = 0, skipped = 0, silent = 0, pace = 1, coverSeen = null, picture = null, stood = -1;

  // ---- time: everything runs on the clock the animations use ----
  const real = () => Date.now() / 1000 + ahead, songAt = moment => at.song + (moment - at.real) * at.rate, realOf = second => at.real + (second - at.song) / at.rate;

  // ---- small helpers for Core Animation ----
  /** A color as an object: in a list, a plain CGColor would reach iOS as a bare number. */
  let painter = null; const paint = color => { painter = painter || cls("CALayer").layer(); painter.setBackgroundColor_(color.CGColor()); return painter.valueForKey_("backgroundColor"); };
  /** One change of one property, from where it is seen now unless told otherwise. */
  function ease(layer, key, to, seconds, { from, wait = 0, curve = MOVE } = {}) {
    const a = cls("CABasicAnimation").animationWithKeyPath_(key), start = from === undefined ? (layer.presentationLayer() || layer).valueForKeyPath_(key) : from;
    a.setValuesForKeysWithDictionary_({ fromValue: start, toValue: to, duration: seconds, beginTime: real() + wait, timingFunction: curveOf(curve), fillMode: "backwards" });
    layer.setValue_forKeyPath_(to, key); layer.addAnimation_forKey_(a, key);
  }
  const part = (key, values, times, span, timing) => { const a = cls("CAKeyframeAnimation").animationWithKeyPath_(key); a.setValuesForKeysWithDictionary_({ values, keyTimes: times, timingFunctions: timing, duration: span, fillMode: "both" }); return a; };
  /** Gives a layer its course: several properties with the same moments. steps: [[moment, look, curve to get there], ...]. */
  function run(layer, name, steps, properties) {
    const all = steps.length > 1 ? steps : [steps[0], [steps[0][0] + 0.01, steps[0][1]]], begin = all[0][0], span = Math.max(0.01, all[all.length - 1][0] - begin), times = all.map(([moment]) => (moment - begin) / span), timing = all.slice(1).map(step => curveOf(step[2] || LINEAR));
    const group = cls("CAAnimationGroup").animation(), parts = properties.map(([key, read]) => { const values = all.map(step => read(step[1])); return values.every(v => v === values[0]) ? part(key, [values[0], values[0]], [0, 1], span, [curveOf(LINEAR)]) : part(key, values, times, span, timing); });      // what stays the same is sent once: each number is a message of its own
    group.setValuesForKeysWithDictionary_({ animations: parts, beginTime: begin, duration: span, fillMode: "both", removedOnCompletion: false }); layer.addAnimation_forKey_(group, name);
  }
  const COURSE = [["transform.translation.y", look => look.y], ["transform.scale", look => look.s], ["opacity", look => look.a]];

  // ---- the looks: where everything of the page stands in a state, in points from the place of the sung line ----
  const smoothTop = y => smooth((lineY + y - top - 17) / 64), rowsOfKey = key => (typeof key === "number" ? page.items[key].rows || [""] : key === "title" ? head.title : [""]);
  /** Strength of each row by its own height: a row fades at the top as a whole and is never cut. */
  function dressed(key, look, high, still) { look.t = still ? rowsOfKey(key).map(() => 1) : key === "cover" ? [smooth((lineY + look.y - top + 15) / 40)] : rowsOfKey(key).map((_, i) => smoothTop(look.y + i * high * look.s)); return look; }
  function lookAt(key, n) {
    const large = mode !== "lyrics" && mode !== "looking" && mode !== "idle", now = page.items.length ? page.items[page.states[n].item] : null, ref = now ? now.y : 0;
    if (typeof key === "number") {
      const item = page.items[key], high = (item.high || 0) * k, own = key === page.states[n].item;
      if (reading) return dressed(key, { y: (item.y - ref) * k, s: item.text ? item.small : 1, a: item.text ? 0.8 : own ? 1 : 0 }, high, true);
      const { y, s, a } = lookOf(page, key, n); return dressed(key, { y: y * k, s, a: own && !at.rate && item.text ? a * 0.78 : a }, high);
    }
    const lit = !reading && (large || !now || page.states[n].item === 0), count = head.title.length, high = (lit ? 34 : 27) * k;
    const artist = large ? top + 353 - lineY + ((count - 1) * 34 + 26) * k : (reading ? -ref : headAt(page, n)) * k, first = artist - (lit ? 26 : 24) * k - (count - 1) * high;
    if (key === "wait") return dressed(key, { y: 0, s: 1, a: 1 }, 0, true);
    if (key === "message") return dressed(key, { y: mode === "idle" ? 0 : artist + 48 * k, s: 1, a: mode === "idle" ? 1 : 0.8 }, 0, true);
    if (key === "title") return dressed(key, { y: first, s: lit ? 1 : 22 / 28, a: reading ? 0.8 : lit ? 1 : 0.42 }, 34 * k, large || reading);
    if (key === "artist") return dressed(key, { y: artist, s: 1, a: lit || reading ? 0.6 : 0.42 }, 0, large || reading);
    return dressed(key, large ? { y: top + 69 - lineY, s: 1, a: 1 } : { y: first - 40 * k - 96, s: 0.4, a: 1 }, 0, large || reading);      // the cover, by its upper edge
  }
  /** What one thing does from now on, as steps in real time. */
  function courseOf(key, moment) {
    const states = page.states, last = states.length - 1; if (reading || !at.rate || last < 1 || typeof key !== "number" && !["cover", "title", "artist"].includes(key)) return { steps: [[moment, lookAt(key, nowState(moment))]], till: Infinity };
    const second = songAt(moment), steps = [], change = i => {
      const begin = Math.max(steps.length ? steps[steps.length - 1][0] : -Infinity, realOf(states[i].begin)), end = Math.max(begin + 0.02, realOf(states[i].end)), was = lookAt(key, i - 1), will = lookAt(key, i);
      if (!calm) return steps.push([begin, was], [end, will, states[i].rests ? EVEN : MOVE]);
      const middle = begin + Math.min(0.125, (end - begin) / 2); steps.push([begin, was], [middle, { ...was, a: 0 }], [middle + 0.001, { ...will, a: 0 }], [Math.min(end, middle + 0.125), will]);      // Reduce Motion: nothing travels
    };
    let n = stateAt(states, second); if (n > 0 && states[n].end > second) change(n); else steps.push([moment, lookAt(key, n)]);
    const first = n; while (n < last && n < first + 12 && (states[n + 1].begin < second + 20 * at.rate || n < first + 2)) change(++n);
    return { steps, till: n < last ? realOf(states[n + 1].begin) : Infinity };
  }
  const sungAt = moment => page.states[stateAt(page.states, songAt(moment))].item;
  const nowState = moment => (reading ? reading.state : page.states.length ? stateAt(page.states, songAt(moment)) : 0);
  /** From a look to a course: after so many seconds it is where the course is then. */
  function joined(from, { steps, till }, moment, seconds) { const there = moment + seconds; return { steps: [[moment, from], [there, seenAt(steps, there), MOVE], ...steps.filter(step => step[0] > there)], till }; }

  function give(entry, { steps, till }) {
    entry.steps = steps; entry.till = till; run(entry.layer, "course", steps, COURSE);
    if (entry.labels) entry.labels.forEach((label, i) => {                   // most rows stand below the fade and never need one
      const fades = steps.some(step => step[1].t[i] < 1); if (fades) run(label.layer(), "fade", steps, [["opacity", look => look.t[i]]]); else if (entry.faded) label.layer().removeAnimationForKey_("fade");
    });
    entry.faded = steps.some(step => step[1].t.some(t => t < 1)); stood = -1;
  }
  const rest = (layer, { y, s }) => { layer.setValue_forKeyPath_(y, "transform.translation.y"); layer.setValue_forKeyPath_(s, "transform.scale"); }, removeIn = (view, seconds) => view.performSelector_withObject_afterDelay_("removeFromSuperview", null, seconds);
  /** Animations move only what is seen. For VoiceOver each thing's own place follows, once per line. */
  function stand() { const n = nowState(real()); if (n === stood) return; for (const [key, entry] of entries) { const look = lookAt(key, n); if (!entry.rests || entry.rests.y !== look.y || entry.rests.s !== look.s) rest(entry.layer, entry.rests = look); } stood = n; }
  /** Everything there goes over to what it should do now. */
  function settle(seconds, offset = 0) {
    const moment = real();
    for (const [key, entry] of entries) { const from = seenAt(entry.steps, moment); give(entry, joined({ ...from, y: from.y - offset }, courseOf(key, moment), moment, seconds)); }
    jobs = []; gather();
  }

  // ---- making what is seen ----
  function block(rows, size, high, weight, side) {
    const font = systemFont(size, weight), up = font.ascender(), tall = font.lineHeight(), most = W - 2 * PAGE.left + 4;
    return rows.map((row, i) => { const string = styled(row, size, weight), wide = Math.min(most, string.size()[0] + 4); return rowLabel(row, font, white(1), side, [side ? -side * wide : -inkOf(string), i * high - up, wide, tall]); });
  }
  /** Three dots on a line's place. With an item, each fills during its third of the wait, in the direction the song's title is read. */
  function dots(item, side, rtl) {
    const all = [0, 1, 2].map(i => { const dot = box(26 * (rtl ? 2 - i : i) - 68 * side, -16, 16, 16); dot.layer().setCornerRadius_(8); dot.setClipsToBounds_(true); dot.setBackgroundColor_(white(0.28)); return dot; }); if (!item) return all;
    all.forEach(dot => { const fill = cls("UIView").call("new"), rest = box(0, 0, 16, 16); fill.layer().setAnchorPoint_([rtl ? 1 : 0, 0.5]); fill.setFrame_([0, 0, 16, 16]); for (const v of [fill, rest]) { v.setBackgroundColor_(white(1)); v.setAlpha_(0); dot.addSubview_(v); } });
    return all;
  }
  /** Fills the dots of a wait as far as the song is, and lets them fill on with it. */
  function fillDots(entry, item, grow) {
    const moment = real(), second = songAt(moment), third = Math.max(0.001, (item.until - item.from) / 3);
    entry.labels.forEach((dot, i) => {
      const [fill, rest] = dot.subviews(), from = item.from + i * third, share = s => Math.min(1, Math.max(0, (s - from) / third)), look = s => ({ x: Math.max(0.001, share(s)), a: smooth(share(s) / 0.2), r: smooth((share(s) - 0.85) / 0.15) });
      const marks = at.rate ? [0, 0.1, 0.2, 0.85, 0.925, 1].map(f => from + f * third).filter(s => s > second + 0.3 * at.rate) : [], steps = [[moment, grow ? { x: 0.001, a: 0, r: 0 } : look(second)], [moment + 0.3, look(second + 0.3 * at.rate)], ...marks.map(s => [realOf(s), look(s)])];
      run(fill.layer(), "fill", steps, [["transform.scale.x", v => v.x], ["opacity", v => v.a]]); run(rest.layer(), "rest", steps, [["opacity", v => v.r]]);
    });
  }

  function make(key) {
    const item = typeof key === "number" ? page.items[key] : null, side = sideOf(align, item && item.text ? item.rtl : head.rtl), x = PAGE.left + side * (W - 2 * PAGE.left), holder = cls("UIView").call("new"); let labels = null;
    holder.setFrame_([x, lineY, 0, 0]);
    if (item && item.text) labels = block(item.rows, item.size * k, item.high * k, 0.4, side);
    else if (item || key === "wait") labels = dots(item, side, head.rtl);
    else if (key === "title") labels = block(head.title, 28 * k, 34 * k, 0.4, side);
    else if (key === "artist") labels = block([head.artist], 17 * k, 0, 0.3, side);
    else if (key === "message") labels = block([SAYS[mode]], (mode === "idle" ? 28 : 22) * k, 0, 0.4, side);
    else { const cover = cls("UIImageView").call("new"); cover.setFrame_([-240 * side, 0, 240, 240]); cover.setContentMode_(2); cover.setClipsToBounds_(true); cover.layer().setCornerRadius_(mode === "lyrics" || mode === "looking" ? 25 : 16); cover.setImage_(picture); labels = [cover]; }
    for (const label of labels) holder.addSubview_(label);
    if (item && item.text || ["title", "artist", "message"].includes(key)) {      // read out as one, not row by row; its size is only for VoiceOver, it still turns and grows around the place where its first row begins
      const frames = labels.map(label => label.frame()), wide = Math.max(...frames.map(f => f[2])), up = -frames[0][1], tall = frames[frames.length - 1][1] + frames[0][3] + up;
      holder.layer().setAnchorPoint_([side, up / tall]); holder.setBounds_([-side * wide, -up, wide, tall]); holder.setCenter_([x, lineY]);
      holder.setIsAccessibilityElement_(true); holder.setAccessibilityLabel_(labels.map(label => label.text()).join(" ")); if (item) { holder.setAccessibilityTraits_(1); holder.setAccessibilityHint_("Plays from here"); }      // 1: a button
    } else if (key === "wait") { holder.setIsAccessibilityElement_(true); holder.setAccessibilityLabel_("Looking for lyrics"); } else holder.setAccessibilityElementsHidden_(true);
    return { holder, layer: holder.layer(), labels, steps: [], till: 0, faded: false };
  }
  function put(key, { arrive = 0, wait = 0, rise = 0 } = {}) {
    if (entries.has(key)) return; const entry = make(key), moment = real(), course = courseOf(key, moment + wait); entries.set(key, entry);      // known before anything can fail
    if (arrive) { const there = seenAt(course.steps, moment + wait); give(entry, joined({ ...there, y: there.y + rise, a: 0 }, course, moment + wait, arrive)); } else give(entry, course);
    reel.addSubview_(entry.holder); if (typeof key === "number" && !page.items[key].text) fillDots(entry, page.items[key], !!arrive);
  }
  function drop(key, seconds = 0) {
    const entry = entries.get(key); if (!entry) return; entries.delete(key); if (!seconds) return entry.holder.removeFromSuperview();
    const seen = seenAt(entry.steps, real()); ease(entry.layer, "opacity", 0, seconds, { from: seen.a, curve: EVEN }); entry.layer.removeAnimationForKey_("course"); rest(entry.layer, seen); removeIn(entry.holder, seconds);
  }

  const putHead = how => { for (const key of ["cover", "title", "artist"]) if (key !== "artist" || head.artist) put(key, how); };

  /** Whether any row of it is on the screen at any of these steps. */
  const inSight = (key, steps, offset) => { const rows = rowsOfKey(key).length, high = typeof key === "number" ? (page.items[key].high || 0) * k : 34 * k; return steps.some(([, look]) => { const y = lineY + look.y - offset; return y + (rows - 1) * high * look.s > top && y < H - 100 + (reading ? 200 : 0); }); };
  /** Finds what comes into sight and is not there yet, what is over, and what needs a new course. */
  function gather() {
    if (mode !== "lyrics") return; const moment = real(), offset = reading ? lastOffset : 0, now = page.states[nowState(moment)].item, wanted = new Set();
    const middle = reading ? Math.max(0, page.items.findIndex(item => lineY + (item.y - page.items[now].y) * k - offset > H / 2)) : now;
    for (const way of [1, -1]) for (let i = way > 0 ? middle : middle - 1, missed = 0; i >= 0 && i < page.items.length && missed < 2; i += way) { if (inSight(i, courseOf(i, moment).steps, offset)) { wanted.add(i); missed = 0; } else if (page.items[i].text) missed++; }
    for (const key of [...entries.keys()]) if (typeof key === "number" && !wanted.has(key) && !inSight(key, [[0, seenAt(entries.get(key).steps, moment)]], offset)) drop(key);
    for (const i of wanted) if (!entries.has(i) && !jobs.some(job => job.key === i)) jobs.push({ key: i, run: () => put(i) });
    for (const [key, entry] of entries) if (entry.till < moment + 5 && !jobs.some(job => job.key === key)) jobs.push({ key, run: () => { if (entries.get(key) === entry) give(entry, courseOf(key, real())); } });
    work();
  }
  /** Small steps with a rest between them, as on the lock screen. */
  function work() { if (working || !jobs.length) return; working = true; const mine = sheet; after(0.01, () => guard(() => { working = false; if (!open || mine !== sheet) return work(); const since = Date.now(); while (jobs.length && Date.now() - since < 6) jobs.shift().run(); work(); })); }

  // ---- the song ----
  const room = () => (W - 2 * PAGE.left - 1) / k;
  function takeHead() { const title = pageRows(song.title, widthOf, room()); head = { title: title.rows, artist: song.artist, rtl: RIGHT_TO_LEFT.test(song.title) }; }
  const EMPTY = () => ({ items: [{ y: PAGE.gap, up: PAGE.into - PAGE.gap, shift: 0, drop: 0 }], states: [{ at: -Infinity, item: 0 }] }), LOOKING = () => { const empty = EMPTY(); lower(empty.items[0]); return empty; };
  /** Before the first line the cover stands whole below the clock, so a long title or large letters push everything down until the song is sung. */
  function lower(first) { const above = head.title.length * 34 - 34 + 26; first.drop = head.title.length * 34 - 34; const edge = lineY + (first.drop - PAGE.into - above) * k - 136 - 40 * (k - 1); first.drop += Math.max(0, top + 27 - edge) / k; }

  /** The words of another song: the old ones go, the cover, the title and the artist come. */
  function takeSong(now, arrive) {
    const old = reel; sheet++; jobs = []; if (reading) ease(portMask, "locations", edges(false), 0.3); reading = null; entries = new Map(); song = now; page = EMPTY(); mode = ""; coverSeen = null; picture = null; skipped = held = 0; pace = 1;
    if (old) { ease(old.layer(), "opacity", 0, 0.1); removeIn(old, 0.1); }
    scroll.setScrollEnabled_(false); scroll.setContentInset_([0, 0, 0, 0]); scroll.setContentOffset_animated_([0, 0], false); lastOffset = 0; reel = box(0, 0, W, H); scroll.addSubview_(reel); dropButton();
    if (!song) { mode = "idle"; head = { title: [""], artist: "", rtl: false }; put("message", { arrive: 0.3, wait: arrive }); return newGround(null); }
    takeHead(); mode = "looking"; page = LOOKING(); anchor(now);
    putHead({ arrive: 0.3, wait: arrive });
  }
  function anchor(now) { if (now.rate) pace = now.rate; at = { real: real(), song: placeIn(now, clock()) - delay(), rate: now.rate }; }

  /** The corners of the cover; while it stands small, they are drawn at 0.4 of this. */
  const roundCover = radius => { const cover = entries.get("cover"); if (cover) ease(cover.labels[0].layer(), "cornerRadius", radius, 0.4); };

  /** Lyrics, or a word why there are none. */
  function takeWords() {
    const { state, lines } = words(), big = state === "off" || state === "none" || state === "lost"; if (state === mode && state !== "lyrics") { if (state === "looking" && !entries.has("wait") && real() > song.seen + 0.4) { put("wait", { arrive: 0.2 }); breathe(); } return; }
    if (state === "lyrics") { if (page.lines !== lines) measure(lines); return; }
    sheet++; jobs = []; mode = state; page = LOOKING(); for (const key of [...entries.keys()]) if (typeof key === "number" || key === "wait" || key === "message") drop(key, 0.2); dropButton();
    settle(0.4); roundCover(big ? 16 : 25);
    if (big) { put("message", { arrive: 0.3, wait: 0.2 }); if (state === "off") makeButton(); }
  }
  /** Measures every line, a few at a time, and then lets the page appear. */
  function measure(lines) {
    if (measure.now === lines && measure.sheet === sheet) return; measure.now = lines; const mine = measure.sheet = ++sheet, rows = new Map(), texts = [...new Set(lines.map(line => line.text).filter(Boolean))], most = room(); let i = 0; jobs = [];
    const step = () => guard(() => {
      if (!open || mine !== sheet) return; const since = Date.now(); while (i < texts.length && Date.now() - since < 8) { rows.set(texts[i], pageRows(texts[i], widthOf, most)); i++; } if (i < texts.length) return after(0.01, step);
      sheet++; page = pageOf(lines, text => rows.get(text), head.title.length); page.lines = lines; lower(page.items[0]); mode = "lyrics"; roundCover(25); for (const key of ["wait", "message"]) drop(key, 0.2); dropButton();
      const now = page.states[nowState(real())].item, late = Math.max(0, openedAt + 0.2 - real()); settle(0.5); jobs = [];
      const order = page.items.map((_, n) => n).filter(n => inSight(n, courseOf(n, real()).steps, 0)).sort((a, b) => Math.abs(a - now) - Math.abs(b - now)); order.forEach((n, far) => jobs.push({ key: n, run: () => put(n, { arrive: 0.3, wait: late + 0.02 * far, rise: calm ? 0 : 8 }) })); work(); reach();
      tell(`full screen: lyrics shown, ${lines.length} lines`);
    }); step();
  }
  function breathe() { const wait = entries.get("wait"); if (!wait || calm || !at.rate) return; for (const dot of wait.labels) { const a = cls("CABasicAnimation").animationWithKeyPath_("backgroundColor"); a.setValuesForKeysWithDictionary_({ toValue: paint(white(0.44)), duration: 0.8, autoreverses: true, repeatCount: 1000, timingFunction: curveOf(EVEN), beginTime: real() + 0.5 }); dot.layer().addAnimation_forKey_(a, "breath"); } }

  // ---- the ground ----
  const image = (text, scale) => cls("UIImage").imageWithData_scale_(cls("NSData").alloc().initWithBase64EncodedString_options_(text, 0), scale);
  function colorsOfCover(data) {
    const whole = cls("CIImage").imageWithData_(data); if (!whole) return null; const [, , w, h] = whole.extent(), n = GRID.cover, small = whole.imageByApplyingTransform_highQualityDownsample_([n / w, 0, 0, n / h, 0, 0], true);
    context = context || cls("CIContext").contextWithOptions_({ kCIContextUseSoftwareRenderer: true }); const tiff = context.TIFFRepresentationOfImage_format_colorSpace_options_(small, 264, whole.colorSpace(), {});      // 264: eight bits each of red, green, blue and alpha
    const colors = tiff && tiff.length() < 20000 && colorsOfTiff(toBytes(tiff.base64EncodedStringWithOptions_(0)), n, n); if (!colors) throw new Error("the picture came in an unknown form"); return colors;
  }
  function newGround(data) {
    const mine = coverSeen = {}, done = made => { if (open && mine === coverSeen) lay(made); }, turn = job => after(0.01, () => guard(() => { if (open && mine === coverSeen) job(); }));
    const finish = (colors, keep) => turn(() => { const { colors: field, mist } = groundOf(colors, W, H); turn(() => { const made = { image: image(groundPicture(field), 1), mist, W, H }; if (keep) plain = made; done(made); }); });
    if (!data && plain && plain.W === W && plain.H === H) return turn(() => done(plain));
    turn(() => { const colors = data && optional("the colors of the cover", () => colorsOfCover(data), null); finish(colors || plainCover(), !colors); });
  }
  let noise = null;
  function lay({ image: colors, mist }) {
    const sheetOfColor = cls("UIImageView").alloc().initWithImage_(colors), old = ground && ground.view; sheetOfColor.setFrame_([-W / 46, -H / 102, W * 24 / 23, H * 52 / 51]);      // the outermost colors stand on the screen's edges
    if (!ground) { ground = { box: box(0, 0, W, H) }; noise = noise || cls("UIColor").colorWithPatternImage_(image(noisePicture(Math.random), 3)); const grain = box(0, 0, W, H); grain.setBackgroundColor_(noise); ground.grain = grain; ground.box.addSubview_(grain); content.insertSubview_atIndex_(ground.box, 0); }
    ground.view = sheetOfColor; ground.mist = mist; ground.box.insertSubview_belowSubview_(sheetOfColor, ground.grain); if (!revealed) return reveal();
    ease(sheetOfColor.layer(), "opacity", 1, 0.6, { from: 0, curve: EVEN }); if (old) removeIn(old, 0.65);
  }

  // ---- coming and going ----
  function round(color, inner, outer) {
    const g = cls("CAGradientLayer").layer(), [x, y] = [W / 2, top > 50 ? 32 : 16], shade = f => paint(color.colorWithAlphaComponent_(inner + (outer - inner) * smooth(f)));
    g.setType_("radial"); g.setFrame_([0, 0, W, H]); g.setStartPoint_([x / W, y / H]); g.setEndPoint_([(x + ROUND) / W, (y + ROUND) / H]); g.setColors_([shade(0), ...STOPS.map(shade), shade(1)]); return g;
  }
  const radii = (from, to) => [0, ...STOPS.map(f => (from + (to - from) * f) / ROUND), 1];
  /** The edge of something round over time: [[seconds, where it begins to fade, where it is gone], ...]. */
  function spread(g, steps) {
    const span = steps[steps.length - 1][0], a = part("locations", steps.map(([, from, to]) => radii(from, to)), steps.map(([s]) => s / span), span, steps.slice(1).map(() => curveOf(LINEAR)));
    a.setRemovedOnCompletion_(false); a.setBeginTime_(real()); g.setLocations_(radii(...steps[steps.length - 1].slice(1))); g.addAnimation_forKey_(a, "spread");
  }
  const mistColor = () => cls("UIColor").colorWithRed_green_blue_alpha_(...ground.mist.map(v => v / 255), 1);
  function reveal() {
    revealed = true; openedAt = real(); showBar();
    ease(dock.view.layer(), "opacity", 1, 0.1, { from: 0, wait: calm ? 0 : 0.4, curve: LINEAR });
    if (calm) return ease(ground.box.layer(), "opacity", 1, 0.25, { from: 0, curve: EVEN });
    const mask = round(cls("UIColor").blackColor(), 1, 0), mist = round(mistColor(), 0.87, 0.52), veil = [mist];
    ground.box.layer().setMask_(mask); spread(mask, [[0, 0, 40], [0.1, 90, 350], [0.26, 470, 730], [0.5, 1100, 1360]]);
    optional("the blur behind the lyrics", () => {
      const back = cls("CABackdropLayer").layer(), blur = cls("CAFilter").filterWithType_("gaussianBlur"); back.setFrame_([0, 0, W, H]); blur.setName_("blur"); blur.setValue_forKey_(60, "inputRadius"); blur.setValue_forKey_(true, "inputNormalizeEdges"); back.setFilters_([blur]);
      content.layer().insertSublayer_atIndex_(back, 0); veil.push(back); ease(back, "filters.blur.inputRadius", 60, 0.1, { from: 0, curve: LINEAR });
    });
    content.layer().insertSublayer_atIndex_(mist, veil.length - 1); spread(mist, [[0, 0, 40], [0.1, 190, 430], [0.26, 560, 860], [0.5, 1100, 1360]]); ease(mist, "opacity", 1, 0.1, { from: 0, curve: LINEAR });
    const mine = ground.box; after(0.55, () => guard(() => { for (const layer of veil) layer.removeFromSuperlayer(); if (open && ground && ground.box === mine) mine.layer().setMask_(null); }));
  }
  /** iOS's own status bar stays, in white. */
  function showBar() { optional("the white status bar", () => { const look = cls("SBMutableStatusBarSettings").alloc().init(); look.setStyle_(1); bar = scene().statusBarManager().assertionManager().newSettingsAssertionWithSettings_atLevel_reason_(look, 10, "LockLyrics"); renew(); bar.acquire(); }); }

  const scene = () => views("SBHomeScreenWindow")[0].windowScene();
  /** What iOS does by itself after a while unless it is called off: the view leaves the window, the window the screen, and the status bar gets its color back. */
  const LAST = () => [[content, "removeFromSuperview"], [window, "setWindowScene:"], ...(bar ? [[bar, "invalidate"]] : [])], callOff = () => { for (const [object] of LAST()) cls("NSObject").cancelPreviousPerformRequestsWithTarget_(object); };
  /** The sign of life: without the next one, iOS takes the view away. */
  function renew() { callOff(); for (const [object, method] of LAST()) object.performSelector_withObject_afterDelay_inModes_(method, null, 3, ["kCFRunLoopCommonModes"]); }

  function begin() {
    const home = views("SBHomeScreenWindow")[0]; [, , W, H] = cls("UIScreen").mainScreen().bounds(); top = home.safeAreaInsets()[0]; k = option("size", 26, 20, 34) / 26; lineY = top + PAGE.line; ahead = upTime() - Date.now() / 1000;
    calm = isCalm(); align = pref("align");
    if (!window) {
      window = cls("UIWindow").alloc().initWithWindowScene_(home.windowScene()); window.setWindowLevel_(900); window.setAccessibilityIdentifier_("LockLyricsFull");
      content = cls("UIView").call("new"); ghost = cls("UIView").call("new"); ghost.setUserInteractionEnabled_(false); ghost.setAccessibilityElementsHidden_(true); for (const v of [content, ghost]) whenGone(v, "removeFromSuperview", 0); whenGone(window, "setWindowScene:", 0);
    }
    tidy(); open = true; window.setWindowScene_(home.windowScene()); window.setFrame_([0, 0, W, H]); content.setFrame_([0, 0, W, H]); content.setAccessibilityViewIsModal_(true); window.addSubview_(content); renew(); window.setHidden_(false);      // from here on it goes away by itself
    revealed = false; openedAt = real(); ground = null; reel = null; song = null; coverSeen = null; mode = ""; beat = 0; lastOffset = 0;
    dim = box(0, 0, W, H); dim.setBackgroundColor_(cls("UIColor").blackColor()); dim.setAlpha_(0); dim.setUserInteractionEnabled_(false); port = box(0, 0, W, H);
    scroll = cls("UIScrollView").alloc().initWithFrame_([0, 0, W, H]); scroll.setContentInsetAdjustmentBehavior_(2); scroll.setScrollsToTop_(false); scroll.setShowsVerticalScrollIndicator_(false); scroll.setShowsHorizontalScrollIndicator_(false); scroll.setAlwaysBounceVertical_(true); scroll.setContentSize_([W, H]); scroll.setScrollEnabled_(false);
    const black = a => paint(cls("UIColor").colorWithWhite_alpha_(0, a)); portMask = cls("CAGradientLayer").layer(); portMask.setFrame_([0, 0, W, H]); portMask.setColors_([...STOPS.map(f => black(smooth(f))), ...STOPS.map(f => black(1 - smooth(f)))]); portMask.setLocations_(edges(false)); port.layer().setMask_(portMask);
    const tap = cls("UITapGestureRecognizer").alloc().initWithTarget_action_(receivers.tap, HEARS); scroll.addGestureRecognizer_(tap); port.addSubview_(scroll); content.addSubview_(dim); content.addSubview_(port); dock = makeDock(); content.addSubview_(dock.view); dock.view.setAlpha_(0);
    if (!source) source = songSource(wishes => {
      const wish = cls("MRPlaybackQueueRequest").defaultPlaybackQueueRequest(); wish.setArtworkWidth_(720); wish.setArtworkHeight_(720); wish.setIncludeMetadata_(true); wishes.setPlaybackQueueRequest_(wish); wishes.setRequestSupportedCommands_(true);
    });
    source.beginLoadingUpdates(); stopLooks = every(0.1, () => guard(look)); log("full screen: opened");
  }
  const edges = reads => [...STOPS.map(f => (reads ? top + 9 + 60 * f : 0) / H), ...STOPS.map(f => (H - 252 + 112 * f) / H)];

  function tidy() { for (const v of [...(content ? content.subviews() : []), ...(ghost ? ghost.subviews() : [])]) v.removeFromSuperview(); if (ghost) { ghost.removeFromSuperview(); ghost.layer().removeAllAnimations(); } if (open) return; if (window) window.setHidden_(true); picture = ground = dock = scroll = port = portMask = reel = dim = button = null; }
  const letGo = () => { open = false; sheet++; jobs = []; entries = new Map(); reading = null; if (stopLooks) stopLooks(); stopLooks = null; ask(null); const white = bar; bar = null; if (white) optional("the end of the white status bar", () => { cls("NSObject").cancelPreviousPerformRequestsWithTarget_(white); white.invalidate(); }); if (source) source.endLoadingUpdates(); };
  /** back: into the island, as the button does it; otherwise it only fades, as iOS moves something itself. What fades is a picture that no touch can reach, and iOS takes it away. */
  function close(why, back = false) {
    if (!open) return; letGo(); log(`full screen: closed, ${why}`); const seconds = back ? 0.3 : 0.2, mine = sheet;
    ghost.setFrame_([0, 0, W, H]); ghost.setAlpha_(1); window.insertSubview_atIndex_(ghost, 0); ghost.performSelector_withObject_afterDelay_inModes_("removeFromSuperview", null, seconds, ["kCFRunLoopCommonModes"]);
    for (const v of content.subviews()) ghost.addSubview_(v); content.removeFromSuperview(); callOff(); window.performSelector_withObject_afterDelay_inModes_("setWindowScene:", null, seconds + 0.5, ["kCFRunLoopCommonModes"]);
    if (back && ground && !calm) { for (const v of [port, dock.view, dim]) ease(v.layer(), "opacity", 0, 0.1, { curve: LINEAR }); const mask = round(cls("UIColor").blackColor(), 1, 0), mist = round(mistColor(), 0.87, 0); ground.box.layer().setMask_(mask); ghost.layer().insertSublayer_atIndex_(mist, 0); for (const [g, more] of [[mask, 0], [mist, 90]]) spread(g, [[0, 1100, 1360], [0.1, 760, 1000], [0.2, 300 + more, 560 + more], [0.3, 0, 1]]); after(0.35, () => { mist.removeFromSuperlayer(); }); }
    else ease(ghost.layer(), "opacity", 0, seconds, { from: 1, curve: EVEN });
    after(seconds + 0.1, () => { if (!open && mine === sheet) guard(tidy); });
  }
  /** At once and without asking anything twice: for a fault of the script. */
  function remove() { if (content) content.removeFromSuperview(); if (ghost) ghost.removeFromSuperview(); if (window) window.setHidden_(true); if (open) letGo(); }
  function guard(job) { try { job(); } catch (error) { log(`full screen: ${error}`); try { remove(); } catch (e) { /* iOS takes it away */ } } }

  // ---- the row of controls ----
  const dropButton = () => { if (button) button.view.removeFromSuperview(); button = null; };
  function wire(control, says) { for (const [receiver, events] of [["down", 1], ["up", 64], ["out", 32 | 128 | 256]]) control.addTarget_action_forControlEvents_(receivers[receiver], HEARS, events); control.setIsAccessibilityElement_(true); control.setAccessibilityLabel_(says); control.setAccessibilityTraits_(1); }
  const icon = (name, size) => cls("UIImage").systemImageNamed_withConfiguration_(name, cls("UIImageSymbolConfiguration").configurationWithPointSize_weight_(size, 6));
  function makeDock() {
    const view = box(0, H - 108, W, 64), wide = W - 184, d = { view, shape: "", turn: 0, pressed: null, touched: 0, able: { previous: true, next: true, seek: true }, text: null, controls: {} };
    const glass = (x, w) => { const v = box(x, 8, w, 48); v.setBackgroundColor_(white(0.12)); v.layer().setCornerRadius_(24); v.layer().setBorderWidth_(0.5); v.layer().setBorderColor_(white(0.22).CGColor()); v.setUserInteractionEnabled_(false); view.addSubview_(v); return { view: v, x, w }; };
    d.song = glass(28, 168); d.line = glass(92, 48); d.line.view.setAlpha_(0); d.line.view.setClipsToBounds_(true); glass(W - 76, 48);
    for (const [name, symbol, size, x, says] of [["previous", "backward.fill", 17, 60, "Previous song"], ["pause", "pause.fill", 19, 112, "Pause"], ["next", "forward.fill", 17, 164, "Next song"], ["line", "", 0, 92 + wide / 2, "Back to the current line"], ["close", "xmark", 19, W - 52, "Close"]]) {
      const light = box(x - 20, 12, 40, 40), sign = cls("UIImageView").call("new"), control = cls("UIControl").call("new"); light.setBackgroundColor_(white(0.16)); light.layer().setCornerRadius_(20); light.setAlpha_(0); light.setUserInteractionEnabled_(false); view.addSubview_(light);
      sign.setFrame_([x - 24, 8, 48, 48]); sign.setContentMode_(4); sign.setTintColor_(white(1)); if (symbol) { sign.setImage_(icon(symbol, size)); view.addSubview_(sign); }
      if (name === "close") control.addTarget_action_forControlEvents_(content, "removeFromSuperview", 64);      // the way back that needs no script, before the script can be waited for
      wire(control, says); view.addSubview_(control); d.controls[name] = { control, sign, light, x, name };
    }
    return d;
  }
  const touch = (name, x, w) => { const { control } = dock.controls[name]; control.setFrame_([x, 0, w, 64]); control.setUserInteractionEnabled_(w > 0); control.setAccessibilityElementsHidden_(w <= 0); };
  function stretch(piece, x, w, seconds, wait = 0) { const layer = piece.view.layer(); for (const [key, from, to] of [["position.x", piece.x + piece.w / 2, x + w / 2], ["bounds.size.width", piece.w, w]]) ease(layer, key, to, seconds, { from, wait }); piece.x = x; piece.w = w; }
  function shift(name, x, seconds, wait = 0) { const c = dock.controls[name]; if (c.x === x) return; ease(c.sign.layer(), "position.x", x + (name === "pause" && !at.rate ? 1 : 0), seconds, { wait }); c.light.setCenter_([x, 32]); c.x = x; }
  const sideStrength = name => (dock.able[name] ? 1 : 0.3), sides = (on, seconds, wait) => { for (const name of ["previous", "next"]) ease(dock.controls[name].sign.layer(), "opacity", on ? sideStrength(name) : 0, seconds, { wait, curve: LINEAR }); };
  /** "song": previous, pause, next. "lone": only pause. "away": pause, and the sung line beside it. "idle": only the button to close. */
  function arrange(to) {
    const d = dock, was = d.shape, first = !was, turn = ++d.turn, wide = W - 184, later = (seconds, job) => after(seconds, () => guard(() => { if (open && dock === d && d.turn === turn) job(); })); d.shape = to;
    touch("close", W - 88, 72);
    const own = () => { touch("previous", 20, d.able.previous ? 66 : 0); touch("pause", 86, 52); touch("next", 138, d.able.next ? 66 : 0); };
    if (to !== "away") { touch("line", 92, 0); if (was === "away") { stretch(d.line, 92, 48, 0.25); ease(d.line.view.layer(), "opacity", 0, 0.25, { curve: EVEN }); } }
    ease(d.song.view.layer(), "opacity", to === "idle" ? 0 : 1, first ? 0.01 : 0.2); ease(d.controls.pause.sign.layer(), "opacity", to === "idle" ? 0 : 1, first ? 0.01 : 0.2);
    if (to === "song") {
      if (first || was === "idle") { stretch(d.song, 28, 168, 0.01); shift("pause", 112, 0.01); sides(true, first ? 0.01 : 0.2, 0); return own(); }
      stretch(d.song, 28, 168, 0.25); shift("pause", 112, 0.25); sides(false, 0.01, 0); touch("previous", 20, 0); touch("next", 138, 0); touch("pause", 20, 72);
      later(0.4, () => touch("pause", 20, 184)); later(0.7, () => sides(true, 0.15, 0)); return later(0.85, own);      // who reaches for pause at its old place still gets it
    }
    touch("previous", 20, 0); touch("next", 138, 0); sides(false, first ? 0.01 : 0.1, 0); const quick = first || was !== "song"; stretch(d.song, 28, 48, quick ? 0.01 : 0.25, quick ? 0 : 0.1); shift("pause", 52, quick ? 0.01 : 0.25, quick ? 0 : 0.1);
    if (to === "idle") return touch("pause", 20, 0); touch("pause", 20, quick ? 66 : 118); later(0.5, () => touch("pause", 20, 66));
    if (to === "away") { d.text = null; write(); ease(d.line.view.layer(), "opacity", 1, 0.1, { from: 0, wait: 0.1, curve: LINEAR }); stretch(d.line, 92, wide, 0.25, 0.1); later(0.5, () => touch("line", 92, wide)); }
  }
  /** The sung line beside pause, or three dots during a break. */
  function write() {
    const sung = sungAt(real()), item = page.items[sung], y = lineY + lookAt(sung, reading.state).y - lastOffset, arrow = y > H / 2 ? "arrow.down" : "arrow.up", text = item.text ? item.rows[0] : "", key = arrow + text, wide = W - 184; if (dock.text === key) return;
    const fresh = dock.text === null; dock.text = key; for (const v of dock.line.view.subviews()) v.removeFromSuperview();
    const sign = cls("UIImageView").alloc().initWithImage_(icon(arrow, 15)), font = systemFont(16, 0.3), label = cls("UILabel").call("new"), most = wide - 58 - 2; label.setText_(text); label.setFont_(font); label.setTextColor_(white(1)); label.setLineBreakMode_(2); sign.setTintColor_(white(1)); sign.setContentMode_(4);
    const long = text ? label.sizeThatFits_([1000, 48])[0] : 44, shown = Math.min(long, most), x = long > most ? 18 : (wide - 24 - shown) / 2, inner = box(0, 0, wide, 48); sign.setFrame_([x, 0, 16, 48]); label.setFrame_([x + 24, 0, shown, 48]); inner.addSubview_(sign);
    if (text) inner.addSubview_(label); else for (let i = 0; i < 3; i++) { const dot = box(x + 24 + 17 * i, 19, 10, 10); dot.layer().setCornerRadius_(5); dot.setBackgroundColor_(white(1)); inner.addSubview_(dot); }
    if (long > most) { const g = cls("CAGradientLayer").layer(); g.setFrame_([0, 0, shown, 48]); g.setStartPoint_([0, 0.5]); g.setEndPoint_([1, 0.5]); g.setColors_([1, 1, 0].map(a => paint(white(a)))); g.setLocations_([0, 1 - 24 / shown, 1]); label.layer().setMask_(g); }
    dock.line.view.addSubview_(inner); if (fresh) ease(inner.layer(), "opacity", 1, 0.12, { from: 0, wait: 0.23, curve: LINEAR });
  }
  function light(c, on) { if (c.name === "line") return; ease(c.light.layer(), "opacity", on ? 1 : 0, on ? 0.08 : 0.25); ease(c.sign.layer(), "transform.scale", on ? 0.92 : 1, on ? 0.08 : 0.25); }
  function showRate() {
    const c = dock.controls.pause, plays = !!at.rate || !song; c.sign.setImage_(icon(plays ? "pause.fill" : "play.fill", 19)); c.sign.setCenter_([c.x + (plays ? 0 : 1), 32]); c.control.setAccessibilityLabel_(plays ? "Pause" : "Play");
    ease(dim.layer(), "opacity", plays ? 0 : 0.2, plays ? 0.25 : 0.4, { curve: EVEN });
  }
  function makeButton() {
    const artist = lookAt("message", 0).y + lineY, font = systemFont(17, 0.3), label = cls("UILabel").call("new"), control = cls("UIControl").call("new"); label.setText_("Open jinsb"); label.setFont_(font); label.setTextAlignment_(1); label.setTextColor_(cls("UIColor").colorWithRed_green_blue_alpha_(0x14 / 255, 0x28 / 255, 0x3b / 255, 1));
    const wide = label.sizeThatFits_([1000, 50])[0] + 48; control.setFrame_([PAGE.left + sideOf(align, head.rtl) * (W - 2 * PAGE.left - wide), artist + 26, wide, 50]); label.setFrame_([0, 0, wide, 50]); control.setBackgroundColor_(white(1)); control.layer().setCornerRadius_(25); control.addSubview_(label);
    wire(control, "Open jinsb");
    button = { view: control, control, name: "open" }; content.addSubview_(control); ease(control.layer(), "opacity", 1, 0.3, { from: 0, wait: Math.max(0.2, openedAt + 0.4 - real()) });
  }

  // ---- what the person does ----
  function send(command, options = null) { if (song) cls("SBMediaController").sharedInstance()._sendMediaCommand_options_(command, options); }      // without a song, iOS would open Apple Music
  function press(name) {
    if (name === "close") return close("with the button", true);
    if (name === "open") { const all = cls("SBApplicationController").sharedInstance().allInstalledApplications(), app = all.find(a => String(a.displayName()) === "jinsb"); close("to open jinsb"); if (app) cls("SpringBoard").sharedApplication().launchApplicationWithIdentifier_suspended_(app.bundleIdentifier(), false); return; }
    if (name === "line") return follow();
    if (name === "pause") { const plays = !!at.rate; send(plays ? COMMAND.pause : COMMAND.play); at = { real: real(), song: songAt(real()), rate: plays ? 0 : pace }; held = real() + 1.5; showRate(); return resettle(0.25); }
    send(COMMAND[name]); skipped = real(); if (reel) ease(reel.layer(), "opacity", 0.3, 0.2);
  }
  const refill = () => { for (const [key, entry] of entries) if (typeof key === "number" && !page.items[key].text) fillDots(entry, page.items[key]); };
  function resettle(seconds) { settle(seconds); refill(); breathe(); }
  /** An empty page in place of the one that is seen, which fades where it stands. */
  function turnPage(offset) {
    const old = reel; sheet++; old.setFrame_([0, -offset, W, H]); ease(old.layer(), "opacity", 0, 0.15); removeIn(old, 0.15); entries = new Map(); jobs = [];
    reel = box(0, 0, W, H); scroll.addSubview_(reel); ease(reel.layer(), "opacity", 1, 0.25, { from: 0, wait: 0.1 });
  }
  /** Back to the sung line: what was scrolled glides there in one movement. */
  function follow() {
    const seconds = 0.5; if (!reading) return settle(seconds); const offset = lastOffset, target = lookAt(sungAt(real()), reading.state).y; reading = null; lastOffset = 0; scroll.setContentOffset_animated_([0, 0], false); ease(portMask, "locations", edges(false), 0.3);
    if (Math.abs(target - offset) < 2 * H && !calm) { settle(seconds, offset); return reach(); }
    turnPage(offset); putHead(); gather(); reach();                          // too far to glide
  }
  /** How far the page can be scrolled from where it stands. */
  function reach() {
    const n = nowState(real()), last = page.items.length - 1, up = top + 27 - (lineY + lookAt("cover", n).y), down = lookAt(last, n).y;
    scroll.setContentInset_([Math.max(0, up), 0, Math.max(0, down), 0]); scroll.setScrollEnabled_(true);
  }
  function tapped(place) {
    if (mode !== "lyrics" || real() < moved + 0.15 || !dock.able.seek) return; const [, y] = place, moment = real(); if (y < top + 17 || y > H - 140) return;
    for (const [key, entry] of entries) {
      const item = page.items[key]; if (!item || !item.text) continue; const look = seenAt(entry.steps, moment), first = lineY + look.y - lastOffset; if (y < first - item.size * look.s * k - 4 || y > first + (item.rows.length - 1) * item.high * look.s * k + 12 * k) continue;
      send(COMMAND.seek, { kMRMediaRemoteOptionPlaybackPosition: Math.max(0, item.at + delay()) }); at = { real: moment, song: item.at, rate: at.rate }; held = moment + 1.5; follow(); return refill();
    }
  }
  const offIsland = ([x, y]) => y < 55 && (top < 50 || Math.abs(x - cls("UIScreen").mainScreen().bounds()[2] / 2) > 110);
  function threeTaps(place) {
    if (place[1] >= 55) return; if (open) { if (offIsland(place)) close("with three taps", true); return; }
    const app = cls("SpringBoard").sharedApplication(), home = views("SBHomeScreenWindow")[0], where = home.windowScene(); top = home.safeAreaInsets()[0]; if (!offIsland(place)) return;
    const why = app._frontMostAppOrientation() !== 1 ? "the iPhone is held sideways" : cls("SBMainSwitcherControllerCoordinator").sharedInstance().isAnySwitcherVisible() ? "the app switcher is open" : upTime() < stirred + 0.6 ? "iOS is changing the screen" : cls("SBLockScreenManager").sharedInstance().isUILocked() ? "the iPhone is locked" : where.coverSheetPresentationManager().isVisible() ? "Notification Center is open"
      : where.controlCenterController().isVisible() ? "Control Center is open" : app.transientOverlayPresentationManager().hasActivePresentation() ? "iOS shows something above the app" : "";
    if (why) return tell(`full screen: not opened, ${why}`); begin();
  }
  /** All taps and buttons arrive here; kind is the receiver, what the recognizer or the button. */
  function heard(kind, what) {
    if (kind === "taps") return threeTaps(what.locationInView_(null)); if (!open) return; if (kind === "tap") return tapped(what.locationInView_(content));
    const c = button && what.isEqual_(button.control) ? button : Object.values(dock.controls).find(one => what.isEqual_(one.control)); if (!c) return; dock.touched = real();
    if (c === button) c.control.setAlpha_(kind === "down" ? 0.8 : 1); else light(c, kind === "down"); dock.pressed = kind === "down" ? c : null; if (kind === "up") press(c.name);
  }

  // ---- ten looks a second ----
  function look() {
    if (!open) return; if (beat % 8 === 0) { if (!content.window()) return close("iOS took it away"); renew(); const now = upTime() - Date.now() / 1000; if (Math.abs(now - ahead) > 0.02) ahead = now; } if (beat++ % 3 === 0) check(); if (!open) return;
    const moment = real(); if (!revealed && !ground && moment > openedAt + 0.35 && !coverSeen) newGround(null);
    if (mode === "lyrics") {
      const offset = scroll.contentOffset()[1]; if (Math.abs(offset - lastOffset) > 0.5) moved = moment; lastOffset = offset;
      if (!reading && Math.abs(offset) > 2) { reading = { state: stateAt(page.states, songAt(moment)), left: moment, away: false }; settle(0.3); ease(portMask, "locations", edges(true), 0.3); }
      if (reading) {
        const sung = sungAt(moment), y = lineY + lookAt(sung, reading.state).y - offset; if (moved === moment || scroll.isDragging() || scroll.isTracking()) reading.left = moment; reading.away = y < top + 40 || y > H - 190;
        if (reading.away) { if (dock.shape === "away") write(); } else if (moment > reading.left + 2) follow();
      } else if (beat % 10 === 0) reach();
      if (beat % 10 === 0 || reading && moved === moment) gather();
    }
    if (beat % 5 === 1 && !jobs.length) stand();
    const shape = !song ? "idle" : reading && reading.away ? "away" : dock.able.previous || dock.able.next ? "song" : "lone"; if (shape !== dock.shape && !dock.pressed && (!dock.shape || moment > dock.touched + 1 || dock.shape === "away")) arrange(shape);
  }
  function check() {
    const moment = real(); if (cls("SBLockScreenManager").sharedInstance().isUILocked()) return close("the iPhone was locked");
    const answer = source.response(), now = readSong(source); if (!now && !song && moment < openedAt + 1 && !mode) return;
    if (!now) { if (mode !== "idle" && (!song || silent++)) { ask(null); takeSong(null, 0.1); showRate(); } return; }      // silent: between two songs iOS may name none for a moment
    silent = 0;
    now.crossfade = option("crossfade", 0, 0, 12); now.seen = song && sameSong(now, song) ? song.seen : moment; const other = !song || !sameSong(now, song), first = !song;
    if (other) { takeSong(now, first ? 0.2 : 0.1); showRate(); commands(answer, true); } else { song = now; commands(answer, false); }
    ask(now);
    const cover = picture ? null : optional("the cover", () => { const item = answer.playbackQueue().contentItemWithOffset_(0), art = item && item.artwork(); return art && art.imageData(); }, null);
    if (cover) { picture = cls("UIImage").imageWithData_(cover); const entry = entries.get("cover"); if (entry) { entry.labels[0].setImage_(picture); ease(entry.labels[0].layer(), "opacity", 1, 0.3, { from: 0 }); } newGround(cover); } else if (!picture && !coverSeen && moment > song.seen + 1) newGround(null);
    if (!other) {
      const place = placeIn(now, clock()) - delay(), off = place - songAt(moment), rated = !!now.rate !== !!at.rate || now.rate && at.rate && Math.abs(now.rate - at.rate) > 0.01;
      if (held > moment && (Math.abs(off) > 0.5 || rated)) { /* iOS has not reported the last touch yet */ }
      else if (rated || Math.abs(off) > 0.35) { held = 0; const far = Math.abs(off) > 1.5; anchor(now); if (rated) showRate(); if (skipped && far) { skipped = 0; ease(reel.layer(), "opacity", 1, 0.2); } resettle(far ? 0.5 : 0.25); }
      if (skipped && moment > skipped + 1.5) { skipped = 0; ease(reel.layer(), "opacity", 1, 0.2); }      // nothing came of it
    }
    takeWords();
  }
  /** Which commands the music app allows. A change counts once it has lasted for a second, so that nothing flickers. */
  let pending = { key: "", since: 0, asked: 0 };
  function commands(answer, fresh) {
    if (!fresh && real() < pending.asked + 1) return; const list = answer.supportedCommands(); if (!list || !list.length) return; pending.asked = real();
    const wanted = [COMMAND.previous, COMMAND.next, COMMAND.seek], on = new Set(list.map(info => [Number(info.command()), info]).filter(([number, info]) => wanted.includes(number) && info.isEnabled()).map(([number]) => number)), able = { previous: on.has(COMMAND.previous), next: on.has(COMMAND.next), seek: on.has(COMMAND.seek) }, key = JSON.stringify(able);
    if (key !== pending.key) pending = { key, since: real(), asked: real() }; if (key === JSON.stringify(dock.able) || !fresh && real() < pending.since + 1) return; const sided = dock.able.previous || dock.able.next; dock.able = able;
    if (dock.shape === "song" && sided && (able.previous || able.next)) { sides(true, 0.2, 0); touch("previous", 20, able.previous ? 66 : 0); touch("next", 138, able.next ? 66 : 0); }
  }

  // ---- on and off ----
  function prepare() {
    const names = missing(FULL_ASKED); if (names.length) { log(`no full-screen lyrics, this iOS lacks: ${names.join(", ")}`); return false; }
    for (const kind of ["taps", "tap", "down", "up", "out"]) receivers[kind] = cls("UIStepper").call("new");
    hook("UIStepper", HEARS, (self, orig, what) => { const kind = Object.keys(receivers).find(name => self.isEqual_(receivers[name])); if (!kind) return orig(what); guard(() => heard(kind, what)); return false; });
    const leaves = why => { if (open) guard(() => close(why)); };
    hook("SBDisplayAppInteractionEventSource", "layoutStateTransitionCoordinator:transitionDidBeginWithTransitionContext:", (self, orig, a, b) => { stirred = upTime(); leaves("another app or the home screen comes"); return orig(a, b); });
    hook("SBFluidSwitcherGestureManager", "_handleSwitcherPanGestureBegan:", (self, orig, gesture) => { leaves("with a swipe home"); return orig(gesture); });
    hook("SBLockScreenManager", "lockUIFromSource:withOptions:", (self, orig, from, options) => { leaves("the iPhone locks"); return orig(from, options); });
    return true;
  }
  return {
    isOpen: () => open,
    /** Takes over a new "Text alignment" while the view is open: the same things, made anew on their new side. */
    realign() {
      if (!open || align === pref("align")) return; align = pref("align"); if (!reel) return;
      guard(() => { const keys = [...entries.keys()].filter(key => typeof key !== "number"); turnPage(0); for (const key of keys) put(key); breathe(); gather(); if (button) { dropButton(); makeButton(); } });      // the lines come with gather, in small steps
    },
    /** Listens for three taps, or no longer does. */
    arm(on) {
      const gestures = () => cls("_UISystemGestureManager").sharedInstance(), display = () => cls("UIScreen").mainScreen().displayIdentity();
      guard(() => {
        if (!on) { if (open) close("it was turned off"); if (armed) gestures().removeGestureRecognizer_fromDisplayWithIdentity_(armed, display()); armed = null; return; }
        if (usable === null) usable = prepare(); if (!usable || armed) return;
        const taps = cls("UITapGestureRecognizer").alloc().initWithTarget_action_(receivers.taps, HEARS); taps.setNumberOfTapsRequired_(3); taps.setCancelsTouchesInView_(false); taps.setDelaysTouchesBegan_(false); taps.setDelaysTouchesEnded_(false); taps.setName_("LockLyrics");
        gestures().addGestureRecognizer_toDisplayWithIdentity_(taps, display()); whenGone(taps, "setEnabled:", 0); armed = taps;
      });
    },
  };
}

// ---- the tweak ----

const show = makeShow(), keeper = makeKeeper(), sameSong = (a, b) => !!a && !!b && a.title === b.title && cleanArtist(a.artist) === cleanArtist(b.artist) && Math.abs(a.length - b.length) < 1;
let source = null, loading = false, looked = 0, song = null, asked = false, told = null, lines = [], laid = false, unreachable = false, alone = false, filling = false, ready = 0, moving = 0, ticks = null, complaint = "", stand = "", songs = 0, placed = false, place = { top: 0, clockEnd: 0, at: 0 }, answered = false, soon = false, shownAt = 0; const everyday = new Set();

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
    const { status, body } = answer; unreachable = !status || PASSING.includes(status); const what = body ? "; " + worthOf(body) : status === 200 ? "; the answer could not be read" : "";
    log(`lrclib.net, ${kind}: ${status ? "status " + status : "no answer"} after ${((Date.now() - since) / 1000).toFixed(1)} s${what}`); done(answer);
  });
}

const finder = makeFinder({ load: loadAndTell, later, now: () => Date.now() / 1000, random: Math.random, note: log, found(for_, all) {
  if (!sameSong(for_, song) || for_.crossfade !== song.crossfade) return;
  answered = true; lines = all; laid = false; log(`lyrics: ${lines.length ? lines.length + " lines" : questionsFor(for_).length ? "none for this song" : "not asked for, the artist or a usable length is missing"}`);
  if (lines.length) ready = upTime() + (show.prepare(lines) ? 0.7 : 0.3);      // until then the last song's lines fade out
} });

/** The view for all lyrics shares the song, its lines and the questions with the lock screen; only one of the two is ever in view. */
const full = makeFull({
  words() { const state = !pref("lrclib") ? "off" : lines.length ? "lyrics" : answered ? "none" : unreachable || finder.rests(song) ? "lost" : "looking"; return { state, lines }; },
  ask(now) {
    if (!now || !pref("lrclib")) { finder.want(null); told = null; return; }
    if (!sameSong(now, song) || now.crossfade !== song.crossfade) { lines = []; told = null; laid = answered = unreachable = false; asked = true; song = now; finder.want(null); tellSong(now); } else song = now;
    if (!answered) finder.want(song);
  },
});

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
  if (full.isOpen()) return;
  const late = Date.now() - looked > 3000; looked = Date.now();
  const sheet = coverSheet(); if (!sheet) return show.remove();
  if (optional("the check for the dimmed display", () => sheet.backlightLuminance(), 2) !== 2) { tell("waiting: the display is off or dimmed", true); told = null; keeper.slept(); return show.remove(); }      // 0: off, 1: dimmed, as always-on
  if (!source) source = songSource();
  if (!loading || late) { if (loading) source.endLoadingUpdates(); source.beginLoadingUpdates(); loading = true; return; }      // after a long pause SpringBoard may have ended it by itself
  const player = findPlayer(); if (typeof player === "string") { tell("waiting: " + player, player === AWAY); return show.leave(0.15); }
  const now = readSong(source), moment = clock(); if (now) now.crossfade = option("crossfade", 0, 0, 12);
  const isSame = sameSong(now, song), isReset = isSame && now.crossfade !== song.crossfade;
  if (!isSame || isReset) { show.leave(0.2); lines = []; told = null; song = now; asked = answered = unreachable = false; soon = true; finder.want(null); if (isReset) log(`crossfade is now ${now.crossfade} s: the song is looked up again`); else tellSong(now); return; }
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
const listens = () => full.arm(pref("full") !== "Off");
onPrefs(() => { listens(); full.realign(); guarded(() => { told = null; tick(); }); });
onSwitch(on => { filling = false; if (on) { listens(); begin(); } else { full.arm(false); if (ticks) ticks(); ticks = null; guarded(stopAll); keeper.look("the tweak is off"); } });
listens(); begin();
