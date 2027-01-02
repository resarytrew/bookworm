<h1 align="center"><img src="public/bookworm-192.png" width="32" alt=""> Bookworm</h1>

<p align="center">
  <strong>A 3D research desk in your browser.</strong><br>
  Open books side by side, collect quotes that link back to their pages, and write around them.
  Works offline — no account required.<br>
  PDF · EPUB · FB2 · TXT · CBZ
</p>

<p align="center">
  <a href="https://resarytrew.github.io/bookworm/"><img src="docs/images/open.svg" width="154" alt="Open Bookworm in your browser"></a>
  <a href="#choose-your-edition"><img src="docs/images/download.svg" width="154" alt="Compare editions and download Bookworm"></a>
  <a href="#watch-the-bookworm-demo"><img src="docs/images/demo.svg" width="154" alt="Watch the 58-second desk demo"></a>
  <a href="docs/press.md"><img src="docs/images/media.svg" width="154" alt="Press and media"></a>
</p>

<p align="center">
  <strong>In the press</strong> ·
  <a href="https://www.tomshardware.com/software/applications/open-source-web-app-turns-pdfs-and-epubs-into-3d-books-you-can-leaf-through-in-a-browser-bookworm-supports-annotations-bookmarks-and-encrypted-multi-device-sync">Tom’s Hardware</a> ·
  <a href="https://lockergnome.com/bookworm-3d-browser-book-bending-pages-pull-chain-lamp/">LockerGnome</a> ·
  <a href="https://4pda.to/2026/12/28/464962/onlajn_chitalka_bookworm_prevraschaet_obychnye_elektronnye_knigi_v_tryokhmernye/">4PDA</a> ·
  <a href="https://lifehacker.ru/chitalka-bookworm/">Лайфхакер</a> ·
  <a href="https://hi-tech.mail.ru/news/164821-bookworm-prevraschaet-pdf-i-epub-v-trehmernye-knigi-pryamo-v/">Hi-Tech Mail</a> ·
  <a href="docs/press.md#coverage">All coverage</a>
</p>

<p align="center">
  <a href="https://github.com/resarytrew/bookworm/releases/latest"><img src="https://img.shields.io/github/v/release/resarytrew/bookworm?label=Release&amp;color=24493e" alt="Latest stable release"></a>
  <a href="https://github.com/resarytrew/bookworm/actions/workflows/pages.yml"><img src="https://github.com/resarytrew/bookworm/actions/workflows/pages.yml/badge.svg" alt="Build and deploy Bookworm"></a>
  <a href="https://github.com/resarytrew/bookworm/stargazers"><img src="https://img.shields.io/github/stars/resarytrew/bookworm" alt="GitHub stars"></a>
  <a href="https://nodejs.org/"><img src="https://img.shields.io/badge/Node.js-24-417e38" alt="Node.js 24"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-eed6ab" alt="MIT license"></a>
</p>

## Watch the Bookworm demo

<p align="center">
  <a href="https://resarytrew.github.io/bookworm/bookworm-desk.mp4"><img src="docs/images/morning-desk.jpg" width="100%" alt="Play the demo. An open research book, a linked quote and a hand-drawn graph on the morning desk."></a>
</p>

[Watch the 58-second walkthrough](https://resarytrew.github.io/bookworm/bookworm-desk.mp4) (no narration) · [Download the MP4](docs/media/bookworm-desk.mp4?raw=true) · [Screenshots](docs/press.md#screenshots)

Follow a research question from the bookshelf to a quote card, into the notebook and out as Markdown.

## Quick start

1. [Open Bookworm](https://resarytrew.github.io/bookworm/) and choose **Add sample book** on the empty shelf, or drop in a book of your own.
2. On a desktop or laptop (window at least 1024 px wide), select **Place on desk** and turn to a page with text.
3. Press **H**, drag across a sentence and release. Drag the highlighted text onto the desk, then click the card’s source line to jump back to the passage.

On a phone, choose **Open book** to read one book at a time. See [browser and display requirements](#requirements).

To run the reader on an x86-64 NAS, follow the [Docker Compose preview guide](docs/docker.md).

<p align="center">
  <a href="docs/images/research-shelf.jpg"><img src="docs/images/research-shelf.jpg" width="32%" alt="Choose a research paper from the 3D bookshelf."></a>
  <a href="docs/images/source-card.jpg"><img src="docs/images/source-card.jpg" width="32%" alt="Open a quote card and follow its source back to the cited page."></a>
  <a href="docs/images/notebook-type.jpg"><img src="docs/images/notebook-type.jpg" width="32%" alt="Write and format notes around linked quotations in the notebook."></a>
</p>

<p align="center"><em>Bookshelf → Quote card → Notebook</em></p>

## Key features

### A desk for each project

**Compare two papers side by side.** One reports a surprising result. The other uses a different method. Open both on the Classic desk, pull a quote from each and write your comparison in the notebook.

**Give each project its own desk.** Name it and return to the same open pages, quote cards and notebook. Highlights stay with the book across desks.

**Collect quotes with a way back.** Drag a highlight onto the desk to make a card. Open the card to read the whole passage or follow its source back to the cited page. Search cards and notebook quotations by text, author or title.

<p align="center">
  <img src="docs/media/quote-cards.gif" width="640" alt="Three quote cards move into a row. Clicking the green card’s source turns the book back to the highlighted passage.">
</p>

**Write around your sources.** Drop a card into the desk’s 96-page notebook and your typed notes flow around it. Format headings, change inks or sketch with the pen. Export Markdown with the quotations and their sources.

<p align="center">
  <a href="docs/images/research-notebook.jpg"><img src="docs/images/research-notebook.jpg" width="58%" alt="A notebook spread with quotations, formatted headings and a hand-drawn curve."></a>
</p>

### Reading in 3D and in reflowed text

**Paper you can grab.** A page bends where you pull it and the stack shifts as you read. Catch a turning page halfway and pull it back. Adjust the curl, paper texture and page sound. [See a page turn](docs/media/turn-a-page.gif).

**Switch views with T.** Read diagrams, equations and scans on their original pages in 3D. Switch to reflowed text to adjust the type, spacing and line length.

**Set up the desk.** In **Morning by the window**, move the lamp or fan out the stack to pick another book. Pin a diagram with **F**, keep reading and hold **Q** to peek at it. The reading guide covers [desk controls and lighting](docs/reading.md#working-with-several-books-on-a-desktop) and [page pins on keyboard and touch](docs/reading.md#hold-a-page-with-a-virtual-finger).

### On-device OCR and narration

Text recognition and speech synthesis run in your browser, and the recognized text and generated audio stay on your device.

**OCR for scans.** Recognize text in English, French, German, Italian, Russian or Spanish, then search, highlight or export a searchable PDF. [How OCR works](docs/reading.md#reading-scans).

**Read English books aloud.** Pick from eight voices and set the speed. The browser caches the voice pack after the first download. [Voice options and playback](docs/reading.md#read-aloud).

### Reading and library tools

| Feature | What you can do |
| --- | --- |
| **Annotations** | Highlight, underline, draw or write in the margins. Restore an earlier version of a note. [See annotations](docs/images/notes.png). |
| **Navigation** | Browse spreads in the book map, double-tap a figure to zoom in, or revisit recent pages and annotations. [See the book map](docs/images/book-map.png). |
| **Bookshelf** | Browse in 3D, organize collections with smart shelves, group formats and review duplicates. |
| **Import** | Drop in files in batches, link a Calibre folder or browse an OPDS catalog. |

### Comfort and languages

Use **Reduce motion** for instant page turns. From the keyboard, you can turn pages, open the book map and switch annotation tools. [Keyboard shortcuts](docs/reading.md#keyboard-shortcuts).

The interface is available in English, French, German, Italian, Russian and Spanish.

## Choose your edition

All three ZIPs include the 3D reader, research desks, offline OCR and encrypted library backups. Extract your ZIP at the root of an HTTPS site. For a subdirectory or your own sync service, see the [deployment guide](docs/development.md#deployment).

| Edition and when to choose it | OPDS & Open Library | GitHub version checks | Download v2.0.0 |
| --- | :---: | :---: | --- |
| **Standard** · Keep catalogs and let readers check for new releases from the app. | Included | Manual + optional auto | [Standard ZIP](https://github.com/resarytrew/bookworm/releases/download/v2.0.0/bookworm-v2.0.0-static-root.zip) |
| **No Checks** · Keep catalogs and manage releases yourself. | Included | Disabled | [No Checks ZIP](https://github.com/resarytrew/bookworm/releases/download/v2.0.0/bookworm-v2.0.0-no-checks-static-root.zip) |
| **Private** · Work from your own files and leave out online catalogs and metadata lookup. | Omitted | Disabled | [Private ZIP](https://github.com/resarytrew/bookworm/releases/download/v2.0.0/bookworm-v2.0.0-private-static-root.zip) |

[Latest release and downloads](https://github.com/resarytrew/bookworm/releases/latest) · [What’s new in 2.0](docs/releases/v2.0.0.md)

## Privacy by default

Book files stay in your browser. Desks, quote cards and notebooks stay on the device even with sync enabled. While online, open **About Bookworm** and wait for **Bookworm is ready for offline use**.

> **Keep your original files.** Clearing site data removes local books and unsynced work. Back up your library regularly.

| Goal | How |
| --- | --- |
| Move your whole library | Export a [password-protected `.bookworm` archive](docs/storage.md#full-library-backup), restore it on the other device and select **Import desks from the archive**. |
| Move notes for one book | Import the [unencrypted JSON export](docs/storage.md#portable-backups) alongside the original book file. |
| Sync progress and annotations | Enable [optional sync](docs/storage.md#sync-across-devices) and import the same unmodified book file on both devices. |

**Sync encryption.** The public app encrypts sync data in your browser before sending it to Firestore. The operator of a self-hosted PostgreSQL sync server can read the progress and annotations stored there.

## Requirements

| | What you need |
| --- | --- |
| **Browser and graphics** | A current Chrome, Edge, Firefox or Safari browser with **WebGL 2** enabled. |
| **Display** | A browser window at least **1024 CSS pixels** wide for the desk. Single-book mode also works on phones. |
| **Storage** | Enough space in the browser for imported files and offline assets. Available space depends on the browser and device. |

## Library and formats

Import DRM-free **PDF, EPUB, FB2, TXT and CBZ** files up to **300 MiB each**, subject to device memory and archive limits. Keep different formats of a title under one entry, each with its own progress and annotations. [Supported formats and limits](docs/reading.md#supported-formats).

<details>
<summary><strong>FAQ</strong></summary>

**How do I recover my books after clearing site data?**

Restore from a [full library backup](docs/storage.md#full-library-backup) if you have one, or import your original book files again.

**Can I read DRM-protected books?**

Bookworm accepts DRM-free files. Remove PDF password protection before importing.

**Does Bookworm work without an internet connection?**

Yes, after the initial setup. Open the app once while online and wait for **Bookworm is ready for offline use** in **About Bookworm**.

</details>

## Roadmap

- **Reliability.** Protect against data loss and show a visible error when saving fails.
- **Mobile UX.** A full touch-first mode.
- **Export and integrations.** Full notebook export to PDF, **BibTeX / citation export**, **Obsidian / Logseq Markdown**, a **Zotero connector**, **OPML** and **Copy as rich text**.
- **Cross-book search.** Search across the entire library.
- **Text-to-speech.** More languages and better narration quality.
- **Local AI.** An on-device reading assistant.

---

## Development

Use **Node.js 24** and npm.

```sh
git clone https://github.com/resarytrew/bookworm.git
cd bookworm
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). With `DATABASE_URL` unset, the dev server uses PGlite in `.folio-db/`. To test offline installation locally, run `npm run build` followed by `npm run preview:local` and open [127.0.0.1:3000](http://127.0.0.1:3000).

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the development server at localhost:3000. |
| `npm run typecheck` | Check TypeScript types. |
| `npm test` | Run the reader, annotation, language and update tests. |
| `npm run build` | Build the Next.js server edition. Run `npm start` to serve it. |
| `npm run build:pages` | Export the static site to `site/out/` under `/bookworm` by default. |
| `npm run build:private` | Export the Private edition for the domain root by default. |

The [development guide](docs/development.md) covers browser tests and deployment. The [release workflow](.github/workflows/release.yml) tests the network behavior of each ZIP.

## Architecture

Next.js and React provide the library UI and reading controls. Three.js renders the shelf and desk and bends pages using Bookworm’s own page geometry. PDF.js preserves the original PDF layout, while Bookworm’s layout engine paginates EPUB, FB2 and TXT. Tesseract.js and ONNX Runtime Web run OCR and narration in browser workers. The static and server editions share the same reader.

[Architecture guide](docs/architecture.md) · [Reader component](src/components/reader/Reader.tsx) · [Page geometry](src/lib/three/pageShape.ts)

## Contributing

Bug fixes, accessibility improvements and test coverage are especially welcome.

Open an [issue](https://github.com/resarytrew/bookworm/issues) for a bug report or feature request. For bugs, include the browser and version, the file format and the steps to reproduce it. Run `npm run typecheck` and `npm test` before opening a pull request. See [browser test commands](docs/development.md#browser-tests) for changes to reading, imports or offline behavior.

## Learn more

| Topic | Guide |
| --- | --- |
| Reading, annotation and library tools | [Reading guide](docs/reading.md) |
| Storage, sync and backups | [Storage guide](docs/storage.md) |
| Data handling and vulnerability reporting | [Privacy](PRIVACY.md) · [Security](SECURITY.md) |
| Media and press releases | [English press kit](docs/press.md) · [Пресс-релиз на русском](docs/press.ru.md) |

## License

Bookworm’s original code and documentation are available under the [MIT License](LICENSE). © 2026 Resarytrew. [Third-party software and fonts](public/third-party-notices.txt) and the books shown in the demo retain their own terms.
