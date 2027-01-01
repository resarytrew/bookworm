# Bookworm 2.0 turns the browser into a 3D research desk

**Press release · Orenburg, Russia · January 1, 2027** · [Русская версия](press.ru.md)

Bookworm 2.0 gives researchers, teachers and students a desk in their browser. Keep books open side by side, collect quotes that link back to their pages and write around them in a notebook. The free, open-source app works without an account.

[Try Bookworm](https://resarytrew.github.io/bookworm/) · [Watch the 58-second demo](https://resarytrew.github.io/bookworm/bookworm-desk.mp4) · [Download the press kit](https://resarytrew.github.io/bookworm/bookworm-press-kit.zip)

[![An open book, a quote card and a notebook on the Bookworm desk](images/morning-desk.jpg)](images/morning-desk.jpg)

## What’s new in 2.0

- **Named research desks.** Each project keeps its own layout and open pages.
- **Quote cards.** Click the source on a card to return to the cited page.
- **A 96-page notebook.** Each desk has a notebook with text formatting and freehand drawing.
- **Markdown export.** Export your notes with quotations and source details.
- **Desk search.** Find cards and notebook quotes by text, author or book title.

## How the desk works

Say you’re comparing two papers that ask the same question but use different methods. Open them side by side, drag a passage from each onto the desk, then move the cards into the notebook and write your comparison around them. Click the source beneath either quote when you need to check the wording.

<p align="center">
  <a href="images/research-shelf.jpg"><img src="images/research-shelf.jpg" width="32%" alt="A research paper selected on the Bookworm bookshelf"></a>
  <a href="images/source-card.jpg"><img src="images/source-card.jpg" width="32%" alt="A quote card with a link back to the source page"></a>
  <a href="images/notebook-type.jpg"><img src="images/notebook-type.jpg" width="32%" alt="Quotations and text formatting controls in the notebook"></a>
</p>

<p align="center"><em>Bookshelf → Quote card → Notebook</em></p>

## What readers can do

- **Turn pages in 3D.** A page bends where you grab it. You can catch it mid-turn and pull it back. Adjust the paper, lighting and page-turn sound.
- **Switch reading modes.** Keep the original page layout for diagrams and scans, or switch to reflowed text with adjustable type and spacing.
- **Search scans.** On-device OCR recognizes six languages. Search or highlight recognized text and export a searchable PDF.
- **Listen to English books.** Choose from eight voices and adjust the speed. Bookworm highlights the current sentence and generates speech in the browser.
- **Open five formats.** Import DRM-free PDF, EPUB, FB2, TXT and CBZ files up to 300 MiB each.
- **Keep files local.** Books, desks, cards and notebooks stay on the device. Sync for progress and annotations is optional.
- **Work offline.** Read and recognize scans offline after setup. Read aloud works offline after the first voice pack download.

## From the creator

> “I wanted working with sources in a browser to feel as natural as sitting at a desk with open books and index cards. Bookworm is an attempt to bring close reading into a digital workspace.”
>
> **Evgeny Nekrytyi**, creator of Bookworm and a history and social studies teacher at the Orenburg Presidential Cadet School.

## Technical facts

| Topic | Details |
| --- | --- |
| License | MIT |
| Stack | Next.js, React, Three.js, PDF.js, Tesseract.js and ONNX Runtime Web |
| Interface languages | English, Russian, Spanish, German, Italian and French |
| Sync | The public app encrypts reading data with AES-GCM in the browser before sending it to Firestore. |
| Library archive | A password-protected `.bookworm` archive includes books, desks, progress and annotations. It uses AES-256-GCM with a key derived using PBKDF2-HMAC-SHA-256 and 600,000 iterations. |
| Self-hosted editions | Standard, No Checks and Private |

[Architecture](architecture.md) · [Storage, sync and backups](storage.md)

## Availability

Open Bookworm in a browser with WebGL 2. The desk needs a window at least 1024 pixels wide. Single-book reading also works on phones. [Open Bookworm](https://resarytrew.github.io/bookworm/).

To read offline, open **About Bookworm** while online and wait for the offline-ready message. If sync is enabled, reading progress and annotations update when you reconnect. [Offline setup](storage.md#install-bookworm-and-read-offline).

[Release 2.0](https://github.com/resarytrew/bookworm/releases/tag/v2.0.0) · [Source code](https://github.com/resarytrew/bookworm) · [Storage and sync guide](storage.md)

## Animated demos

| [Check a quote against its source](media/quote-cards.gif) | [Move a passage into the notebook](media/quote-to-notebook.gif) |
| --- | --- |
| [![A reader opens the source of a quote card](media/quote-cards.gif)](media/quote-cards.gif) | [![A highlighted passage moves into the notebook](media/quote-to-notebook.gif)](media/quote-to-notebook.gif) |

[Turn a page](media/turn-a-page.gif) · [Choose a book from the stack](media/choose-a-book.gif) · [Open the Orenburg lesson on the desk](media/orenburg-reading.gif)

## Screenshots

Select an image for the full-resolution file.

| [Books side by side](images/classic-desk.jpg) | [Research notebook](images/research-notebook.jpg) |
| --- | --- |
| [![Open books and quote cards on the Classic desk](images/classic-desk.jpg)](images/classic-desk.jpg) | [![A notebook spread with linked quotes, formatted text and a drawing](images/research-notebook.jpg)](images/research-notebook.jpg) |

**Research workflow.** [Bookshelf](images/research-shelf.jpg) · [Opening a book](images/open-book.jpg) · [The book stack](images/book-fan.jpg) · [Highlighting](images/highlighter.jpg) · [Checking a source](images/source-card.jpg) · [Notebook typography](images/notebook-type.jpg) · [Marking a passage](images/annotate-desk.jpg)

**Sample book.** [Library](images/library.png) · [Page turn](images/page-turn.png) · [Annotated spread](images/notes.png) · [Book map](images/book-map.png)

**Orenburg history lesson.** [Bookshelf](images/orenburg-shelf.jpg) · [Desk and notes](images/orenburg-desk.jpg) · [Two texts side by side](images/orenburg-reading.jpg)

## App icon

<img src="../public/bookworm-192.png" width="80" alt="Bookworm app icon">

[Vector SVG](../src/app/icon.svg?raw=true) · [PNG, 512 × 512](../public/bookworm-512.png?raw=true) · [PNG, 192 × 192](../public/bookworm-192.png?raw=true)

## Video guide

The 58-second Bookworm 2.0 walkthrough follows a passage from the bookshelf to a quote card, into a notebook and out as Markdown. The interface is in English. The recording has no narration.

[Watch the walkthrough](https://resarytrew.github.io/bookworm/bookworm-desk.mp4) · [Download the MP4](media/bookworm-desk.mp4?raw=true)

## Coverage

These articles cover Bookworm as it was at the time of publication.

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

Please credit app screenshots to **Bookworm / Evgeny Nekrytyi** and link to [the project](https://github.com/resarytrew/bookworm). The [MIT license](../LICENSE) covers Bookworm’s original code and documentation. [Third-party components and fonts](../public/third-party-notices.txt) retain their own terms.

The Orenburg lesson screenshots include an illustrative skyline and excerpts from Pushkin’s [history of the Pugachev rebellion](https://rvb.ru/pushkin/01text/08history/01pugatchev/1063-03.htm) and [*The Captain’s Daughter*](https://rvb.ru/pushkin/01text/06prose/01prose/0869-10.htm). The walkthrough shows excerpts from research papers. For third-party material, follow the rights holder’s terms.

## Press contact

Evgeny Nekrytyi, creator of Bookworm. For a comment about the project, [open a GitHub issue](https://github.com/resarytrew/bookworm/issues/new). [Creator’s GitHub profile](https://github.com/resarytrew).
