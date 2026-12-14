# PageMate user guide

Everything PageMate can do, feature by feature. New here? Read the [quick start](../README.md#quick-start) first. To install, see
[installing](install.md); for what it reads and sends, see [privacy and permissions](privacy.md).

**Contents:** [The toolbox and reading aloud](#the-toolbox-and-reading-aloud) · [Settings](#settings) · [Translate](#translate-text-and-pages) · [Save a page as a document](#save-a-page-as-a-document) ·
[Notes](#notes-highlight-annotate-export-as-markdown) · [Capture & seal](#capture--seal-evidence) · [Web page with playable videos](#web-page-with-playable-videos) ·
[Download images](#download-images) · [audio](#download-audio) · [video](#download-a-video) · [Investigate](#investigate) · [Screenshots](#screenshots) ·
[Record the screen](#record-the-screen) · [Share](#share) · [Firefox and other systems](#firefox-chrome-edge-and-the-three-systems) ·
[Troubleshooting](#troubleshooting) · [Privacy](#privacy)

## The toolbox and reading aloud

- Click the toolbar icon to show the **toolbox**: a small panel of icons, one for each thing PageMate does (Read aloud, Notes, Save page,
  Video, Audio, Images, Screenshot, Record screen, Investigate, Look up, Archive, Share). It floats in the corner of the page, **drag its title
  bar to move it** (it remembers where), it stays in front and stays open (even when you go to another page in the tab) until you close it
  with **×**, **Esc**, or by clicking the toolbar icon again. On browser pages that extensions can't touch (the new-tab page, `chrome://` pages and so on), the same tools open in a small window instead. That window has an **Icons only** button, so you can show it as the same small icon grid as the toolbox, and **With names** to switch back; it remembers your choice.
  Right-clicking the icon lists the same tools as a menu.
- **Inside the toolbox:** *Screenshot* (area / visible / whole page, then Copy / Save / Notes / Edit… on the card it shows), *Look up*, *Archive*,
  *Share*, **Record screen** (its controls replace the icons until you go back) and the shortcut list work right in the box. The other tools open
  in their **own small window** (not a browser tab): Save page, Video / Audio / Images downloads, Investigate, the screenshot editor and
  All my notes. Read aloud and Notes use their own
  floating player and sidebar.
- **From the keyboard:** each icon shows a letter; press it to start that tool (R read aloud, N notes, S save page, V video, U audio,
  M images, C screenshot then A / V / W for area / visible / whole page, E record, I investigate, L look up, A archive, H share,
  O all my notes). Arrow keys move between icons, Enter starts one, Esc goes back and then closes. The **keyboard** button (or ?) lists them all.
- **Shortcuts that work anywhere:** every tool, and the toolbox itself, has a slot on your browser's shortcuts page: `chrome://extensions/shortcuts`
  (`edge://`, `brave://`… in other browsers), or in Firefox *Add-ons Manager → ⚙ → Manage Extension Shortcuts*. The keyboard panel's button opens it.
  Alt+Shift+R (read), P (pause), S (save page) and V (video) come ready-made; browsers allow only four defaults, so set the
  rest yourself. A good pattern: give the toolbox one key, then press a letter.
- **Read aloud** (or Alt+Shift+R, which skips the toolbox) reads the page from where you're scrolled. Choosing it again, or pressing
  Alt+Shift+R again, closes the reader.
- With text selected, Read aloud / Alt+Shift+R reads just the selection. You can also right-click → **Read selection aloud**
  (works inside embedded frames and text boxes too).
- Alt+Shift+P pauses / resumes. Pausing for as long as you like is fine.
- Hold Alt and click a paragraph to jump there. If your desktop uses Alt+click to move windows (common on Linux),
  press the **⌖** button in the player and then click the paragraph instead. Esc cancels.
- Going to another page in the same tab (a "Next" button, a link, or a single-page-app route change) keeps reading
  on the new page. If you were paused, the new page opens paused. Turn this off in settings under **Reading**.
- The player can be dragged by its title bar. The speed button cycles 0.8×–2×; the settings page has a finer slider.

If a keyboard shortcut doesn't work, another program or your desktop may be using the same keys: set a different one on the shortcuts page above.
On a Mac, **Alt** means the **Option** (⌥) key.

## Settings

Open Settings from the right-click menu on the toolbar icon (*Options*), or the **Settings** button in the toolbox. It has these sections:

1. **Your Kokoro server**: the address of the server that speaks the text, and a **Connect** button that asks the browser for access to that one address.
2. **Voice and speed**: pick a voice, **Preview** it, and set the reading speed.
3. **Reading**: whether reading carries on when you go to another page in the same tab.
4. **Saving pages and videos**: **Allow saving…** (the one-time access to the sites you save from and to your Downloads folder), the folder videos go into,
   and whether PageMate notices video addresses as pages load.
5. **Notes**: whether your highlights come back automatically on pages you have annotated.
6. **Investigating, screenshots and evidence**: copying each screenshot automatically, noting each page's response headers (memory only), your own lookup links,
   the **trusted-timestamp server** (with presets), the **signing key** for sealed captures, and **Sharing** (your Mastodon server, default hashtags,
   removing tracking codes from shared links).
7. **Translation**: which translator to use, its address and key, the language to translate into, and whether to translate before reading aloud.

Changes apply straight away. The settings page also has a short how-to list.

## Translate text and pages

Translation is optional. Until you choose a translator in Settings (*7. Translation*), nothing is translated and nothing is sent anywhere.

**Choose a translator**

- **LibreTranslate** (private, recommended): a server you run, for example `docker run -p 5000:5000 libretranslate/libretranslate`. Enter its address
  (`http://localhost:5000`), add an API key only if it needs one (the key stays in this browser and is not synced), and click **Allow and test**:
  the browser asks for access to that one address, and PageMate translates a test sentence. Any translator with the same `/translate` API works.
  It must support automatic source-language detection (`"source": "auto"`), which current LibreTranslate releases do.
- **Google Translate** (online): no setup beyond **Allow and test**, but every word you translate is **sent to Google**. It uses Google's free web
  endpoint, which isn't an official service: Google may limit it ("limiting requests") or change it. Use LibreTranslate for anything private.

Pick the language to **translate into** (English unless you change it). PageMate tells the translator to work out the original language itself.

**Speed.** LibreTranslate runs on your CPU unless you give it a graphics card, so a long page can take a while. PageMate already tells it which language
the page is in (so it doesn't detect it for every piece of text). The biggest gain is an NVIDIA GPU: run the `libretranslate/libretranslate:latest-cuda`
image with GPU access (with Docker, `--gpus all`). Loading only the languages you need (`--load-only es,en`) also helps.
PageMate itself helps in three ways. A long page is translated **as you scroll**: the part on and near the screen first, the rest when you get to it,
so you only wait for what you read (very short remainders are just done straight away). Translations are **saved on this device**, so a page or a site
you come back to (its menus and footers repeat on every page) translates at once; this is on by default and can be switched off or cleared in Settings →
*7. Translation* (it keeps only the translated text, never the original or page addresses, and nothing from private windows). And **Requests at once**
(default 3) in the same section sets how many pieces go to the translator together: a server with a GPU or many cores is often quicker at 6 to 8.

**Translate selected text.** Select it, right-click, **Translate selection** (or use the shortcut). A card appears next to the text:
*Spanish → English*, the translation, and **Copy**, **Read aloud** (speaks the translation with your Kokoro voice) and **Close**. Esc also closes it.

**Translate a page.** Right-click the page or the toolbar icon, **Translate this page**. The visible text is translated first, then the rest, with a
progress banner and a **Stop** button. The page keeps its layout: links, formatting and buttons stay where they are, and only the words change.
Code, form fields and anything marked `translate="no"` or `class="notranslate"` are left alone. Afterwards the banner says what was done and offers
**Show original** / **Show translation**; choosing **Translate this page** again does the same switch. Text the page adds later (feeds, single-page
apps) is translated as it appears. If the page is already in your language, PageMate says so and changes nothing. Reload the page to undo everything.

**Translate a whole site as you browse.** Right-click the page (or the toolbar icon) and choose **Always translate this site**. The browser asks
whether PageMate may use that one site; after you allow it, the current page is translated and so is every page you open on that site and its subdomains
(for example `www.example.com` and `fr.example.com`), without clicking anything. A page that is already in your language is left alone with no message, and
the "Translated" banner disappears after a few seconds (use **Translate this page** from the right-click menu to switch between the original and the translation).
You can also type a site into **Add a site** in Settings → *7. Translation* (use this if your browser ever refuses the prompt from the menu).
To stop, choose the same menu entry again (it then reads *Stop translating this site automatically*), or press **Remove** next to the site in Settings →
*7. Translation* → *Sites translated automatically*. Stopping gives back the site permission PageMate asked for.
The translator you chose still decides where the text goes; with Google, every page of that site is sent to Google as you browse it.

**Shortcut.** *Translate the selection, or this page* has a slot on your browser's shortcuts page (no key by default): with text selected it
translates the selection, otherwise the page.

**Read a foreign page in English.** Tick *When I read a page aloud that isn't in this language, translate it first*. When you then read a page or a
selection aloud, PageMate checks its language (the browser's own offline detector, falling back to the page's `lang`). If it differs, the text is
translated before it goes to the Kokoro server, so an English voice speaks English. The page itself is unchanged and the highlight still follows the
original paragraphs; the player's footer says *Reading a translation from Spanish*. If the translator can't be reached, nothing is spoken (rather
than reading foreign text in the wrong voice) and the player says why. The whole page is translated before reading starts, so a long page takes a
moment (longer on a slow translator); translations are remembered (see *Speed*), so reading it again is quick. Keep the target language on English unless
your Kokoro voice speaks another language.

**Good to know.** Machine translation can be wrong: check anything important. Short fragments (single buttons, menu items) are translated without
their surroundings and can come out odd. Text inside embedded frames isn't translated. See [privacy](privacy.md#when-you-translate) for what is sent where.

## Save a page as a document

Right-click the toolbar icon → **Save page as PDF / Word / Markdown…** (or Alt+Shift+S, the **Save page** button in the
player, or right-click on the page). A tab opens with a live preview and options:

- **What to save** – the whole page (menus, sidebars and cookie banners are left out) or just the text you selected.
- **Format** – **PDF** (opens your browser's print window: choose *Save as PDF*; text stays selectable and ♯ ♭ 日本語
  etc. come out right), **Word (.docx)** (editable: real headings, lists, tables, links and pictures) or
  **Markdown** (with images bundled in a `.zip`, or linked to their original addresses).
- **Images** and **videos** can be included or left out. A video in a document is a thumbnail plus a link; the video
  files themselves come from the *Download a video* tab.
- Paper size (Letter / A4) and whether to print the source address and date.

The first time, click **Allow** on that page: the extension needs access to the sites you save from (to read the page and
fetch its pictures) and to the Downloads folder. It still only touches a page when you ask it to.

## Notes: highlight, annotate, export as Markdown

Select text on any page, then right-click → **Highlight selection** (or **Highlight and add a note…**), or right-click the
toolbar icon → **Notes for this page**. A small bar appears next to selected text with four colors:
**Key term**, **Evidence**, **Question** and **Verify**, and a ✎ Note button.

- **The sidebar** lists every highlight on the page, in page order. Click one to jump to it; add a note and `#tags`,
  change its label, search or filter by label or tag, and write a note for the whole page at the top.
- **Highlights are anchored to the text, not to the page's layout.** Each one is remembered as the exact words plus a few
  words before and after, so it survives the page being rearranged, text being added above it, and small edits to the
  passage itself. If a passage is gone, its note stays, marked "isn't on the page right now"; you can re-attach it to new
  text. Nothing is ever deleted behind your back.
- **Highlights come back automatically** the next time you open that page (once you've allowed access under *Saving pages
  and videos*; the extension only checks whether you have notes for that exact address).
- **Export as Markdown** (the main export): the ⤓ button in the sidebar. The file has YAML front matter (title, source,
  tags), your page note, and each highlight as a quote with your note, `#tags`, and an **"Open this passage"** link that
  jumps straight back to the highlighted text in the browser. Order the file by position on the page, or grouped by label.
  It opens cleanly in Obsidian, Logseq, Typora, GitHub, etc. You can also **copy** the Markdown or save a **.json backup**.
- **My notes** (right-click the toolbar icon → *All my notes…*): every page with notes, searchable by text, note or tag;
  export one page, or several at once as a .zip (one file per page plus an index); backup and restore.
- Notes are stored **only in this browser** (no account, no upload). Back them up from *My notes*.
- Limits: highlights work in the page itself, not inside embedded frames or PDFs; the highlighted text must be selectable text.

### More you can do with notes

- **Cases / folders:** type a case name under the page note (e.g. *Harmony II / Exam 2*, or a matter name). *My notes* groups
  and filters by case, and exports list pages under their case.
- **Citations:** **Cite…** fills in author, title, site and date from the page's own details (you can correct them) and gives
  you **APA 7, MLA 9 or Chicago 17**, ready to copy. Choose a style in the ⤓ menu to add a *Citation* section to exports.
  Always check a generated citation against your style guide.
- **Video and audio notes:** on a page with a video, **⏱ Note at current time** adds a note at the playing position (or type a
  time like `12:35`). Click a video note to jump the video there. In Markdown/Word it appears with a **Play at 12:35** link to the
  video file. (Players inside embedded frames can't be controlled, but you can still type a time.)
- **Flashcards for Anki:** ⤓ → *highlight → note* (front = highlight, back = your note) or *fill-in-the-blank* (the highlighted
  words are hidden inside their own sentence). Import the `.txt` with Anki's *File → Import*; deck, card type and tags are set
  in the file, and re-importing updates cards instead of duplicating them.
- **Read my notes aloud:** the 🔊 button reads the page's highlights and notes with your Kokoro voice.
- **Word and PDF:** in *My notes*, choose *Word (.docx)* or *PDF* instead of Markdown (or ⤓ → *Word / PDF…* from the sidebar).
- **Highlights inside saved pages:** on the Save tab, **My highlights and notes** puts your highlights (with numbered references)
  and a notes list into the **PDF** and the **offline web page**. In the offline page, video notes link to the downloaded video.

## Capture & seal (evidence)

Save tab → **Capture (evidence)** makes a sealed record of a page for legal, investigative or research use. You get one .zip:
the page as the browser holds it (`capture.mhtml`), its readable text, your notes, and **manifest.json**, **SHA256SUMS** and
**chain-of-custody.md**: when it was captured (UTC), by whom, the address, the browser, the case, your note, and a SHA-256
fingerprint of every file. Check a package any time with `sha256sum -c SHA256SUMS` (a changed byte fails). The *My notes* page keeps
a **capture log** you can export as a spreadsheet.

Choose what goes in:

| Option | Adds | Notes |
|---|---|---|
| Full-page screenshot | `screenshot.png` | Switches to the page for a moment, scrolls and stitches. Needs "all sites" access. |
| Page details | `page-details.json`, `headers.json`, `entities.csv` | How the page was served (server, IP, security headers; **cookie values and credentials are removed**), its metadata, technologies, other sites it loads from, hidden text, HTML comments, and every email, phone, domain, IP, handle and hash on it. |
| My trail for this case | `trail.csv` | Pages you visited for this case, if you turned the [Trail](#investigate) on. |
| Sign with this browser's key | `manifest.sig`, `signer-public-key.pem` | An ECDSA P-256 signature over `manifest.json`. Proves the manifest is unchanged and came from the holder of that key. The key is made on first use and stays in this browser; note its fingerprint (Settings) with the person it belongs to. |
| Trusted timestamp (RFC 3161) | `timestamp.tsr`, `timestamp.tsq` | An independent time-stamping authority (FreeTSA, DigiCert, Sectigo, or your own) signs the manifest's fingerprint. **Only that fingerprint is sent, not the page.** This replaces "the time is my computer's clock" with the authority's time. |

Signatures and timestamps are checked with plain `openssl`; the exact commands are written into `chain-of-custody.md`:

```bash
sha256sum -c SHA256SUMS
openssl dgst -sha256 -verify signer-public-key.pem -signature manifest.sig manifest.json      # Verified OK
openssl ts -verify -data manifest.json -in timestamp.tsr -CAfile <authority-root.pem>        # Verification: OK
```

If the timestamp server can't be reached, the capture is still sealed, and the chain-of-custody record says plainly that a
timestamp was requested and not obtained.

**Know the limits.** Without a trusted timestamp the time is your computer's clock; without a signature the files are
fingerprinted, not signed. Even with both, they show *the manifest existed then, from that key*, not that the page looked the same
to everyone else. Keep the *manifest fingerprint* shown after capture somewhere independent of the package (an email to yourself,
a case system, a notary). A snapshot may miss content that loads later or differs per visitor. This is a careful record, not legal
advice; ask your own counsel what a court will accept.

## Web page with playable videos

In the Save tab choose **Web page with playable videos**. You get a folder in your Downloads (or one .zip) with
`index.html`, an `images/` folder and a `videos/` folder. Open `index.html` in any browser and the videos play inside
the page, offline. Streams are converted to MP4 so every browser can play them; subtitles come along. Videos that can't
be downloaded (DRM, or a site that needs the page's own login) stay as a thumbnail and link, and the status line says
which and why. The saved page contains no scripts and can't contact anyone.

## Download images

Right-click the toolbar icon → **Download images from this page…**, or right-click an image → **Save this image…**
(it jumps straight to that image). You get a gallery of everything on the page: normal images, `srcset` / `<picture>`
versions (the largest is used), lazy-loaded images, CSS background images and the page's preview image. Where a
thumbnail links to a full-size file (a lightbox), the **full-size** file is saved. Filter by size or by words in the
description / file name, tick the ones you want, and save them as separate files or one .zip. **Show on page**
highlights where an image came from.

## Download audio

Right-click the toolbar icon → **Download audio from this page…** (or right-click an audio player). It lists audio
players and links to audio files (.mp3, .m4a, .wav …). Every **video** on the page is also offered as **Save sound only**:
the original sound is saved as `.m4a` with no re-encoding, so nothing is lost. Handy for lectures you want to listen to.

## Download a video

Right-click the toolbar icon → **Download a video from this page…** (or Alt+Shift+V, the **Video** button in the player,
or right-click directly on a video → **Download this video…**, which jumps straight to that video in the list).

- The tab lists every video file and stream it can find on the page, including ones inside embedded players.
  **Show on page** highlights the one a row belongs to. Rename the file, pick a quality for streams, and press
  **Download**. Files go to `Downloads / PageMate Archive / <page title> /` (both names are changeable).
- Works with plain video files (MP4, WebM…) and HLS (`.m3u8`) streams, including ordinary encrypted HLS. Sites that
  only serve a video when it is requested "from the player page" are handled. Subtitles are saved too when the player
  has them.
- **Vimeo** players are read directly: the whole video is listed as soon as you open the Download tab (with access allowed),
  without playing it, so there is no need to watch it through.
- If you press play and nothing shows up, press **Rescan page**. If the video began playing before you allowed
  access, reload the page, press play, then rescan.
- **Streams are converted to MP4 automatically** (tick box on the Download tab). The video is re-wrapped, not
  re-encoded, so quality is exactly what was downloaded and it plays almost everywhere. If a video uses a format that
  can't be re-wrapped, the original `.ts` is saved instead and the row says why (`.ts` plays in VLC / mpv; convert with
  `ffmpeg -i video.ts -c copy video.mp4`). Streams that keep the sound in a separate file (Vimeo's do) are combined into one MP4; if they can't be, you get two files and the row tells you how to merge them.
- **Convert .ts files you already have** with the button on the Download tab. Pick them and the MP4s land in your archive folder.
  Very large files (over about 1.5 GB) are too big to convert inside the browser; use the ffmpeg command for those.
- **Not supported:** videos protected with DRM (a licence-key system) are refused rather than worked around, DASH
  (`.mpd`) streams, and live streams. For DASH and other odd cases, **Copy yt-dlp command** gives you a command that
  reuses your browser's login.
- Only save videos you are entitled to keep, e.g. course material you're enrolled in, for your own use.

## Investigate

Open it from the right-click menu (**Investigate this page…**, **Look up “…”**, **Reverse image search**, **Archive this page**, **Share…**),
from the toolbar icon's right-click menu, or with a shortcut you set on your browser's shortcuts page. It has tabs:

- **Look up**: paste or select anything: a web address, domain, IP, email, file hash, `@handle`, phone number, map coordinates,
  CVE, Bitcoin/Ethereum address, AS number, MAC address or analytics id. PageMate recognises it and lists matching places to look
  it up (search engines, VirusTotal, urlscan, crt.sh, RDAP/WHOIS, Shodan/Censys, AbuseIPDB, blockchain explorers, maps, profile pages…).
  They are **plain links that open in a new tab**; PageMate sends nothing itself. Addresses written as `hxxps://evil[.]example[.]com`
  are understood, and **Defang / Refang** convert between that form and a real link. Add your own services in Settings.
- **Page entities**: reads the page and lists every email, phone number, handle, link, domain, IP, hash, CVE, crypto address,
  coordinate and analytics id on it (including in `mailto:`/`tel:` links, metadata, comments and hidden text). Filter, look one up,
  copy, or save as CSV / Markdown. Everything happens in your browser.
- **Images & video**: *Inspect a file* (drop one in, choose one, or fetch by address) shows its **SHA-256**, and its **metadata**: camera,
  time, software, serial numbers, **GPS position** (with map links), XMP/edit history, PNG text, MP4 creation time and location. Notes
  explain what stands out, and remind you that **missing metadata proves nothing** (most platforms strip it) and **present metadata is easy
  to fake**. Also: a magnifier with mirror / invert / contrast / brightness, **error level analysis** (a pointer for where to look, never a
  verdict), **reverse image search** on Google Lens, Bing, Yandex, TinEye and Baidu (by address, or copy-and-paste for files and video
  frames), and **frames from a video** at even intervals.
- **Archive**: links to the Wayback Machine and archive.today for the address; **List saved copies** (asks archive.org); **Save now and
  record the link** (asks the Internet Archive to fetch the page; recorded links are added to your sealed captures of that page).
- **Site profile**: server, IP, status, security headers present / missing, a short list of recognised technologies, analytics and ad-account
  ids (sites sharing one are often run by the same people), other sites the page loads from with known trackers marked, declared metadata and
  JSON-LD, text visitors can't see, and comments left in the HTML. The technology list is deliberately small and can miss things.
- **Search operators**: a form that builds `site:`, `filetype:`, `intitle:`, exact-phrase, `after:` / `before:` searches and opens them in
  Google, Bing, DuckDuckGo, Yandex or Brave, plus ready-made searches (documents on a site, subdomains, mentions elsewhere, a person on professional networks).
- **Share**: see below.
- **Trail**: when switched on for a case, each page you finish loading is noted (time, address, title) in this browser, so you can show what
  you looked at and when. Off by default; needs the optional "tabs" permission; never records private windows; export as CSV. It is a log, not proof on its own.

What it deliberately does not do: scrape social networks, look people up in bulk, identify faces, search breached-credential lists, or hide that
you are a browser. Lookups are links you open yourself. Check what you find: automated matching has false positives.

## Screenshots

Right-click → **Screenshot** (or the toolbar icon's menu, or a shortcut you set for "Screenshot: select an area"):

- **Selected area**: drag a rectangle; Esc cancels.
- **Visible part of the page**.
- **Whole page**: scrolls and stitches. Sticky headers appear once, at the top; the page is put back as it was. Pages taller than a browser can
  draw in one image (about 16,000 pixels) are cut off, and the viewer says so. Scrolling areas *inside* a page (single-page apps with their own
  scrollbars) are captured as shown, not scrolled.

The screenshot opens in a viewer where you can **mark it up** (box, arrow, highlighter, text), **Redact** (solid black) or **Pixelate**, **crop**,
undo, then **save as PNG or JPEG**, **copy** it, **share** it, or **seal it as evidence**. Marks are drawn on top of an untouched original; saved
and copied images have them burned in, so a redaction really removes what is under it. A sealed screenshot package holds the original, the marked
version if you made one, the page address and headers, and the usual manifest, fingerprints and chain of custody, with the optional signature and
trusted timestamp.

**What happens to a screenshot.** Nothing is saved or copied until you choose. Save PNG / JPEG writes a file to Downloads; **Copy image**
puts it on the clipboard to paste with Ctrl+V (tick **Copy each new screenshot automatically**, here or in Settings, to have that done for you
the moment it is taken); **Save to Notes** files it (with an optional caption) under that page in *All my notes*, where you can open, copy,
save or delete it later. Pictures filed there live in this browser and are not part of the text backup or the Markdown / Word export.
The viewer keeps the picture only while its tab is open: **closing the tab deletes it** (leftovers, for example after a crash, are swept
after a day), and it **warns before you close with marks or a crop that haven't been saved, copied, shared, filed or sealed**.
Reloading the viewer is fine.

## Record the screen

**Camera and voice (for teaching).** In the toolbox recorder (or the **Recorder window**, which keeps recording across page changes) pick what to record:
*Screen*, **Screen + camera in a corner**, *Camera only*, or *Microphone only (sound)*. With *Screen + camera* the whole screen is recorded and your
camera appears as a circle or square in the corner you pick (small, medium or large), so you can narrate while showing the screen and mouse moves. Tick
**Include my microphone** to be heard; it is mixed with any tab sound. The browser asks to use the camera and microphone the first time. Camera and
screen are combined into one picture while recording (the separate pictures are not kept), and the recording's details file says so. If the camera
can't be used, a screen recording carries on without it.

**Check your camera and microphone first.** When the camera or microphone is in use, press **Check camera & mic** (or *Check microphone*) before you start: the box shows what your camera sees and a level bar that moves as you speak, so you can see how you look and confirm you are heard. Starting the recording then uses that same camera and microphone (no second prompt), and the picture and level bar stay in the box while you record and during the countdown. Nothing is recorded or played back during the check, and closing the box turns the camera off.

In the toolbox the browser's camera and microphone prompts belong to the page you are on, and a page in the background may update the corner picture less smoothly than the Recorder window does.

Choose the **Record** icon in the toolbox (or press **E** in it, or use the right-click menu / a shortcut). The icons are **replaced by the
recorder, right in the small box**: tick the options, press **Start recording**, and the browser's own picker asks what to share: a whole
screen, one window or one tab. Pick a **tab** to capture its sound too. Options: screen/tab sound, **microphone** (mixed into the same track;
the browser asks permission), a 3-second countdown, a quality level, and **WebM** (most reliable) or **MP4** where your browser can make it.
The back arrow (or Esc) returns to the tool icons; neither ever stops a recording by accident.

While recording the box shows a clock and the size so far, with **Pause** (P) and **Stop** (S); paused time is left out of the length. You
can scroll and use the page, and the browser's own "Stop sharing" bar also ends it. **Reloading or leaving the page ends the recording**,
because the box is part of that page, so the browser asks before you leave. For a recording that must survive page changes, use **Recorder
window** (a button in the box; it is also what opens on browser pages, where the box can't appear), which records from its own window.
When it stops, the box shows the length and size with **Save**, **Seal…** (a small form: case, your name, signing, a trusted timestamp)
and **Discard**; an unsaved recording asks before it is thrown away. A **sealed** package holds the recording exactly as the browser made it, a `recording-info.json` (when it started and stopped, how long, what kind of
surface was shared, whether sound and microphone were on, the browser), the SHA-256 manifest and chain of custody, and the optional signature
and trusted timestamp, like any other sealed capture.

**Playing it on Linux.** Chrome-family browsers mark every WebM recording "may contain alpha", and GStreamer-based players (GNOME Videos /
Showtime on Fedora, Ubuntu…) then refuse it with a "missing codec" message. PageMate clears that one header flag when a recording finishes
(the picture and sound are untouched; `recording-info.json` lists the change), so new recordings open normally. For a recording made by an
older version, either open it in VLC or mpv (not GStreamer-based), or make a playable copy (the original is not touched):

```
python3 -c "import sys;b=bytearray(open(sys.argv[1],'rb').read());i=b[:4096].find(b'\\x53\\xc0\\x81\\x01');assert i>=0,'flag not found';b[i+3]=0;open(sys.argv[2],'wb').write(b)" "My recording.webm" "My recording (playable).webm"
```

Things to know: the file is **not re-encoded** (apart from that one flag byte). WebM files from browsers usually have no duration header, so some players show no length or
can't jump around; the length PageMate shows is measured. The recording is held in memory until you save it (it warns past 1.5 GB), and
**closing the page (or the recorder window) discards it**. Nothing is uploaded, and no extra permission is needed. A trusted timestamp from the box needs the timestamp server allowed once (Settings → *Allow*). Only record what you're entitled to: other
people's calls, windows and private messages may be covered by consent and privacy laws where you live.

## Share

Right-click → **Share…** (or the **Share** tab). Edit the link, a comment and a quote (your selection is filled in), choose hashtags, and
click a service: **X, Bluesky, Mastodon** (your own server), **Threads, Reddit, LinkedIn, Facebook, Telegram, WhatsApp, Hacker News, email**.
Each opens that service's own sharing window with the text filled in; you still press Post there. PageMate has no accounts, posts nothing and
keeps nothing. It **removes tracking codes** (`utm_…`, `fbclid`, `gclid` …) from the link, keeps the text inside each service's length limit,
and **warns** when a link looks private: a signed or token address, a local address, a sign-in or account page. **Share image…** in the
screenshot viewer uses your device's share sheet where available; elsewhere the social buttons copy the picture first so you can paste it into the post.
Think before sharing anything that could identify a source, a victim or a private person.

## Firefox, Chrome, Edge… and the three systems

The same features exist in every browser; these are the differences.

- **Firefox** has no way to save a page as one MHTML file, so a *sealed capture* contains `capture.html` (the page's HTML as it was when
  you sealed it, with scripts switched off and links pointing at the original site) in place of `capture.mhtml`. The screenshot, the readable
  text, the details and the fingerprints are the same, and `chain-of-custody.md` says which file you have. Firefox also can't record the
  computer's or a tab's sound in most setups (the microphone works), and it keeps the audio for reading aloud in its background page.
- **Chrome, Edge, Brave, Opera, Vivaldi** share one package and behave the same; only the address of the extensions page changes (`edge://extensions`…).
- **Windows, macOS, Linux:** the files you save and the sealed packages are the same everywhere. On a Mac, Alt is Option (⌥). The first screen
  recording on macOS needs *System Settings → Privacy & Security → Screen Recording* switched on for your browser (then restart the browser).
  To check a sealed package: Linux `sha256sum -c SHA256SUMS`; macOS `shasum -a 256 -c SHA256SUMS`; Windows PowerShell `Get-FileHash <file>` and
  compare with the line in `SHA256SUMS`.

## Troubleshooting

- **"Can't reach your Kokoro server"**: check that the Kokoro server is running, that
  `http://<server-ip>:8880/web` opens in the browser, and that you're on the home network or VPN.
  Fix it, then press play in the player to retry.
- **Nothing happens on some pages / the icon shows a red "!"**: browsers don't let extensions run on built-in pages
  (`brave://…`, `about:…`, the Web Store, Mozilla's add-on site, the PDF viewer). Everything else works.
- **It reads menus or misses text**: select the text you want and use **Read selection aloud**.
- **"Set up translation first" / translation does nothing**: open Settings → *7. Translation*, choose a translator, and click **Allow and test**. A message
  such as "Can't reach your translation server" means the address is wrong or the server is off; "limiting requests" (Google) means to wait or use LibreTranslate.
- **A page in another language sounds like gibberish when read aloud**: the voice is reading the original words. Turn on *translate it first* in the translation settings.
- **After updating the files**: click the reload arrow on the extension card in `brave://extensions` (Firefox: load the add-on again in `about:debugging`).
  Pages that were already open keep working; open the toolbox and choose **Read aloud** (or press Alt+Shift+R) to bring the player back.
- **Reading stopped after following a link to another site**: the extension only gets access to the site you
  started it on. Choose **Read aloud** (or press Alt+Shift+R) on the new site to keep going.

## Privacy

Short version: page text goes only to the Kokoro server address you set (and, if you turn translation on, only to the translator you choose); saving, notes, screenshots, recording, investigating and sealing
all happen in your browser; lookups, archives and share buttons are links you click. The full list of what is read, what leaves your
browser and why each permission is requested is in **[privacy and permissions](privacy.md)**.
