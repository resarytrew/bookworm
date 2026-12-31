<h1 align="center"><img src="public/bookworm-192.png" width="32" alt=""> Bookworm</h1>

<p align="center">
  <strong>Bookworm is a 3D, offline-first reader for PDF, EPUB, FB2, TXT and CBZ. It runs in your browser and keeps your library on your device by default. You can write notes by hand, search scanned pages with local OCR and optionally sync your reading progress and annotations across devices.</strong>
</p>

<p align="center">
  <a href="https://resarytrew.github.io/bookworm/"><img src="docs/images/open.svg" width="154" alt="Open Bookworm in your browser"></a>
  <a href="#choose-your-edition"><img src="docs/images/download.svg" width="154" alt="Compare editions and download Bookworm"></a>
  <a href="#watch-the-bookworm-demo"><img src="docs/images/demo.svg" width="154" alt="Watch the demo"></a>
  <a href="docs/press.md"><img src="docs/images/media.svg" width="154" alt="Press and media"></a>
</p>

<p align="center">
  <a href="https://github.com/resarytrew/bookworm/releases/latest"><img src="https://img.shields.io/github/v/release/resarytrew/bookworm?label=Release&amp;color=24493e" alt="Latest stable release"></a>
  <a href="https://github.com/resarytrew/bookworm/actions/workflows/pages.yml"><img src="https://github.com/resarytrew/bookworm/actions/workflows/pages.yml/badge.svg" alt="Build and deploy Bookworm"></a>
  <a href="https://nodejs.org/"><img src="https://img.shields.io/badge/Node.js-24-417e38" alt="Node.js 24"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-eed6ab" alt="MIT license"></a>
</p>

<p align="center">
  <strong>In the press</strong><br>
  <a href="https://www.tomshardware.com/software/applications/open-source-web-app-turns-pdfs-and-epubs-into-3d-books-you-can-leaf-through-in-a-browser-bookworm-supports-annotations-bookmarks-and-encrypted-multi-device-sync">Tom’s&nbsp;Hardware</a>&thinsp;·&thinsp;<a href="https://windowsforum.com/news/bookworm-brings-3d-page-turns-to-pdf-and-epub-reading-with-browser-storage-caveats.458715/?amp=1">Windows&nbsp;Forum</a>&thinsp;·&thinsp;<a href="https://forgepc.co.uk/news/bookworm-open-source-3d-ebook-reader-browser">Forge&nbsp;PC</a>&thinsp;·&thinsp;<a href="https://4pda.to/2026/12/28/464962/onlajn_chitalka_bookworm_prevraschaet_obychnye_elektronnye_knigi_v_tryokhmernye/">4PDA</a>&thinsp;·&thinsp;<a href="https://lockergnome.com/bookworm-3d-browser-book-bending-pages-pull-chain-lamp/">LockerGnome</a><br>
  <a href="https://www.matricedigitale.it/2026/12/28/bookworm-lettore-ebook-pdf-epub-3d-open-source/">Matrice&nbsp;Digitale</a>&thinsp;·&thinsp;<a href="https://techbytes.app/posts/bookworm-is-a-3d-pdf-reader/">Tech&nbsp;Bytes</a>&thinsp;·&thinsp;<a href="https://gadgetsnow.indiatimes.com/tech-news/bookworm-turns-pdfs-and-epubs-into-3d-books-inside-a-web-browser/articleshow/137105420.cms">Gadgets&nbsp;Now</a>&thinsp;·&thinsp;<a href="https://xerj.org/science/bookworm-3d-pdf-reader">XERJ</a>&thinsp;·&thinsp;<a href="https://lifehacker.ru/chitalka-bookworm/">Лайфхакер</a><br>
  <a href="https://hi-tech.mail.ru/news/164821-bookworm-prevraschaet-pdf-i-epub-v-trehmernye-knigi-pryamo-v/">Hi-Tech&nbsp;Mail</a>&thinsp;·&thinsp;<a href="https://zoom.cnews.ru/lenta/post/bookworm_prevrasaet_ploskie_pdf_i_epub_v_obemnye_3d-knigi_pramo_v_brauzere">ZOOM.CNews</a>&thinsp;·&thinsp;<a href="https://trashbox.ru/link/2026-12-27-bookworm">Trashbox.ru</a>&thinsp;·&thinsp;<a href="https://www.larevuegeek.com/articles/actualites-bookworm-transforme-vos-pdf-et-epub-en-livres-3d-dans-le-navigateur-article152460">LaRevueGeek</a>&thinsp;·&thinsp;<a href="https://mezha.net/ua/news/mezha-fb7898295e5293a7a0021cc7_bookworm_peretvoryuie_pdf/">Межа</a>
</p>

<p align="center">
  <a href="https://resarytrew.github.io/bookworm/"><img src="docs/bookworm-preview.gif" width="768" alt="A physics textbook opens on the wooden shelf and its pages bend as the reader turns them"></a>
</p>

<p align="center">
  <a href="#key-features">Key features</a> · <a href="#quick-start">Quick start</a> · <a href="#library-and-formats">Formats</a> · <a href="#privacy-by-default">Storage and privacy</a> · <a href="#development">Development</a>
</p>

## Key features

[What's new in Bookworm 1.2.0](docs/releases/v1.2.0.md)

- **3D reading:** Drag a page to turn it, or pull it back halfway. You can adjust the curl, paper texture, lighting and sound.
- **Bookshelf:** Browse your shelves in 3D, take a closer look at a cover or sort your books into collections.
- **Calibre and Z-Library:** Import books from Calibre or other OPDS catalogs. To search and download books from [Z-Library](docs/zlibrary.md), run `zlib opds` on the same machine as your private Bookworm Next.js server.
- **Read aloud:** Pick one of eight English voices and set the reading speed. Bookworm generates the audio on your device.
- **OCR:** Search scanned pages and save a searchable PDF. Bookworm recognizes the text on your device.
- **Notes and drawings:** Write in the margins, highlight a passage or underline a sentence. You can also restore earlier versions of your notes.
- **Reading history:** Return to your place, revisit recent pages and see estimated reading time. Page visits and reading pace stay in this browser.
- **Optional sync:** The hosted reader uses AES-GCM to encrypt your progress and annotations on your device before sending them to Firestore. If you use a self-hosted PostgreSQL server, its operator can read that data. Book files stay on your device either way.
- **Offline reading:** Once Bookworm finishes setting up offline access, you can open the app and read your books without an internet connection.
- **File formats:** Bookworm reads PDF, EPUB, FB2, TXT and CBZ files. If you have the same book in several formats, you can keep them together under one entry.
- **Book map:** Browse page previews or jump to a chapter or annotation. Pin a page to glance back at a map or diagram without losing your place.

## Quick start

[Open Bookworm](https://resarytrew.github.io/bookworm/) in a browser with WebGL 2. No account is required. Drop a book onto the shelf or choose **Add sample book** on an empty shelf, then select **Open book**.

To keep a diagram handy while you read, press **F** on its page. Turn a few pages with **→**, then hold **Q** to see the diagram. Release **Q** to go back to the passage you were reading. On a touchscreen, tap the pin in the top bar, then tap its page number to peek. [How page pins work](docs/reading.md#hold-a-page-with-a-virtual-finger)

## Reading and annotation

| While reading | What to try |
| --- | --- |
| [Turn the page](docs/reading.md#turning-pages-in-3d) | Drag a page sideways or tap the outer edge. You can even catch a turning page and pull it back. Adjust the page curl, desk lighting and sound, or enable **Reduce motion** for instant turns. |
| [Read a dense page](docs/reading.md#smart-zoom) | Double-tap a column or figure to zoom in. Press **D** for a single page or **T** for reflowed text with adjustable type and spacing. Pages without text keep their images. |
| [Mark a passage](docs/reading.md#reading-and-annotation) | Press **H** and drag to highlight, **U** to underline or **N** to leave a note. Draw directly on the page with a pen or pencil. |
| [Find your place](docs/reading.md#book-map) | Press **M** to see thumbnails of the spreads and your marks. After following a search result or an internal PDF link, press **R** to return. |
| [Review your notes](docs/storage.md#note-history-and-conflicts) | Open **Contents and notes** to revisit bookmarks and annotations. Use note history to recover an earlier version. |

<p align="center">
  <a href="docs/images/notes.png"><img src="docs/images/notes-thumb.jpg" width="48%" alt="A highlighted passage and a margin note on an open spread"></a>
  <a href="docs/images/book-map.png"><img src="docs/images/book-map-thumb.jpg" width="48%" alt="The book map groups facing pages and shows the current page"></a>
</p>

### Read aloud with Tiny Voca English

Open an English book, select the **headphones** beside the page slider and press **Play**. Bookworm highlights the current sentence and turns the pages for you. In text mode, it scrolls along with the narration. For scanned pages, run [English OCR](#search-scanned-books) first.

The [Tiny Voca English](https://huggingface.co/oddadmix/tiny-voca-english) text-to-speech (TTS) model offers eight voices in four styles: Story, Assistant, News and Promo. Choose a speed from 0.75× to 1.5×. If you change the voice or speed, Bookworm restarts the current sentence. If playback is paused, the change takes effect when you resume.

The first playback downloads about **40 MB** from the Bookworm host, including the 21.4 MB ONNX model, pronunciation dictionary and WebAssembly runtime. The installed app caches these files for offline reading. Speech is generated on your CPU, and the text and audio stay in your browser.

The model supports English only. Bookworm currently spells out unfamiliar words, reads numbers digit by digit and splits sentences at page breaks. See the [reading guide](docs/reading.md#read-aloud) for playback controls and the [model card](https://huggingface.co/oddadmix/tiny-voca-english#license) for the Apache 2.0 license and dictionary credits.

### Search scanned books

Open **Search → Recognize scans** and choose the visible pages or the whole book. You can keep reading while Bookworm recognizes the text. Search for a phrase, copy a selection or highlight words on the original scan.

[OCR runs in the browser](src/lib/client/ocr.ts) and supports English, French, German, Italian, Russian and Spanish. The interface is available in the same six languages. Recognition results stay on this device and are excluded from sync and backups. To keep a searchable copy, choose **[Download searchable PDF](docs/reading.md#export-a-searchable-pdf)**. Open the exported file in a PDF viewer and search for a word from the scan with **Ctrl+F** or **⌘F**. The original file stays unchanged.

## Library and formats

Bookworm accepts [DRM-free files up to 300 MiB each](docs/reading.md#supported-formats). Remove PDF password protection before import. Large scans can exceed the memory available on a phone.

| Format | How Bookworm displays it |
| --- | --- |
| PDF | Preserves the original pages, including diagrams, equations and scans. |
| EPUB, FB2 | Lays out the text for the 3D book and places embedded illustrations on separate pages. |
| TXT | Paginates plain text and uses the filename as the title. |
| CBZ | Displays one image per page in numerical filename order, so `2.jpg` comes before `10.jpg`. |

- **[Import in batches](docs/reading.md#sources-and-collections).** Drop several files onto the shelf, link a read-only Calibre folder or browse a Calibre server or OPDS catalog. Bookworm recognizes identical files even after you rename them.
- **[Group formats](docs/reading.md#keep-several-formats-on-one-card).** Keep the PDF and EPUB of a title on one card. Each file has its own reading position and annotations.
- **[Create a smart shelf](docs/reading.md#smart-shelves).** Save a rule such as “unread books added in the last 30 days” or filter by series, genre and tags.
- **[Review duplicates](docs/reading.md#review-duplicates).** Compare editions before combining their details. You can also [look up missing covers and publication details](docs/reading.md#fill-metadata) in Open Library.

## Privacy by default

Bookworm stores imported books and reading data in this browser’s IndexedDB. Before going offline, open **About Bookworm** and wait for **Bookworm is ready for offline use**. Check this in the browser or installed app you plan to use.

> **Keep the original files.** Clearing site data removes local books and unsynced edits. Only a full library backup includes the books themselves.

| Goal | What to use |
| --- | --- |
| Continue on another device | [Enable sync](docs/storage.md#sync-across-devices) and add the same unmodified file on both devices. The hosted reader encrypts progress and annotations on your device before sending them to Firestore. Book files stay local. |
| Move a library | [Back up and restore](docs/storage.md#full-library-backup) a password-protected `.bookworm` archive with books, progress and annotations. Lost passwords cannot be recovered. |
| Transfer notes for one book | [Save JSON](docs/storage.md#portable-backups) and import it alongside the original book. JSON exports are unencrypted. For a readable outline, export Markdown. |

[Offline installation](docs/storage.md#install-bookworm-and-read-offline) · [Note history and recovery](docs/storage.md#note-history-and-conflicts) · [Privacy](PRIVACY.md) · [Security](SECURITY.md)

## Watch the Bookworm demo

https://github.com/user-attachments/assets/a03b2edc-7f04-478e-ae2b-09d0d530532b

Follow a physics textbook from import to the next reading session. The interface and captions are in Russian. Turn on sound to hear the pages and pen. [Watch the MP4](https://resarytrew.github.io/bookworm/bookworm-demo.mp4) · [Scene guide](docs/press.md#video-guide) · [Screenshots](docs/press.md#screenshots)

## Choose your edition

Find the [latest published ZIPs](https://github.com/resarytrew/bookworm/releases/latest) for self-hosting or [open the public reader](https://resarytrew.github.io/bookworm/). All three editions include the 3D reader, offline OCR, annotations and encrypted library backups.

| Edition | Best for | OPDS & Open Library | GitHub version checks | Download · v1.1.0 |
| :--- | :--- | :---: | :---: | :--- |
| **Standard** | Browsing catalogs and following releases | Included | Opt-in | [Standard ZIP ↓](https://github.com/resarytrew/bookworm/releases/download/v1.1.0/bookworm-v1.1.0-static-root.zip) |
| **No Checks** | Managing updates yourself while keeping catalogs | Included | Disabled | [No Checks ZIP ↓](https://github.com/resarytrew/bookworm/releases/download/v1.1.0/bookworm-v1.1.0-no-checks-static-root.zip) |
| **Private** | Reading from your own files with local tools | Omitted | Disabled | [Private ZIP ↓](https://github.com/resarytrew/bookworm/releases/download/v1.1.0/bookworm-v1.1.0-private-static-root.zip) |

Extract the ZIP at the root of your HTTPS site. Each ZIP runs without a database or Firebase setup. For a subdirectory or your own sync service, see the [deployment guide](docs/development.md#deployment).

[Release notes](https://github.com/resarytrew/bookworm/releases/tag/v1.1.0) · [All releases](https://github.com/resarytrew/bookworm/releases) · [Source code for v1.1.0](https://github.com/resarytrew/bookworm/tree/v1.1.0)

## Development

Use **Node.js 24** and npm. The development server uses PGlite in `.folio-db/` when `DATABASE_URL` is unset.

```sh
git clone https://github.com/resarytrew/bookworm.git
cd bookworm
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). To test offline installation, use a production build.

For a local production preview, run `npm run build` and `npm run preview:local`. Open [127.0.0.1:3000](http://127.0.0.1:3000). This single-process preview binds to loopback and keeps sync data in `.folio-db-preview/`, separate from the development database. It ignores `DATABASE_URL`. Hosted deployments should use `npm start` with PostgreSQL.

The first development start or build downloads the pinned [Tiny Voca English](https://huggingface.co/oddadmix/tiny-voca-english) model and dictionary, checks their SHA-256 digests and stores them in `prototype/tts/assets/`. Subsequent builds reuse those files. Readers download the voice pack only when they start [Read aloud](docs/reading.md#read-aloud).

| Command | What it checks or builds |
| --- | --- |
| `npm test` | [Reader and backup](tests/reader.test.mjs), [annotation](tests/annotation.test.mjs), [translation](tests/language.test.mjs) and [update](tests/updates.test.mjs) tests |
| `npm run typecheck` | TypeScript checks |
| `npm run build:pages` | Static site in `site/out/` under `/bookworm` by default |
| `npm run build:private` | Private edition for the domain root |
| `npm run build` | Next.js server edition. Run `npm start` to serve it. |

With Chrome installed and the default static build in place, run [the format tests](tests/formats.mjs) to check imports, page turns and pinned references, or [the OCR tests](tests/ocr.mjs) to check recognition and searchable PDF export. See [browser test commands](docs/development.md#browser-tests).

The [release workflow](.github/workflows/release.yml) also [checks network requests](tests/release-privacy.mjs) for each ZIP.

## Architecture

Bookworm uses Next.js and React for the library and reading tools. Three.js renders the shelf, desk and book. Both the static site and the server edition use the same reader.

| Stage | How it works |
| --- | --- |
| [Import](src/lib/client/importBooks.ts) | Read the file in chunks and match its contents against books already on the device. |
| [Organize](docs/architecture.md#catalogs-and-book-identity) | Refresh source details, compare possible duplicates and evaluate saved shelf rules on the device. |
| [Layout](src/lib/client/books.ts) | PDF.js preserves PDF pages. The [layout engine](src/lib/client/flow.ts) paginates EPUB, FB2 and TXT. Each CBZ image becomes a page. |
| [Render](src/lib/client/pageStore.ts) | Compose pages and marks on canvases, then use them as textures on the [turning sheets](src/lib/three/BookScene.ts). |
| [Recognize text](src/lib/client/ocr.ts) | Run Tesseract.js in browser workers. Search a scan, highlight text or [export a searchable PDF](docs/reading.md#export-a-searchable-pdf). |
| [Read aloud](src/lib/client/narration.ts) | Map sentences to page coordinates, synthesize the next sentence in a [worker](prototype/tts/worker.mjs) with ONNX Runtime Web and play 24 kHz audio through Web Audio. |

[Explore the architecture](docs/architecture.md) · [Page geometry](src/lib/three/pageShape.ts) · [Reader controls](src/components/reader/Reader.tsx)

For server sync with PostgreSQL, see [Hosting your own sync service](docs/development.md#hosting-your-own-sync-service). The optional [Z-Library integration](docs/zlibrary.md) requires a private Next.js server.

## Documentation and license

[Reading guide](docs/reading.md) · [Keyboard shortcuts](docs/reading.md#keyboard-shortcuts) · [Storage and sync](docs/storage.md) · [Press kit](docs/press.md) · [Media coverage](docs/press.md#coverage) · [Report an issue](https://github.com/resarytrew/bookworm/issues)

Bookworm’s original code and documentation are available under the [MIT License](LICENSE). © 2026 Resarytrew. [Third-party software and fonts](public/third-party-notices.txt) and the books shown in the demo retain their own terms.
