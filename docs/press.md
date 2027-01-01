# Bookworm press kit

[Try Bookworm](https://resarytrew.github.io/bookworm/) · [Source code](https://github.com/resarytrew/bookworm) · [Screenshots](#screenshots) · [App icon](#app-icon) · [Video guide](#video-guide) · [Coverage](#coverage)

[![Morning by the window with a research notebook and a linked quote card](images/morning-desk.jpg)](https://resarytrew.github.io/bookworm/bookworm-desk.mp4)

[Watch Bookworm 2.0 in 58 seconds](https://resarytrew.github.io/bookworm/bookworm-desk.mp4) · [Download the cover image](images/morning-desk.jpg?raw=true)

## In one sentence

Bookworm is an open-source 3D reading desk where you can open books side by side, collect quotations and follow each one back to its page.

## About Bookworm

Open a PDF in Bookworm and a copy appears on a wooden shelf. Pick it up, pull a corner and the page bends under your pointer. You can catch the sheet halfway through a turn or keep a finger on a diagram while you read ahead. A map of the book shows where you left notes. For a scanned book, Bookworm can recognize text on your device and export a searchable PDF. The original file stays on the device, even when you sync your place and annotations.

## Facts at a glance

| Topic | Details |
| --- | --- |
| Project | [Bookworm](../README.md) by [Resarytrew](https://github.com/resarytrew) |
| Access | [Open in a browser](https://resarytrew.github.io/bookworm/) with WebGL 2. No sign-up required. A sample book is included. |
| Formats | DRM-free PDF, EPUB, FB2, TXT and CBZ. Up to 300 MiB per file, subject to [memory and archive limits](reading.md#supported-formats). |
| Languages | English, Russian, Spanish, German, Italian and French for the interface and [text recognition](reading.md#reading-scans). The two settings are independent. |
| Offline use | Open the [production app](storage.md#install-bookworm-and-read-offline) online first and wait for the offline-ready message. |
| Sync | Optional on the public site. Add the same file on each device. The service matches files by fingerprint and syncs progress, bookmarks and annotations. [What stays local](storage.md#sync-across-devices). |
| Technology | Next.js, React, Three.js, PDF.js and Tesseract.js. [Architecture](architecture.md) · [Self-hosting](development.md#deployment) |
| License | [MIT](../LICENSE) for the original code and documentation. See [credits and usage](#credits-and-usage) for media. |

## Screenshots

### The reading desk in Bookworm 2.0

These English screenshots follow a study of long-context language models. Each image opens as a full-size JPEG.

| [Morning by the window](images/morning-desk.jpg) | [Classic](images/classic-desk.jpg) |
| --- | --- |
| [![Book, notebook and movable lamp on the morning desk](images/morning-desk.jpg)](images/morning-desk.jpg) | [![Quote cards above open reference books](images/classic-desk.jpg)](images/classic-desk.jpg) |
| [Marking a passage](images/annotate-desk.jpg) | [Research notebook](images/research-notebook.jpg) |
| [![A note attached to a chart](images/annotate-desk.jpg)](images/annotate-desk.jpg) | [![Formatted notes, quotations and a graph](images/research-notebook.jpg)](images/research-notebook.jpg) |

### Sample book

The following screenshots show the English interface and built-in sample book. Select a preview or a download link for the **2160 × 1350 PNG**. [The page turn](images/page-turn.png?raw=true) is also available in full resolution.

### The library

[![A blue volume with a gold moon on the cover stands under a brass lamp](images/library-thumb.jpg)](images/library.png)

[Download the library screenshot](images/library.png?raw=true) · The reader can inspect a cover, open a book or switch the library lighting by pulling the lamp chain.

### Reading and annotation

[![A yellow highlight on page two faces a margin note and a numbered tab on page three](images/notes-thumb.jpg)](images/notes.png)

[Download the annotated spread](images/notes.png?raw=true) · A colored tab marks the page with a note. The ribbon tracks the current spread.

### The book map

[![Seven page thumbnails grouped into spreads with marks on pages two and three](images/book-map-thumb.jpg)](images/book-map.png)

[Download the book map](images/book-map.png?raw=true) · The map keeps facing pages together. Readers can jump to a passage or pin a page for reference.

## App icon

<img src="../public/bookworm-192.png" width="80" alt="Bookworm app icon">

[Vector SVG](../src/app/icon.svg?raw=true) · [PNG, 512 × 512](../public/bookworm-512.png?raw=true) · [PNG, 192 × 192](../public/bookworm-192.png?raw=true)

## Video guide

### Bookworm 2.0

[Watch the English walkthrough](https://resarytrew.github.io/bookworm/bookworm-desk.mp4) · [Scene guide](../README.md#watch-the-bookworm-demo) · [Animated quote cards](media/quote-cards.gif)

The silent screen recording runs for 58.4 seconds at 1280 × 720, 30 fps. It follows one research question from the bookshelf to a notebook with linked quotations and a hand-drawn figure.

### Original physics textbook demo

[Watch the original demo](https://github.com/user-attachments/assets/a03b2edc-7f04-478e-ae2b-09d0d530532b) · [Play the MP4](https://resarytrew.github.io/bookworm/bookworm-demo.mp4) · [Open the animated preview](bookworm-preview.gif)

The video follows a 189-page physics textbook. The interface and captions are in Russian. The soundtrack includes page turns and pen strokes.

| Time | Scene |
| --- | --- |
| 0:00 | Import a textbook and change the shelf lighting |
| 0:16 | Turn a page, browse chapters and zoom in |
| 0:29 | Highlight a passage, underline text and write a note |
| 0:48 | Place a bookmark and change the desk lighting |
| 1:09 | Review notes and switch to reading mode |
| 1:26 | Reopen the book at the saved spread |

**To record your own walkthrough**, open the [hosted app](https://resarytrew.github.io/bookworm/) in a fresh browser profile. Select **Add sample book → Open book**. Drag a corner slowly and pull it back, then press **L** to change the light. Highlight a phrase with **H** and press **M** to find it on the map. Keep sync codes, private links and personal files out of the recording.

## Coverage

These articles describe the versions available at publication. For current limits and supported languages, use the facts above.

- [LockerGnome](https://lockergnome.com/bookworm-3d-browser-book-bending-pages-pull-chain-lamp/) · December 30, 2026 · English. A look at Bookworm’s page turns, pull-chain lamp and options for importing books from Calibre and OPDS.
- [ZOOM.CNews](https://zoom.cnews.ru/lenta/post/bookworm_prevrasaet_ploskie_pdf_i_epub_v_obemnye_3d-knigi_pramo_v_brauzere) · December 29, 2026 · Russian. Where Bookworm stores imported files and how readers can resume a book offline.
- [Лайфхакер](https://lifehacker.ru/chitalka-bookworm/) · December 28, 2026 · Russian. How dragging a page changes its shape and how the stack of pages shifts as you read.
- [Hi-Tech Mail](https://hi-tech.mail.ru/news/164821-bookworm-prevraschaet-pdf-i-epub-v-trehmernye-knigi-pryamo-v/) · December 28, 2026 · Russian. Taras Sukhov describes the translucent pages and how to reopen notes offline.
- [LaRevueGeek](https://www.larevuegeek.com/articles/actualites-bookworm-transforme-vos-pdf-et-epub-en-livres-3d-dans-le-navigateur-article152460) · December 28, 2026 · French. How to bring in books from Calibre and OPDS catalogs and sync annotations across devices.
- [Trashbox.ru](https://trashbox.ru/link/2026-12-27-bookworm) · December 27, 2026 · Russian. A look at page lighting, annotations and saved reading positions.
- [Межа](https://mezha.net/ua/news/mezha-fb7898295e5293a7a0021cc7_bookworm_peretvoryuie_pdf/) · December 27, 2026 · Ukrainian, also in [English](https://mezha.net/eng/news/mezha-fb7898295e5293a7a0021cc7_bookworm_turns_pdfs/) and [Spanish](https://mezha.net/es/news/mezha-fb7898295e5293a7a0021cc7_bookworm-convierte-archivos-pdf-y-epub/). An overview of focus mode, the page map and offline reading.
- [Tom’s Hardware](https://www.tomshardware.com/software/applications/open-source-web-app-turns-pdfs-and-epubs-into-3d-books-you-can-leaf-through-in-a-browser-bookworm-supports-annotations-bookmarks-and-encrypted-multi-device-sync) · December 27, 2026 · English. Andrew Heinzman explores the page animation, lighting and ways to hold a reference page open. Republished by [Yahoo Tech](https://tech.yahoo.com/apps/articles/open-source-app-turns-pdfs-175807539.html).
- [Gadgets Now](https://gadgetsnow.indiatimes.com/tech-news/bookworm-turns-pdfs-and-epubs-into-3d-books-inside-a-web-browser/articleshow/137105420.cms) · December 28, 2026 · English. A hands-on walkthrough of annotations, the book map and library backups.
- [4PDA](https://4pda.to/2026/12/28/464962/onlajn_chitalka_bookworm_prevraschaet_obychnye_elektronnye_knigi_v_tryokhmernye/) · December 28, 2026 · Russian. A report on the touch controls and 3D bookshelf, citing Tom’s Hardware.
- [Windows Forum](https://windowsforum.com/news/bookworm-brings-3d-page-turns-to-pdf-and-epub-reading-with-browser-storage-caveats.458715/?amp=1) · December 27, 2026 · English. How page turns work and what to consider before storing a library in the browser.
- [Forge PC](https://forgepc.co.uk/news/bookworm-open-source-3d-ebook-reader-browser) · December 28, 2026 · English. A guide to importing a library, annotating pages, syncing and backing up books.
- [Matrice Digitale](https://www.matricedigitale.it/2026/12/28/bookworm-lettore-ebook-pdf-epub-3d-open-source/) · December 28, 2026 · Italian. How offline reading, annotations and encrypted sync work in Bookworm.
- [XERJ](https://xerj.org/science/bookworm-3d-pdf-reader) · December 26, 2026 · English. A reading-time planner with a guide to Bookworm.
- [Tech Bytes](https://techbytes.app/posts/bookworm-is-a-3d-pdf-reader/) · December 26, 2026 · English. Dillip Chowdary covers the WebGL reader, keyboard shortcuts and device sync.

## Credits and usage

For the app screenshots above, please credit **Bookworm by Resarytrew**. Link to [the project](https://github.com/resarytrew/bookworm).

The [MIT license](../LICENSE) covers Bookworm’s original code and documentation. [Third-party components and fonts](../public/third-party-notices.txt) retain their own terms. The original demo shows a third-party textbook. The 2.0 walkthrough includes excerpts from research papers. Link to the demonstrations for viewing. Bookworm does not grant permission to republish textbook pages, third-party artwork or material from the linked articles.
