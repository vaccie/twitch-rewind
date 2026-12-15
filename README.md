<div align="center">

<img src="assets/banner.svg" alt="Twitch Rewind: seek back in any Twitch live stream, then jump back to live." width="100%">

[![Release](https://img.shields.io/github/v/release/vaccie/twitch-rewind)](https://github.com/vaccie/twitch-rewind/releases/latest)
![Manifest V3](https://img.shields.io/badge/Manifest-V3-9147FF?logo=googlechrome&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?logo=javascript&logoColor=black)
![hls.js](https://img.shields.io/badge/hls.js-1.5.20-555)
![License: MIT](https://img.shields.io/badge/License-MIT-blue)

</div>

Twitch Rewind adds a seek bar to Twitch live streams. Click anywhere on it to watch that moment again,
then press **Back to live** to return to the stream. While you are behind, you can keep the live chat or
show the chat from the moment you are watching.

Twitch has its own Stream Rewind, but only on channels where the streamer turned it on. Twitch Rewind
works on any live stream whose channel saves VODs.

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

## Installation

The extension is not in the Chrome Web Store.

1. Download [`twitch-rewind-<version>.zip` from the latest release](https://github.com/vaccie/twitch-rewind/releases/latest)
   and unzip it, or clone this repository.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and pick the unzipped folder (the `extension` folder if you cloned the repo).
4. Reload Twitch.

It works in Chrome, Edge, Brave, Opera and other Chromium browsers. It does not update itself: repeat
with each release.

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
The **Chat** button switches between the VOD chat and the live chat. The interface is in Italian when
the browser is in Italian, in English otherwise.

Settings are kept in `localStorage` on `twitch.tv`:

| Key           | Meaning                                         |
| ------------- | ----------------------------------------------- |
| `trw-chat`    | Chat shown while rewinding: `"vod"` or `"live"` |
| `trw-quality` | Last quality picked (height in pixels, or `-1` for Auto) |
| `trw-volume`  | Volume of the rewind player                     |
| `trw-muted`   | Whether the rewind player is muted              |

## Limitations

- Channels that don't save VODs can't be rewound.
- Sub-only VODs can be rewound only if you are subscribed and signed in. The extension does not get
  around that restriction.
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
  and close the rewind player, `ChatReplay` loads and shows the VOD chat.
- `extension/content.css`: styles, all prefixed with `trw-`.
- `extension/vendor/hls.min.js`: the unmodified hls.js release build.

To try a change, edit the files, click the reload button of the extension in `chrome://extensions`,
then reload Twitch.

To make a release, bump `version` in `manifest.json`, zip the contents of `extension/` as
`twitch-rewind-<version>.zip` and attach it to a GitHub release tagged `v<version>`.

## Network requests and side effects

- `https://gql.twitch.tv/gql`: stream and VOD info, the VOD access token, VOD comments and badges, with
  the public Client-ID of the Twitch website. Your `auth-token` cookie is sent only with the access token
  request, and only to `gql.twitch.tv`.
- `https://usher.ttvnw.net` and Twitch's VOD CDN: the VOD playlists and segments, only while the rewind
  player is open.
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

The extension only plays VODs that Twitch already makes available to you in your own browser. It does
not download, host or redistribute any Twitch content, and it does not bypass DRM, encryption or
subscriber-only restrictions.

Use it at your own risk. Twitch may change its site at any time so that the extension stops working.
The software is provided "as is", without warranty of any kind (see the [license](LICENSE)).

## License

[MIT](LICENSE)
