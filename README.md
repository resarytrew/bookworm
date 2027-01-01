<h1 align="center"><img src="public/bookworm-192.png" width="32" alt=""> Bookworm</h1>

<p align="center">
  <strong>A 3D reading desk for your browser.</strong><br>
  Open books side by side, pull quotes onto the desk and follow each one back to its page.<br>
  PDF, EPUB, FB2, TXT and CBZ · Works offline · No account required
</p>

<p align="center">
  <a href="https://resarytrew.github.io/bookworm/"><img src="docs/images/open.svg" width="154" alt="Open Bookworm in your browser"></a>
  <a href="#choose-your-edition"><img src="docs/images/download.svg" width="154" alt="Compare editions and download Bookworm"></a>
  <a href="https://resarytrew.github.io/bookworm/bookworm-desk.mp4"><img src="docs/images/demo.svg" width="154" alt="Watch the 58-second desk demo"></a>
  <a href="docs/press.md"><img src="docs/images/media.svg" width="154" alt="Press and media"></a>
</p>

<p align="center">
  <a href="https://github.com/resarytrew/bookworm/releases/latest"><img src="https://img.shields.io/github/v/release/resarytrew/bookworm?label=Release&amp;color=24493e" alt="Latest stable release"></a>
  <a href="https://github.com/resarytrew/bookworm/actions/workflows/pages.yml"><img src="https://github.com/resarytrew/bookworm/actions/workflows/pages.yml/badge.svg" alt="Build and deploy Bookworm"></a>
  <a href="https://nodejs.org/"><img src="https://img.shields.io/badge/Node.js-24-417e38" alt="Node.js 24"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-eed6ab" alt="MIT license"></a>
</p>

<p align="center">
  <a href="https://resarytrew.github.io/bookworm/bookworm-desk.mp4"><img src="docs/images/morning-desk.jpg" width="100%" alt="Watch the demo. Morning by the window with a research book, a linked quote and a hand-drawn graph"></a>
</p>

<p align="center">
  <a href="https://resarytrew.github.io/bookworm/bookworm-desk.mp4"><strong>Watch the demo · 58 seconds</strong></a> · <a href="#quick-start">Try it yourself</a> · <a href="docs/releases/v2.0.0.md">What’s new in 2.0</a> · <a href="#choose-your-edition">Self-host</a>
</p>

## A reading desk for each project

Suppose you’re comparing two papers. One reports a surprising result. The other uses a different experiment. Put them side by side on the **Classic** desk, highlight the relevant sentences and drag them onto the wood. Each quote becomes a card with a link back to the page.

<p align="center">
  <a href="docs/reading.md#saving-a-passage-with-its-source"><img src="docs/media/quote-cards.gif" width="640" alt="Three quote cards move into a row. Following the green card’s source turns the book back to the highlighted passage."></a>
</p>

Drag the cards into your **notebook** and write your comparison around them. Select a phrase to change the type or ink, sketch a graph with the pen, then export the text and sources as Markdown.

<p align="center">
  <a href="docs/images/annotate-desk.jpg"><img src="docs/images/annotate-desk.jpg" width="49%" alt="A margin note and highlighted evidence in a book about long-context language models"></a>
  <a href="docs/images/research-notebook.jpg"><img src="docs/images/research-notebook.jpg" width="49%" alt="A notebook spread with linked quotations, formatted headings and a hand-drawn curve"></a>
</p>

Create another desk for a different project. Each desk remembers its books, open pages, cards and notebook. Your highlights stay with the book, so you can see them on either desk.

[Desk controls](docs/reading.md#working-with-several-books-on-a-desktop) · [Notebook formatting](docs/reading.md#notebook-typography) · [Video chapters](#watch-the-bookworm-demo) · [Storage and backups](#privacy-by-default)

## Quick start

1. [Open Bookworm](https://resarytrew.github.io/bookworm/) in a browser with WebGL 2. Drop a book onto the shelf or choose **Add sample book**.
2. On a desktop or laptop, use a window at least 1024 pixels wide. Choose **Place on desk**. Select **+** to add another book, or **Notebook** to start writing.
3. Press **H**, drag over a sentence and release. Drag the highlight onto the wood. Click the source line on the card to return to the passage.
4. Open **Lighting and settings → Light & desk → Desk style**. Try **Morning by the window**, move the lamp and fan out the stack when it holds at least two books.

For a single book, including on phones, choose **Open book**. To keep a diagram handy while you read, press **F** on its page. Turn a few pages with **→**, then hold **Q** to see the diagram. Release **Q** to go back to the passage you were reading. On a touchscreen, tap the pin in the top bar, then tap its page number to peek. [How page pins work](docs/reading.md#hold-a-page-with-a-virtual-finger)

## Key features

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

Bookworm keeps imported books in IndexedDB. [Desks, cards and notebooks](docs/storage.md#desks-and-notebooks) stay in this browser’s local storage, even with book sync enabled. Before going offline, open **About Bookworm** and wait for **Bookworm is ready for offline use**. Check this in the browser or installed app you plan to use.

> **Keep the original files.** Clearing site data removes local books and unsynced edits. Only a full library backup includes the books themselves.

| Goal | What to use |
| --- | --- |
| Continue on another device | [Enable sync](docs/storage.md#sync-across-devices) and add the same unmodified file on both devices. The hosted reader encrypts progress and annotations on your device before sending them to Firestore. Book files stay local. |
| Move a library | [Back up and restore](docs/storage.md#full-library-backup) a password-protected `.bookworm` archive with books, progress, annotations and desks. Select **Import desks from the archive** during restore. Lost passwords cannot be recovered. |
| Transfer notes for one book | [Save JSON](docs/storage.md#portable-backups) and import it alongside the original book. JSON exports are unencrypted. For a readable outline, export Markdown. |

[Offline installation](docs/storage.md#install-bookworm-and-read-offline) · [Note history and recovery](docs/storage.md#note-history-and-conflicts) · [Privacy](PRIVACY.md) · [Security](SECURITY.md)

## Watch the Bookworm demo

[Watch the 58-second walkthrough](https://resarytrew.github.io/bookworm/bookworm-desk.mp4) · [Download the MP4](docs/media/bookworm-desk.mp4?raw=true) · [Screenshots](docs/press.md#screenshots)

Follow a research question through several papers on long-context language models. The recording uses the English interface, with no narration or captions.

| Time | What happens on screen |
| --- | --- |
| [0:00](https://resarytrew.github.io/bookworm/bookworm-desk.mp4#t=0) | Pick a book from the shelf, turn the page and mark a passage. |
| [0:12](https://resarytrew.github.io/bookworm/bookworm-desk.mp4#t=12) | Arrange quote cards on the Classic desk and follow a citation back to its page. |
| [0:24](https://resarytrew.github.io/bookworm/bookworm-desk.mp4#t=24) | Move a quote into the notebook, switch desk styles and reposition the lamp. |
| [0:34](https://resarytrew.github.io/bookworm/bookworm-desk.mp4#t=34) | Fan out the books, open another paper and check a second source. |
| [0:42](https://resarytrew.github.io/bookworm/bookworm-desk.mp4#t=42) | Format a heading, change the ink, sketch a graph and export Markdown. |

## Choose your edition

Find the [latest published ZIPs](https://github.com/resarytrew/bookworm/releases/latest) for self-hosting or [open the public reader](https://resarytrew.github.io/bookworm/). All three editions include the 3D reader, offline OCR, annotations and encrypted library backups.

| Edition | Best for | OPDS & Open Library | GitHub version checks | Download · v2.0.0 |
| :--- | :--- | :---: | :---: | :--- |
| **Standard** | Browsing catalogs and following releases | Included | Opt-in | [Standard ZIP ↓](https://github.com/resarytrew/bookworm/releases/download/v2.0.0/bookworm-v2.0.0-static-root.zip) |
| **No Checks** | Managing updates yourself while keeping catalogs | Included | Disabled | [No Checks ZIP ↓](https://github.com/resarytrew/bookworm/releases/download/v2.0.0/bookworm-v2.0.0-no-checks-static-root.zip) |
| **Private** | Reading from your own files with local tools | Omitted | Disabled | [Private ZIP ↓](https://github.com/resarytrew/bookworm/releases/download/v2.0.0/bookworm-v2.0.0-private-static-root.zip) |

Extract the ZIP at the root of your HTTPS site. Each ZIP runs without a database or Firebase setup. For a subdirectory or your own sync service, see the [deployment guide](docs/development.md#deployment).

[Release notes](https://github.com/resarytrew/bookworm/releases/tag/v2.0.0) · [All releases](https://github.com/resarytrew/bookworm/releases) · [Source code for v2.0.0](https://github.com/resarytrew/bookworm/tree/v2.0.0)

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

To exercise the desk in Chrome, build both editions with `npm run build:pages` and `npm run build`, then set `BOOKWORM_DESK_TEST=1` and run `npm run test:offline`. The [desk tests](tests/desk.mjs) cover book switching, citations, notebook editing and backup recovery.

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
| [Study](src/lib/three/DeskWorld.ts) | Arrange books and cards in Three.js. [Desk state](src/lib/client/deskState.ts) keeps each layout, notebook and citation. |
| [Recognize text](src/lib/client/ocr.ts) | Run Tesseract.js in browser workers. Search a scan, highlight text or [export a searchable PDF](docs/reading.md#export-a-searchable-pdf). |
| [Read aloud](src/lib/client/narration.ts) | Map sentences to page coordinates, synthesize the next sentence in a [worker](prototype/tts/worker.mjs) with ONNX Runtime Web and play 24 kHz audio through Web Audio. |

[Explore the architecture](docs/architecture.md) · [Page geometry](src/lib/three/pageShape.ts) · [Reader controls](src/components/reader/Reader.tsx)

For server sync with PostgreSQL, see [Hosting your own sync service](docs/development.md#hosting-your-own-sync-service). The optional [Z-Library integration](docs/zlibrary.md) requires a private Next.js server.

## Documentation and license

Featured in <a href="https://www.tomshardware.com/software/applications/open-source-web-app-turns-pdfs-and-epubs-into-3d-books-you-can-leaf-through-in-a-browser-bookworm-supports-annotations-bookmarks-and-encrypted-multi-device-sync">Tom’s&nbsp;Hardware</a> · [More coverage](docs/press.md#coverage) · [Press kit](docs/press.md) · [Пресс-релиз на русском](docs/press.ru.md)

[Reading guide](docs/reading.md) · [Keyboard shortcuts](docs/reading.md#keyboard-shortcuts) · [Storage and sync](docs/storage.md) · [Report an issue](https://github.com/resarytrew/bookworm/issues)

Bookworm’s original code and documentation are available under the [MIT License](LICENSE). © 2026 Resarytrew. [Third-party software and fonts](public/third-party-notices.txt) and the books shown in the demo retain their own terms.
