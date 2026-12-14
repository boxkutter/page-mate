# Changelog

All notable changes to PageMate. (Versions before the rename were called "Kokoro Page Reader".)

## 1.14.2
- Fixed: **streams that keep their sound in a separate file (Vimeo's do) now download as ONE MP4** with picture and sound together, instead of two files.
  The two parts are copied into one file without re-encoding, so quality is unchanged. If they can't be combined (an unusual format, or "Convert to MP4" is
  unticked), you still get the two files and the same `ffmpeg` command to join them. Videos saved into a document from such streams are combined the same way.

## 1.14.1
- Fixed: **Vimeo videos are now found whole, without playing them.** Vimeo's player only fetches a few seconds at a time, so the video list used to fill up with
  small pieces (each a slice of the video) as you watched. Now, when a page has a Vimeo player (or is a Vimeo page), PageMate reads the player page for the
  video's full stream and lists that one entry straight away, with its real title and length, so you can download the whole video without watching it.
  The pieces seen while playing are no longer listed. Needs access allowed on the Save page, as before. Videos whose owner restricts where they can be
  embedded may still need the page to be open and the video played once, then Rescan.

## 1.14.0
- New: **check your camera and microphone before recording.** With a camera or microphone in the recording, a **Check camera & mic** button (in both the toolbox
  recorder and the Recorder window) shows what your camera sees and a **microphone level bar** that moves as you speak. Starting the recording uses that same
  camera and microphone, so there is no second prompt, and the picture and level bar stay in the box during the countdown and while recording, so you can see
  and hear what is being captured. Nothing is recorded or played back during the check, and closing the box turns the camera off.
- New: the small **toolbox window** that opens on browser pages (where the floating toolbox can't go) has an **Icons only** button, so it can be the same small icon
  grid as the toolbox, and **With names** to go back. It remembers your choice, opens at the right size and resizes itself. Hovering an icon shows its name.
- Fixed: the toolbox recorder showed the word "null" in its Camera only and Voice only views.

## 1.13.0
- New: **the recorder can now record your camera and microphone**, not just the screen. In the Recorder window, *What to record* offers **Screen**,
  **Screen + camera in a corner**, **Camera only** and **Microphone only (sound)**. With *Screen + camera* the whole screen is recorded with your camera
  as a circle or square in the corner you choose (small, medium or large), so you can narrate while showing the screen and the mouse, for teaching. Tick
  *Include my microphone* to be heard (mixed with any tab sound). Your choices are remembered. The two pictures are combined in the browser while
  recording, and `recording-info.json` says so. Nothing is uploaded and no new permission is needed (the browser asks for the camera and microphone).
  The toolbox's small recorder has the same choices (Screen, Screen + camera, Camera only, Voice only); the camera and microphone prompts then come from the page you are on.

## 1.12.0
- Faster on long pages: **translating a page now works on what is near the screen** (about a screenful either side) and translates the rest as you scroll
  towards it, instead of the whole page up front. Short remainders are just translated straight away. *Show original* / *Show translation* work as before.
- **Translations are saved on this device** (IndexedDB), so a page or site you come back to translates at once, with no new request to the translator.
  This matters most with *Always translate this site*, whose menus and footers repeat on every page. Only the translated text is kept, under a one-way
  fingerprint of the original (not the original text, not page addresses); nothing is saved from private windows. Settings → *7. Translation* has an
  on/off tick, a count, and **Clear saved translations**. (Before this, translations lived in memory only.)
- New setting **Requests at once** (1 to 8, default 3): how many pieces of a page go to the translator together. Raise it for a server with a GPU.

## 1.11.2
- Faster with LibreTranslate: translating a page (or reading one translated) now tells the server which language the page is in, which PageMate already
  works out in the browser, instead of `auto`. The server no longer has to detect the language of every piece of text. If a server doesn't take that
  language, PageMate asks again with `auto`. Selections still use `auto`, and Google is unchanged.

## 1.11.1
- Fix: **Always translate this site** could fail with "This function must be called during a user gesture" because the permission request came after a wait
  and the browser no longer saw it as coming from your click. The request is now made first thing. If a browser still refuses from the menu, the message
  says so and points to the new **Add a site** box in Settings → *7. Translation*, where a button click always works.

## 1.11.0
- New: **translate a whole site as you browse.** Right-click a page → **Always translate this site**, and from then on every page you open on that site
  (and its subdomains) is translated as it loads, so following a link no longer drops you back into the original language. Pages already in your language
  are left alone with no message, and the "Translated" banner fades away by itself (**Show original** is there while it shows; right-click →
  *Translate this page* switches too). Choose the same menu entry again, or **Remove** the site in Settings → *7. Translation*, to stop.
- The browser asks permission for each site you turn on (only that site); PageMate gives it back when you stop, unless you had already allowed it for
  something else. The list of sites stays in this browser. A tiny script is registered for just those sites; every other page is untouched.

## 1.10.0
- New: **translation.** Right-click selected text → **Translate selection** for a card with the translation (with **Copy** and **Read aloud**), or right-click
  a page (or the toolbar icon) → **Translate this page** to translate it in place: layout, links and buttons stay as they are, **Show original** switches
  back, and text the page adds later is translated too. A shortcut slot, *Translate the selection, or this page*, is in the browser's shortcuts page.
- New: **translate before reading aloud.** With *When I read a page aloud that isn't in this language, translate it first* ticked, a page or selection in
  another language is translated before it goes to the Kokoro server, so an English voice reads English. The page's language is detected offline by the
  browser; a translator that is down means nothing is spoken rather than the wrong language.
- New: **bring your own translator**, in Settings → *7. Translation*: a **LibreTranslate** server you run (or any server with the same `/translate` API), or
  **Google Translate** online. Nothing is translated or sent anywhere until you choose one; choosing Google says plainly that the text goes to Google. The
  browser is asked for access to that one address only, and an API key stays in this browser (not synced).
- Docs: README, user guide and privacy page describe translation, what is sent where, and its limits. New tests cover the translators (against fake
  servers), batching, and the whole flow in a real browser.

## 1.9.2
- Docs: **README rewritten as a welcome page** (what PageMate does, a quick start, install, everyday use), with the detail moved into new
  **[docs/install.md](docs/install.md)** (every browser and system, updating, uninstalling, building) and **[docs/privacy.md](docs/privacy.md)**
  (what is read, what leaves the browser, every permission). The user guide gained a contents list and a Settings section; CONTRIBUTING,
  SECURITY and the third-party notices were brought up to date for the two packages.
- Fixed: the Settings page said sealed captures always ask for an extra permission; in Firefox they don't.

## 1.9.1
- New: **signed Firefox installs.** `npm run sign:firefox` (or a pushed version tag, in CI) has Mozilla sign the Firefox build as an unlisted
  add-on, giving a `.xpi` that installs permanently in regular Firefox without being listed in the add-ons store. No change to the extension itself.

## 1.9.0
- New: **PageMate for Firefox.** There are now two packages built from the same code: `pagemate-<version>-chromium.zip` (Chrome, Edge, Brave,
  Opera, Vivaldi and other Chromium browsers) and `pagemate-<version>-firefox.zip` (Firefox 128 or newer). Everything works in Firefox:
  reading aloud (the audio plays in Firefox's background page, which a small keep-alive stops Firefox from unloading mid-sentence), the
  toolbox, Save page, downloads, Notes, Investigate, screenshots and Record screen. Install steps for each browser and for Windows, macOS and
  Linux are in the README.
- Changed: in Firefox, a **sealed capture holds `capture.html`** (the page's HTML as it was, with scripts switched off and a `<base>` so
  links point at the original site) instead of `capture.mhtml`, because Firefox can't make MHTML files. The package says which one it
  contains, and the screenshot, text, details and fingerprints are unchanged. Firefox also can't record the computer's or a tab's sound in
  most setups; the microphone works.
- Changed: **"Set or change shortcuts…"** now works in Firefox (it opens Firefox's shortcuts dialog, or says where to find it) and the help text
  names the right page for each browser; on a Mac, Alt is Option.
- New: `node scripts/build.js` builds both packages (and unpacked folders in `dist/`) on Windows, macOS or Linux with only Node.js; it replaces
  `scripts/package.sh`, which needed bash, zip and Python. The zips are reproducible.
- New: `npm run test:firefox` drives the Firefox build in a real Firefox (install, toolbox, reading aloud past Firefox's idle limit, Save page,
  evidence snapshot, screenshot, recorder). The test browser finder now knows the Windows and macOS locations too, and GitHub Actions builds
  and runs the unit tests on all three systems, runs the browser tests, and attaches the packages to a release when a version is tagged.

## 1.8.0
- Fixed: **recordings now play in GNOME's Videos / Showtime and other GStreamer players** (Fedora, Ubuntu…). Chrome-family browsers tag every
  WebM they record as "may contain alpha" even for screen capture; GStreamer then tries to decode an alpha channel that isn't there and the
  player says it lacks a codec. PageMate now clears that one header byte when a recording finishes (the picture and sound are untouched), lists
  the change in the recording's `recording-info.json`, and hashes the final file. To fix a recording made earlier, see the user guide.
- Changed: **clicking the toolbar icon now shows a floating toolbox** in the page instead of starting the reader. It is a small panel of icons
  (Read aloud, Notes, Save page, Video, Audio, Images, Screenshot, Record screen, Investigate, Look up, Archive, Share) that sits in the
  bottom-left corner, **can be dragged anywhere** (it remembers where), **stays in front** and stays open until you close it (×, Esc or the icon
  again), including when you go to another page in the tab. Where the browser doesn't allow that (browser pages, the web store) the same tools
  appear in a small window instead. **Alt+Shift+R still starts / stops reading** (it is now its own shortcut; if you had given the old
  icon-click shortcut a different key, that key now opens the toolbox instead, and you can set a new key for reading). Right-click the icon still
  lists the tools, now including *Read this page aloud*.
- New: **tools run inside the toolbox where they can.** **Screenshot** (selected area / visible part / whole page: the box hides while the
  picture is taken, then shows it as a card with **Copy, Save, Notes and Edit…**), **Record screen** (the icons are replaced by recorder
  controls: options, countdown, clock with Pause / Stop, then Save / Seal… / Discard; the back arrow returns to the icons), **Look up** (filled
  with your selected text), **Archive**, **Share** (quotes your selection) and **Shortcuts** all work in the box. The other tools open in their
  **own small window, not a browser tab** (Save page, Video / Audio / Images downloads, Investigate, the screenshot editor, All my notes);
  browser tabs are now used
  only for Settings and for the outside sites that lookups, archives and sharing open. The reader and Notes keep their own floating player /
  sidebar.
- New: **keyboard control of the toolbox.** Each icon shows its letter (R read aloud, N notes, S save page, V video, U audio, M images,
  C screenshot, E record, I investigate, L look up, A archive, H share, O all my notes); press it to start that tool. Arrow keys move between
  icons, Enter starts one, Esc goes back, then closes. The **keyboard** button (or ?) lists every letter and every browser-wide shortcut and opens
  the browser's shortcuts page to set them. Every tool now has a shortcut slot (including *Open the toolbox*), though browsers allow only four
  to come with a default key.
- New: **screenshots can be filed with your notes** (*Save to Notes*, with an optional caption). They appear under the page in *All my notes*
  (open, copy, save, delete) and are not part of the text backup.
- New: **copy each screenshot automatically** as soon as it is taken (off by default; in the viewer or Settings; asks for the clipboard permission).
- Changed: a screenshot is **deleted from the browser when its viewer tab is closed** (anything left over is swept after a day), and the viewer
  **warns before closing with marks or a crop you haven't saved, copied or filed**.
- Fixed: stopping the screen share during the recorder's countdown now cancels instead of recording nothing; closing the recorder with an unsaved
  recording asks first.

## 1.7.0
- New: **Investigate** (right-click → *Investigate this page…*, *Look up “…”*): **Look up** anything (address, domain, IP, email, hash, @handle,
  phone, coordinates, CVE, wallet, AS number, MAC, analytics id) in many services as plain links, with **defang / refang** and your own services;
  **Page entities** (everything on a page, CSV / Markdown); **Images & video** (EXIF / GPS / XMP / MP4 metadata, SHA-256, magnifier, error level
  analysis, reverse image search, video frames); **Archive** (Wayback Machine, archive.today); **Site profile** (headers, technologies,
  trackers, analytics ids, hidden text, comments); **Search operators** builder; **Trail** (optional log of pages visited for a case).
- New: **Screenshots**: selected area, visible part, or whole page (stitched), with box / arrow / highlight / text, **redact**, pixelate, crop,
  save PNG / JPEG, copy, share, or **seal as evidence**.
- New: **Record screen**: a whole screen, one window or one tab (and its sound, plus optional microphone) to a WebM or MP4 file, with pause,
  countdown, quality and frame-rate choices; save it or **seal it as evidence** (signed / trusted-timestamped like any capture). No new permission. It runs in the toolbox; a recording made
  there ends if you reload or leave the page (the browser asks first), so there is also a **Recorder window** for long, multi-page sessions.
  The Settings page has an **Allow** button for the timestamp server, which the toolbox's recorder needs before it can add a timestamp.
- New: **Share** to X, Bluesky, Mastodon, Threads, Reddit, LinkedIn, Facebook, Telegram, WhatsApp, Hacker News and email, with tracking codes
  removed, length limits respected and warnings for private-looking links. Nothing is posted for you.
- Evidence: sealed packages can now include a **full-page screenshot**, **response headers** (cookie values removed), **page details**,
  **entities**, the case's **trail**, and recorded **archive links**; and can be **signed** (ECDSA P-256) and given an independent **RFC 3161 trusted
  timestamp**. Both verify with plain `openssl`; commands are in `chain-of-custody.md`. A failed timestamp request is reported, never hidden.
- Fixed: the Save page's left-hand options card could be taller than the window with its button out of reach; it now scrolls.
- New optional permissions: `tabs` (only for the Trail) and, on request, archive.org, a timestamp server, or the site hosting a file you fetch.

## 1.6.0
- **Renamed to PageMate** (was "Kokoro Page Reader"). Reading aloud still uses your own Kokoro server.
- New: **Cases / folders** for notes; **citations** (APA, MLA, Chicago) from page details; **video and audio notes** with timestamps
  and jump-to; **Anki flashcards** (highlight → note, or fill-in-the-blank); **read my notes aloud**; **Word and PDF** export of notes;
  **highlights and notes inside the saved PDF and offline web page**.
- New: **Capture & seal**: a sealed evidence package with a page snapshot (MHTML), text, notes, SHA-256 manifest, `SHA256SUMS`
  and a chain-of-custody record, plus a capture log. Needs the optional "capture pages" permission, requested the first time.
- Fixed: saving a web page no longer produces console errors from images that were never meant to load.

## 1.5.0
- New: **Notes**: highlight text in four labelled colors, add notes and tags, jump between them in a sidebar, and
  export as **Markdown** (with links back to each passage), copy it, or save a .json backup. Highlights stay attached to
  their words when the page changes and reappear automatically on later visits. **My notes** page for search across pages,
  multi-page export (.zip) and backup / restore.

## 1.4.0
- New: **Web page with playable videos**: a folder (or .zip) with the page, images and the video files, playable offline.
- New: **Download images** tab (gallery, filters, full-size files, files or .zip) and **Download audio** tab
  (audio players and links, plus **sound only** from any video, lossless).
- New: right-click on an image or audio player; Downloads-folder setting shared by the video, image and audio tabs.
- Fixed: files saved from the Save tab could get the wrong extension (e.g. `.txt` for a page, `.mp4` for sound).

## 1.3.0
- New: HLS downloads are converted to **MP4** automatically, losslessly (no re-encoding). Falls back to the original
  `.ts` with an explanation when a file can't be converted.
- New: **Convert .ts files I already have** button on the Download tab.
- The converter is a bundled build of [Mediabunny](https://mediabunny.dev) (MPL-2.0; licence in `extension/vendor/`). Rebuild it
  with `scripts/build-vendor.sh`.

## 1.2.1
- Fixed: saving a page dropped images and text that the site reveals on scroll (they start hidden until scrolled to).
- Fixed: pictures inside buttons (click-to-enlarge thumbnails) were skipped.
- New: Kaltura "click to start" videos (no video element until played) are listed straight away.
- Fixed: images on pre-signed links (e.g. Amazon S3) failed to load.

## 1.2.0
- New: **Save a page** as PDF, Word (.docx) or Markdown, with a live preview and options to include images and videos,
  save only the selection, and choose paper size. Headings, lists, tables, links, code, quotes and captions are kept.
- New: **Download a video** for archiving: finds files and streams on the page (including in embedded players), saves
  MP4/WebM files and HLS streams (with decryption of ordinary encrypted HLS), quality picker, subtitles, resumable
  progress and cancel. Refuses DRM-protected and live streams.
- New: right-click menu on the toolbar icon, on pages, selections and videos; shortcuts Alt+Shift+S / Alt+Shift+V;
  **Save page** and **Video** buttons in the player.
- New permissions, all optional or warning-free: `downloads` and access to all sites are requested only when you click
  **Allow** (neither new always-on permission carries an install warning, so updating shouldn't ask you to re-approve the extension). `webRequest` (to notice video addresses) and
  `declarativeNetRequestWithHostAccess` (to send a video's own page as Referer while downloading) only work once you allow access.

## 1.1.0
- Fixed: pause → resume did nothing after a pause of more than ~30 seconds (the browser was shutting down the
  extension's background worker, and with it the record of which tab was reading).
- Fixed: Alt+click, next/previous and the pause shortcut being ignored for the same reason.
- Fixed: reading silently stopping (with the player still showing "playing") when the page navigated.
- New: keeps reading on the next page in the same tab (can be turned off).
- New: ⌖ "choose where to read from" button, for desktops where Alt+click is taken by the window manager.
- Fixed: "Read selection aloud" doing nothing for text selected inside frames or text boxes.
- Fixed: nothing being read on pages with an invalid `lang` attribute (e.g. `en_US`).
- Fixed: text sitting directly next to paragraphs (e.g. `<div>Intro <p>…</p></div>`), inside `display: contents`
  wrappers, or fading in on scroll was skipped. Pages hidden behind a cookie banner are now read too.
- Fixed: the extension stopping working on open pages after it was updated/reloaded.
- Fixed: speed changed in settings not applying until the next page; speeds like 1.25× cycling wrongly.
- Fixed: "Read again" after reading a selection read the whole page instead.
- Requests to the server now time out (90 s) and are retried once on network errors.
