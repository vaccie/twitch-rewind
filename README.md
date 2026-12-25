<div align="center">

<img src="assets/banner.svg" alt="Twitch Rewind: seek back in any Twitch live stream, then jump back to live." width="100%">

[![Chrome Web Store](https://img.shields.io/chrome-web-store/v/kkdpmmlillpfgbfogifadnhhkblhiacp?label=Chrome%20Web%20Store&logo=googlechrome&logoColor=white)](https://chromewebstore.google.com/detail/rewind-for-twitch/kkdpmmlillpfgbfogifadnhhkblhiacp)
[![Release](https://img.shields.io/github/v/release/vaccie/twitch-rewind)](https://github.com/vaccie/twitch-rewind/releases/latest)
![Manifest V3](https://img.shields.io/badge/Manifest-V3-9147FF?logo=googlechrome&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?logo=javascript&logoColor=black)
![hls.js](https://img.shields.io/badge/hls.js-1.5.20-555)
![License: MIT](https://img.shields.io/badge/License-MIT-blue)

</div>

Twitch Rewind adds a seek bar to Twitch live streams. Click anywhere on it to watch that moment again,
then press **Back to live** to return to the stream. While you are behind, you can keep the live chat or
show the chat from the moment you are watching.

Twitch has its own Stream Rewind, but it only works if you are subscribed to the channel; when Twitch shows
its own bar, this extension hides its one so you don't get two. Twitch Rewind
works on any live stream whose channel saves VODs, back to the start of the stream, even when Twitch does
not list the VOD of the stream in progress yet; if the VODs are for
subscribers only, it does too when you are subscribed and signed in. On channels that **don't** save VODs,
or keep them for subscribers when you aren't one, it falls back to a **local rewind**: it records the
stream in your browser while you watch, so you can still go back over the part you have seen since you
opened the channel. The recording is kept on disk, so it survives a reload, a closed tab or a
visit to another channel, and each channel keeps its own.

## How it works

1. When a channel saves VODs, Twitch records the stream while it is still live: the VOD already exists,
   with the status `RECORDING`, and its HLS playlist is an `EVENT` playlist that grows as the stream goes on.
2. On a channel page (`twitch.tv/<channel>`), the extension asks GQL for `user.stream.archiveVideo`,
   which gives the id of that VOD and the time it started. It asks again every 60 seconds, so a new
   stream (and a new VOD) is picked up without reloading the page.
3. It then asks GQL for a `videoPlaybackAccessToken` for the VOD and loads the master playlist from
   `usher.ttvnw.net/vod/<id>.m3u8`. If you are signed in, the token is first asked with your login
   (so subscribers can rewind sub-only VODs), then as a signed-out viewer. If Twitch refuses both, the
   bar says the rewind is not available.
4. The seek bar sits over Twitch's player controls and shows up when the mouse moves on the player.
   Its end is the live point (now minus the VOD start time). The hatched part at the end is what Twitch
   has not written to the VOD yet, usually under a minute. A click less than 40 seconds from the live
   point does nothing: you are already live.
5. A click further back opens the rewind player on top of Twitch's: a `<video>` played with
   [hls.js](https://github.com/video-dev/hls.js) from that point. Twitch's player is not touched. It
   keeps playing the live stream underneath, muted. **Back to live** (or `L`) removes the rewind player
   and restores the sound as it was, so going back is instant and never asks Twitch for a new stream
   (and a new pre-roll).
6. In the rewind player, the VOD chat is drawn over Twitch's chat column, in sync with the video. It is
   read from GQL with `video.comments(contentOffsetSeconds)`, which returns about 60 messages starting
   a little before the given second; the next request starts from the last message received, and
   messages are de-duplicated by id. Twitch's cursor pagination needs an integrity token, so it is not
   used. Badges come from the global and channel badge sets, emotes from `static-cdn.jtvnw.net`.
7. Seek previews come from the VOD's storyboard (`seekPreviewsURL`). Twitch usually makes them only
   after the stream ends, so during a live the tooltip shows only the time. The extension tries again
   every 5 minutes.

### Recordings Twitch does not list yet

Some channels save VODs, but Twitch does not list the one of the stream in progress (`archiveVideo` is
`null`). Its recording is usually on Twitch's VOD CDN already. In that case the extension:

1. Reads the channel's latest past VODs from GQL and checks, with a normal playback token, that you can
   watch the most recent one. If you can't (for example, it is for subscribers only and you are not
   one), or the channel has no past VODs, it stops here and uses the local rewind. The stream in progress
   is not listed, so this is the best available sign of who its VOD is for.
2. Looks for the recording on the CDN hosts of those past VODs, in the folder named after the channel,
   the stream id and its start time, and plays it from the start of the stream.
3. Records the live chat while the page is open, because the chat of an unlisted VOD can't be requested:
   the chat only goes back to when you opened the page.

If there is no recording, it uses the local rewind.

### Local rewind (channels without VODs)

When a channel does not save VODs (or they are sub-only and you are not subscribed), there is no VOD to
play. The extension then records the live stream itself:

1. It asks GQL for a `streamPlaybackAccessToken` and reads the live master playlist from
   `usher.ttvnw.net/api/channel/hls/<channel>.m3u8`, exactly as the Twitch player would.
2. It polls the chosen rendition's media playlist every two seconds and writes each new segment to
   IndexedDB (database `trw-rewind` on `twitch.tv`), tagged with its `PROGRAM-DATE-TIME`. Only the list
   of segments stays in memory, so RAM use stays low. It keeps a rolling window (2 hours by default) and
   deletes the oldest segments once the window or the size cap is reached. Twitch's stitched ads are
   detected and left out.
3. The seek bar runs from the oldest recorded moment to the live point, and the rewind player is fed
   from the recording through a custom hls.js loader (a sliding live playlist with `MEDIA-SEQUENCE` /
   `DISCONTINUITY-SEQUENCE`, so positions stay correct as old segments fall off).
4. The chat is recorded too, over an anonymous read-only IRC connection
   (`wss://irc-ws.chat.twitch.tv`), saved with the video and replayed in sync with it.

Each recording belongs to one channel and one stream. Only the channel you have open is recorded: when
you come back to a channel during the same stream, what was recorded before is still there. The time
the page was closed (and any ad break) is a hole in the recording, drawn hatched on the seek bar; a click
inside a hole jumps to its end, and playback skips over it. If the same channel is open in two tabs, only
one of them records (a Web Lock per recording) and the other reads what it writes.

Recordings are deleted when the same channel starts a new stream, when they have not been touched for
12 hours, and, oldest first, when all of them together pass the total cap (4 GB by default). If
IndexedDB is not available (for example, storage is blocked for `twitch.tv`), the recording is kept in
memory instead, capped at 512 MB, and lost on reload.

This only covers the time you had the channel open: you cannot go back before you first opened it. It
does not recover anything Twitch has not kept, and it does not get around sub-only restrictions.

## Installation

Install **Rewind for Twitch** from the
[Chrome Web Store](https://chromewebstore.google.com/detail/rewind-for-twitch/kkdpmmlillpfgbfogifadnhhkblhiacp).
It works in Chrome, Edge, Brave, Opera and other Chromium browsers, and it updates itself.

### Manual install

To try a version that is not in the store yet, or a change of your own:

1. Download [`twitch-rewind-<version>.zip` from the latest release](https://github.com/vaccie/twitch-rewind/releases/latest)
   and unzip it, or clone this repository.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and pick the unzipped folder (the `extension` folder if you cloned the repo).
4. Reload Twitch.

A manually installed copy does not update itself: repeat with each release. Remove the store version
first, or both will run on Twitch.

## Usage

| Key       | Action                                                              |
| --------- | ------------------------------------------------------------------- |
| `←` / `→` | Back / forward 10 seconds                                           |
| `Space`   | Play / pause                                                        |
| `K`       | Play / pause                                                        |
| `M`       | Mute                                                                |
| `L`       | Back to live                                                        |
| `←` (live) | With the mouse on the player, start the rewind 10 s before the VOD's end |

The rewind player also has volume, speed (1x to 2x, to catch up), quality (up to Source) and fullscreen.
The **Chat** button switches between the VOD chat and the live chat. In local-rewind mode, the quality
menu picks what gets recorded from then on, and the chat panel shows the recorded chat. The interface is
in Italian when the browser is in Italian, in English otherwise.

Settings are kept in `localStorage` on `twitch.tv`:

| Key                  | Meaning                                                      |
| -------------------- | ------------------------------------------------------------ |
| `trw-chat`           | Chat shown while rewinding: `"vod"` or `"live"`              |
| `trw-quality`        | Last quality picked for a VOD (height in pixels, or `-1` for Auto) |
| `trw-buffer`         | Whether local rewind is on when there is no VOD (default `true`) |
| `trw-buffer-minutes` | Minutes of stream to keep per channel (default `120`)       |
| `trw-buffer-quality` | Recording height in pixels, or `0` for Source (default `480`) |
| `trw-buffer-mb`      | Size cap of one channel's recording, in MB (default `2048`) |
| `trw-buffer-total-mb` | Size cap of all recordings together, in MB (default `4096`) |
| `trw-volume`  | Volume of the rewind player                     |
| `trw-muted`   | Whether the rewind player is muted              |

## Limitations

- On channels that don't save VODs, the rewind is local and only goes back to when you opened the page.
  Nothing from before that is recoverable, because Twitch never recorded it.
- Local rewind downloads the stream a second time (once for Twitch's player, once for the recording), so
  it uses extra bandwidth, and it takes disk space: about 11 MB per minute at 480p (1.3 GB for two hours),
  about 25 MB per minute at 720p60. Lower `trw-buffer-quality`, `trw-buffer-minutes` or the size caps
  if that is a problem.
- Ad breaks, time with the page closed and network drops are holes in a local recording.
- Clearing the site data of `twitch.tv` deletes the local recordings, and Chrome may delete them on its
  own when the disk is almost full.
- When Twitch does not list the VOD of the stream yet, the video goes back to the start but the chat only
  to when you opened the page.
- Sub-only VODs can be rewound only if you are subscribed and signed in. The extension does not get
  around that restriction; on a sub-only channel it falls back to the local rewind instead.
- The last part of the stream (usually under a minute) is not in the VOD yet.
- On a very busy chat, the VOD chat can miss some messages: each request returns about 60 of them.
- Seek previews are usually missing while the stream is live.
- The extension relies on Twitch's GQL fields and on a few page selectors
  (`.video-player__container`, `.chat-shell`). Twitch can change them at any time; if something breaks,
  open an [issue](https://github.com/vaccie/twitch-rewind/issues).

## Development

There is no build step. The extension is plain JavaScript and CSS:

- `extension/manifest.json`: Manifest V3, no permissions, one content script on `https://www.twitch.tv/*`.
- `extension/content.js`: everything else. `Session` follows the channel page (Twitch is a single-page
  app, so the URL is checked every 500 ms), `createSeekBar` draws the bar, `enterRewind` / `goLive` open
  and close the rewind player, `ChatReplay` loads and shows the VOD chat. `LiveBuffer` records the live
  stream to IndexedDB (`RecDB`) for channels without a usable VOD and serves it back to hls.js, and `ChatRecorder`
  records the live chat over IRC for that case.
- `extension/content.css`: styles, all prefixed with `trw-`.
- `extension/vendor/hls.min.js`: the unmodified hls.js release build.

To try a change, edit the files, click the reload button of the extension in `chrome://extensions`,
then reload Twitch.

To make a release, bump `version` in `manifest.json`, zip the contents of `extension/` as
`twitch-rewind-<version>.zip` and attach it to a GitHub release tagged `v<version>`. Upload the same
zip to the Chrome Web Store developer dashboard.

## Network requests and side effects

- `https://gql.twitch.tv/gql`: stream and VOD info, the VOD and live access tokens, VOD comments and
  badges, with the public Client-ID of the Twitch website. Your `auth-token` cookie is sent only with the
  access token requests, and only to `gql.twitch.tv`.
- `https://usher.ttvnw.net` and Twitch's VOD CDN: the VOD playlists and segments, only while the rewind
  player is open.
- When Twitch does not list the VOD of the stream: a few requests to `https://usher.ttvnw.net` and the VOD
  CDN when the page opens, to look for its recording, and the chat connection described below.
- On channels without a usable VOD (local rewind): `https://usher.ttvnw.net` and Twitch's live CDN for the
  live playlists and segments, polled while the page is open; and an anonymous, read-only IRC connection
  to `wss://irc-ws.chat.twitch.tv` (as an anonymous `justinfan` user) to record the chat. The
  recordings are stored in IndexedDB on `twitch.tv`, on your computer only.
- On the page: a seek bar and, while rewinding, a player over Twitch's and a chat panel over Twitch's chat.
  While rewinding, Twitch's video is kept muted. A capture-phase `keydown` listener on `document`
  handles the shortcuts (it ignores keys typed in text fields).
- No other servers, no analytics.

## Credits

Video playback uses [hls.js](https://github.com/video-dev/hls.js) (Apache-2.0), see
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Works well together with [Twitch Adblocker](https://github.com/vaccie/twitch-adblocker).

## Disclaimer

Twitch Rewind is an independent project. It is not affiliated with, endorsed by or sponsored by
Twitch Interactive, Inc. "Twitch" is a trademark of its owner and is used here only to say which
website the extension works with.

The extension plays VODs that Twitch makes available to you in your own browser and, when the VOD of the
stream in progress is not listed yet, its recording on Twitch's CDN, only on channels whose latest VOD
you can watch. It does not download, host or redistribute any Twitch content, and it does not bypass
DRM, encryption or subscriber-only restrictions.

Use it at your own risk. Twitch may change its site at any time so that the extension stops working.
The software is provided "as is", without warranty of any kind (see the [license](LICENSE)).

## License

[MIT](LICENSE)
