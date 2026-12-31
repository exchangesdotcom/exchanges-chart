// The words of the window that makes videos of a chart (src/chart-video.js, which has none of its own; docs/areas/charts/video.md) for a chart that
// stands on another website: the developers' library (in its video file) and the widgets (public/chartvideowords.js, window.EXVWL). The pages
// of exchanges.com have the same texts in public/videowords.js, where each goes through the page's translation; test/chart-video.mjs holds the two
// together. Plain ES5; nothing here touches window or document when the file is loaded.
//   evwWords(W, locale)   the words as evoOpen() takes them (x.words). W: { name: text }, the chart's words with a page's own among them, or
//                         null for the English; locale: for the figures.
var EVW_WORDS = [
  ["vwTitle", "Make a video of this chart", "title of the window where a reader makes a short video file from a chart"],
  ["vwClose", "Close the video window", "accessible name of the × button of the window that makes videos of a chart"],
  ["vwWhich", "Picture or video", "accessible name of the pair of buttons Picture and Video in the window that shares a chart"],
  ["vwVideo", "Video", "one of two choices in the window that shares a chart: Picture or Video; keep short"],
  ["vwWhat", "What the video shows", "heading over a list of kinds of video: Full turn, Sway, Play the period ..."],
  ["vwKindsTurn", "Full turn", "a kind of video: the 3D chart turns once all the way round; keep short"],
  ["vwKindsSway", "Sway", "a kind of video: the 3D chart swings gently from side to side; keep short"],
  ["vwKindsPlay", "Play the period", "a kind of video: the prices of the period on the chart appear one after another, as in a film; keep short"],
  ["vwKindsRace", "Race", "a kind of video: the lines of several compared markets are drawn at the same time, as in a race; keep short"],
  ["vwKindsSession", "Play the last session", "a kind of video: the prices of the last trading day appear one after another; keep short"],
  ["vwKindsFrom", "Play from here", "a kind of video: starts at a day the reader picks on the chart and shows how the price went on; keep short"],
  ["vwKindsTrade", "Play the trade", "a kind of video: the price from shortly before a trade was opened to shortly after it was closed; keep short"],
  ["vwAboutTurn", "Once all the way round. The end joins the start.", "what the video 'Full turn' shows; the video can play over and over without a visible cut"],
  ["vwAboutSway", "Gently from side to side, so dates and prices stay readable.", "what the video 'Sway' shows"],
  ["vwAboutPlay", "The bars appear one by one, with the date and the change since the start.", "what the video 'Play the period' shows; bars: the candles or points of the chart"],
  ["vwAboutRace", "The compared markets start together. Which one gets ahead?", "what the video 'Race' shows"],
  ["vwAboutSession", "The last trading day, bar by bar.", "what the video 'Play the last session' shows; bar: a candle or point of the chart, here of some minutes each"],
  ["vwAboutDay", "The last 24 hours, bar by bar.", "what the video 'Play the last session' shows for a market that never closes, as a coin"],
  ["vwAboutFrom", "Pick a starting point. Your drawings are there, and then comes what happened next.", "what the video 'Play from here' shows; drawings: the lines the reader drew on the chart"],
  ["vwAboutTrade", "From shortly before the first buy or sell to shortly after the last.", "what the video 'Play the trade' shows; buy, sell: the trades marked on the chart"],
  ["vwFrom", "Starting point", "label of a slider that picks the day where the video 'Play from here' starts"],
  ["vwLook", "2D or 3D", "heading over the buttons 3D and 2D: whether a video shows the flat chart or the one in three dimensions"],
  ["vwShape", "Shape", "heading over the buttons Tall, Square and Wide: the shape of a video's picture"],
  ["vwTall", "Tall", "a choice of a video's shape: higher than wide, as a phone held upright; keep short"],
  ["vwTallTip", "For Reels, TikTok and Shorts.", "tooltip of the button Tall; the names of apps that show upright videos stay as they are"],
  ["vwLength", "Length", "heading over the buttons 6 s, 10 s, 15 s and 30 s: how long a video is"],
  ["vwSec", "{n} s", "a video's length on a small button; s: the short sign for seconds in your language; {n}: 6, 10, 15 or 30"],
  ["vwColours", "Colours", "heading over the buttons Light and Dark: the colours of a video"],
  ["vwPlay", "Play preview", "button: starts the small preview of a video"],
  ["vwPause", "Pause preview", "button: stops the small preview of a video for a while"],
  ["vwMake", "Make video", "button: starts making the video file; keep short"],
  ["vwCancel", "Cancel", "button that stops the making of a video"],
  ["vwMaking", "Making the video: {share}", "shown while a video is being made; {share}: how much is done, as '45%'"],
  ["vwCancelled", "Cancelled. Nothing was saved.", "said after Cancel stopped the making of a video"],
  ["vwReady", "Your video is ready: {sec} s, {size}, {mb} MB.", "said when a video has been made; {sec}: seconds (s: the short sign for them in your language); {size}: '1080 × 1920'; {mb}: megabytes"],
  ["vwSave", "Save video", "button beside 'Save picture' on a chart: opens a window that makes a video of the chart"],
  ["vwSaved", "The video was saved.", "said after Save video"],
  ["vwAsked", "Your browser was asked to save the video. If no file appears, this page does not allow it.", "said after Save video in place of 'The video was saved.', where the chart stands inside another website's page and nobody can tell whether the browser saved the file"],
  ["vwPhone", "To keep it among your photos, press “Share with an app” and choose to save the video.", "under the buttons of a finished video on a phone; “Share with an app” is the button above, translated as there"],
  ["vwWebm", "This browser makes WebM videos, which some apps do not take.", "a caution in the window that makes videos; WebM is the name of a kind of video file"],
  ["vwLive", "This browser makes the video while it plays, so keep this page open until it is ready.", "a caution in the window that makes videos, for browsers that cannot work ahead"],
  ["vwNone", "This browser cannot make videos. The picture still works.", "in the window that makes videos of a chart; the picture: the other choice, a still picture of the chart"],
  ["vwFailed", "The video could not be made. Try again, or choose a shorter one.", "said when the making of a video failed"],
  ["vwLeft", "The page was left while the video was being made. Make it again and keep the page open.", "said when the making of a video stopped because the reader went to another tab or app"],
  ["vwBars", "Loading the prices.", "shown for a moment in the window that makes videos of a chart"],
  ["vwNoBars", "The prices of the last session are not available right now.", "said in the window that makes videos, for 'Play the last session'"],
  ["vwAlt", "Preview: {kind}, {name}", "accessible name of a video's preview; {kind}: 'Full turn'; {name}: the market or the chart, as 'Bitcoin'"]
];
function evwWords(W, locale) {
  var out = { kinds: {}, about: {} }, k, m, name;
  function num(v, dp, pct) {
    var o = { minimumFractionDigits: dp, maximumFractionDigits: dp };
    if (pct) o.style = "percent";
    try { return new Intl.NumberFormat(locale || "en", o).format(v); } catch (e) { return new Intl.NumberFormat("en", o).format(v); }
  }
  function low(s) { return s.charAt(0).toLowerCase() + s.slice(1); }
  function filled(text, x) { return text.replace(/\{(\w+)\}/g, function (all, n) { return x.hasOwnProperty(n) ? x[n] : all; }); }
  for (k = 0; k < EVW_WORDS.length; k++) {
    name = EVW_WORDS[k][0].slice(2);
    m = /^(Kinds|About)(.+)$/.exec(name);
    (m ? out[low(m[1])] : out)[low(m ? m[2] : name)] = (W && W[EVW_WORDS[k][0]]) || EVW_WORDS[k][1];
  }
  var sec = out.sec, making = out.making, ready = out.ready, alt = out.alt;
  out.sec = function (n) { return filled(sec, { n: num(n, 0) }); };
  out.making = function (n) { return filled(making, { share: num(n / 100, 0, true) }); };
  out.ready = function (s, w, h, mb) { return filled(ready, { sec: num(s, 0), size: w + " \u00d7 " + h, mb: num(mb, 1) }); };
  out.alt = function (kind, of) { return filled(alt, { kind: kind, name: of }); };
  return out;
}

export { EVW_WORDS, evwWords };
