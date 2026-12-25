# Privacy policy: Rewind for Twitch

_Last updated: 25 December 2026_

Rewind for Twitch (the "extension", also published on GitHub as Twitch Rewind) is a browser extension
that adds a rewind seek bar to Twitch live streams. This page explains what data it handles.

## Summary

- The extension does not collect, sell or share any personal data.
- It has no servers of its own, no analytics and no tracking.
- Everything it stores stays on your computer, in your browser.

## What the extension uses, and why

**Your Twitch session token.** If you are signed in to Twitch, the extension reads the `auth-token`
cookie of `twitch.tv` and sends it only to Twitch's own API (`gql.twitch.tv`), only to request a
playback token for a VOD or for the live stream, so that subscribers can rewind subscriber-only VODs exactly as the Twitch
website would. It is never stored by the extension and never sent anywhere else.

**Settings.** Your preferences (which chat to show while rewinding, volume, quality, local rewind
limits) are saved in the `localStorage` of `twitch.tv`, on your computer.

**Local rewind recordings.** When no VOD of the stream is available to you, the extension records the live
stream and its public chat while you watch, so you can rewind it. When Twitch has a recording of the
stream but does not list it yet, only the chat is recorded. The recording is saved in your browser's
IndexedDB storage for `twitch.tv`, on your computer only. It is deleted automatically when the channel
starts a new stream, after 12 hours without use, or when the size limit is reached. You can delete it
at any time by clearing the site data of `twitch.tv`.

## Network requests

The extension only talks to Twitch:

- `gql.twitch.tv`: stream and VOD information, playback tokens, VOD chat and badges;
- `usher.ttvnw.net` and Twitch's video CDN: the video of the VOD or of the live stream;
- `irc-ws.chat.twitch.tv`: an anonymous, read-only chat connection, used to record the chat when
  there is no listed VOD;
- `static-cdn.jtvnw.net`: emote and badge images.

No data is sent to the developer or to any third party.

## Changes

If this policy changes, the new version will be published at this address with a new date.

## Contact

For questions, open an issue at <https://github.com/vaccie/twitch-rewind/issues>.
