# Reading with Bookworm

[Bookworm](../README.md) · [Open the reader](https://resarytrew.github.io/bookworm/) · [Storage and backups](storage.md)

[Formats](#supported-formats) · [Sources](#sources-and-collections) · [Shortcuts](#keyboard-shortcuts) · [Scans and OCR](#reading-scans) · [Navigation](#book-map) · [Focus mode](#focus-mode)

## Open your first book

1. Open Bookworm in a browser with WebGL 2. The interface starts in English. Use the language menu on the shelf or in the reader settings to switch to Russian, Spanish, German, Italian or French. This choice stays in the current browser.
2. Drag a book onto the shelf or select **Choose books**. To try Bookworm without a file, choose **Add sample book** on an empty shelf. The sample is in Russian when the interface is in Russian and in English otherwise.
3. Select **Open book**. Drag a page sideways or press **→** to turn it.
4. Press **H** and drag across a sentence to highlight it. Press **V** to return to the hand tool.

![The Art of Slow Reading selected on the illuminated bookshelf](images/library.png)

## Read aloud

Open an English book and select the headphones near the page slider. Choose a voice and speed, then press **Play**. The first use downloads about 40 MB from the Bookworm host. The installed app caches these files for offline use. Book text and audio stay on the device.

Reading starts at the top of the current page. A temporary highlight follows the sentence. Bookworm turns the page or scrolls the text automatically. Changing the voice or speed restarts the highlighted sentence. If paused, the change takes effect when you resume. Turning a page manually or switching reading modes stops playback.

[Tiny Voca English](https://huggingface.co/oddadmix/tiny-voca-english) runs locally on the CPU. The pronunciation dictionary spells unfamiliar words letter by letter and reads numbers digit by digit. Sentences spanning a page break are spoken in two parts. For scans, run English OCR first.

## Resume reading

Open the same book again in this browser to resume. In text view, Bookworm remembers the paragraph near the upper third of the screen and your position within it. In single-page view it restores the zoom and scroll position. In the 3D book it restores the zoom and pan. A brief highlight helps you find your place when motion is enabled. A link to a specific page or a different page received from sync takes precedence.

Select **Reading history** (the clock with a curved arrow) beside the progress slider in the 3D book or in the toolbar in text and single-page views.

- Use **Go back** and **Go forward** to retrace your steps. Visiting a different page after going back starts a new branch. **R** still returns directly to your reading position after a jump in the 3D book.
- Select one of the ten most recent pages or five newest notes. Selecting a note opens its location in the 3D book.
- After three regular forward turns, the panel estimates the time left in the book and, when the outline provides a chapter, in that chapter. It uses the median time per page for up to 30 recent turns in this book. Fast flips, jumps, turns longer than five minutes and time in a hidden tab do not count. The estimate includes the current page.

The history and reading pace stay in this browser. If you keep your library code in one tab, its reading history lasts only for that tab.

## Browse the shelf

- Browse the shelf with the arrow keys, scroll wheel or a swipe. Select a spine to bring the book forward, then click its cover or press **Enter** to open it. Switch to **List view** to scan titles and reading progress.
- Click the lamp or pull its brass chain to switch between warm light and a cool evening scene. On narrow screens, use the lamp button in the toolbar. The browser remembers your choice.
- From December 20 through January 14, select a garland to change the lights, a red ornament to adjust the snow, a star for fireworks or the gift for a wish. Choose **About Bookworm → New Year decorations** to keep them all year or turn them off.
- Bookworm uses the original cover when available and creates a cloth binding with gold lettering otherwise.

The shelf follows your system’s reduced motion setting and stops rendering when idle. Choose **Inspect** to look at a book up close. Press **Esc** to return to the shelf.

## Supported formats

Import DRM-free files directly. Remove password protection from PDFs before importing them.

| Format | How it appears in the 3D reader |
| --- | --- |
| PDF | Pages retain their original layout, including diagrams, equations and scans. |
| EPUB | Chapters follow the reading order defined by the publisher. Bookworm typesets the text and places embedded illustrations on separate pages. |
| FB2 | Bookworm reads the title and author from the file, lays out the text and displays embedded illustrations on separate pages. |
| TXT | Bookworm paginates plain text and uses the filename as the title. Supported encodings include UTF-8, Windows-1251 and UTF-16 with a byte order mark. |
| CBZ | Each image becomes a page. Bookworm sorts filenames numerically, so `2.jpg` comes before `10.jpg`. |

The file size limit is **300 MiB per book** (314,572,800 bytes). On phones and touch devices, Bookworm warns before importing files of 200 MiB or more because the browser may close the tab if memory runs low. Bookworm checks available browser storage when the browser supplies an estimate.

EPUB and CBZ archives can contain up to 12,000 entries and 1 GiB of uncompressed data. Bookworm extracts images on demand. Each image can be up to 64 MiB. The ZIP directory has a 16 MiB limit. EPUB markup is limited to 16 MiB per file and 64 MiB in total during pagination.

### Import several books

Select multiple files with **Choose books** or **+**. You can also drop them together on the library. In browsers that support folder drops, drag a folder onto the shelf to include supported books from its subfolders. Select a shelf first to put the new books there.

Bookworm processes the queue one file at a time and shows progress for the batch and the current file. Identical files count as duplicates even after renaming. A match in the trash returns to the shelf. Two books with the same title but different contents can coexist.

An unreadable file leaves the rest of the queue running. **Stop queue** finishes the current book. **Retry skipped files** retries failed and canceled entries. Keep the tab open until the queue finishes.

## Keep several formats on one card

Choose **Edit cover and title → Book formats** on the shelf or **Edit → Book formats** in list view. Use **Add a file from this device** or **Link a book from the shelf**. A card accepts one file of each format. The first book supplies the title, cover and shelf. Adding a format selects it for reading.

Use the format button next to **Open book** or the file count in list view to switch. Each file keeps its own reading position and annotations. **Detach** returns a file to its own card. Detach the alternatives before deleting the original. Links stay on this device and are included in library backups.

If a linked Calibre folder or OPDS entry offers more formats, choose **Add** next to the format you want. OPDS links are refreshed when you request a file. If a catalog requires a password, import through **Sources** and link the imported book from the shelf. Source connections are local and do not travel with backups.

## Sources and collections

Open **Sources** in the library toolbar. On small screens, tap the tag icon first. Select a source, choose the books you want and press **Add**. Bookworm checks for duplicates in the [import queue](#import-several-books).

| Source | How to import books |
| --- | --- |
| **Folder** | Select a directory to check it and its subfolders for new and changed files. |
| **Calibre folder** | Select the root of your Calibre library. Bookworm imports titles, authors, series and tags from `metadata.opf`. **Read-only.** Bookworm never writes to Calibre. Choose a changed entry and select **Add** to refresh its details and cover from `metadata.opf` and `cover.jpg`. |
| **Calibre server** | Enter the server address, such as `http://localhost:8080`, and choose **Connect**. Bookworm adds `/opds` to the address. This is a one-way import. Open the catalog again to browse changes. |
| **OPDS catalog** | Enter an OPDS 1.x (Atom) or 2.0 (JSON) feed URL and choose **Connect**. Browse sections and pages to find books. |

> **Network catalog limitations**
>
> | Requirement | What to check |
> | --- | --- |
> | Cross-origin access | When the server has a different origin, both the feed and book downloads need [CORS](https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS) headers that allow the Bookworm origin. Check `Access-Control-Allow-Origin` on your Calibre server or proxy. |
> | Optional HTTP Basic login | Enter the username and password over HTTPS or loopback. Bookworm sends them only to the original origin, without cookies. Allow the `Authorization` header in CORS preflight responses. Bookworm saves the address only. To reopen a private source, select it, enter credentials after HTTP 401 and click **Connect**. |
> | HTTPS | An HTTPS page such as GitHub Pages can block an HTTP catalog or download as [mixed content](https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/Mixed_content). Use HTTPS for both, or run Bookworm locally on `http://localhost`. Browsers generally allow loopback addresses. |
>
> To diagnose a failure, open the browser console on the Bookworm page. Replace `YOUR_URL` in `fetch('YOUR_URL', { credentials: 'omit' }).then(r => console.log(r.status))` with the feed URL. Check the console for CORS or mixed content warnings. If the feed works but a book fails, check its direct download URL too.

For Calibre-Web-Automated, use **Calibre server** with the server root, or enter the feed under **OPDS catalog**. Select a format beside a title before downloading. The default order is EPUB, FB2, PDF, CBZ, TXT. Expand **Book details** in the import list or the book editor to inspect publication data. Cover downloads are optional and limited to 8 MiB. Bookworm keeps a small JPEG locally. For a catalog refresh, reselect the book and download it again.

When the content matches, Bookworm refreshes the same source’s details, preserving local title, author and series edits, local tags and reading data. It does not automatically remove books missing from the source. Different file contents stay separate even when a catalog reuses a UUID.

**Linked folders** require a browser with a directory picker on HTTPS or localhost. Bookworm checks folders when the library opens, when you return to the tab and every minute while the library is visible. A badge shows how many files are waiting for review. Choose **Check now** to rescan or grant access again. Disconnecting a source keeps imported copies in your library.

Scans look for new paths or changes to a book file’s size or modification time. Calibre scans also check the size and modification time of `metadata.opf` and `cover.jpg`. The first scan after upgrading may offer older entries again. For earlier imports without an edit history, existing titles and authors are kept. If you select a changed book for import, Bookworm checks its contents. Changed bytes create a separate book with its own progress and annotations. Keep the original file for sync.

When a Calibre book folder contains `metadata.opf` and multiple formats, Bookworm prefers EPUB, then FB2, PDF, CBZ and TXT. Choose **Folder** to see every supported file instead.

Bookworm downloads one selected format per catalog entry.

### Organize your books

#### Smart shelves

In **Collections**, combine collection, series, genre, tag, reading state and a rolling number of days since import. Enter a shelf name and click **Save**. Open the saved shelf to apply its rules across the library. Use **Edit** to change its rules or name. Deleting a rule keeps the books. Rules stay in the current browser profile, outside library archives.

For example, select **Unread**, enter **30** under **Added in last N days**, and save the shelf as **New arrivals**. A book leaves the shelf when you start reading it or when it falls outside the 30-day window. The file stays in your library.

#### Review duplicates

Open **Collections → Duplicates** to review matches by file hash, identifier within a source, ISBN or normalized title and author. Select the primary record before choosing **Merge**. Its metadata gains missing values, tags, genres and collections. The second file keeps its own progress and annotations in Trash. **Restore to shelf** brings that copy back and leaves the combined details on the primary record. Use **Different books** to dismiss a suggestion and **Show hidden pairs** to reset dismissals.

#### Fill metadata

Open the book editor before making manual changes and choose **Fill metadata**. Check the search box before pressing **Search**. Bookworm sends its contents, initially the ISBN or title and author, to [Open Library](https://openlibrary.org/). Selecting a result requests the edition, the work description if needed and an available cover. Review the old and new values. Only empty fields are checked by default. Save your selection or close without changes. Reopen this tool for the last five saved changes and **Undo**. Undo preserves fields edited since that change.


#### Edit and search

- **Edit one book.** Click the pencil on the shelf or in **List view**. Enter a series and volume number. Separate multiple collections, genres or tags with commas.
- **Edit several books.** In **Shelves**, click **Choose books**, select books or entire rows, then click **Collections**. You can also apply filters in **Collections** and choose **Edit books together** to update all matches.
- **Find a book.** Search by title, author, ISBN, publisher, collection, series, genre or tag. Combine filters in **Collections** and click **Show books**. Selecting a series sorts its books by volume number.

Book details stay on the device and are included in [full library backups](storage.md#full-library-backup). Source addresses and folder permissions stay in the current browser profile. Reconnect sources after restoring to another device.

## Reading and annotation

![A highlighted passage on the left and a margin note on the right](images/notes.png)

The 3D view keeps the two pages of a spread together. Use **D** to focus on a [single page](#focus-mode) or **T** to read reflowed text with adjustable type, line spacing and line length. Pages without a text layer retain their images.

Choose a tool to highlight a passage, underline it, draw or leave a [margin note](#note-tabs). With the underline tool selected, choose a straight or wavy line next to the colors. The style applies to new underlines, syncs with them and appears in text view. Use **Contents and notes** to revisit chapters, bookmarks and annotations. On image-only pages, draw freehand or [recognize the text](#reading-scans) first.

## Keyboard shortcuts

These shortcuts apply to the 3D reader when the page has focus. The [book map](#book-map) has its own navigation keys.

| Action | Shortcut |
| --- | --- |
| Next page turn | →, Page Down or Space |
| Previous page turn | ← or Page Up |
| First or last page | Home or End |
| Hand, highlighter, underline | V, H, U |
| Pen, pencil, eraser | P, G, E |
| Note or bookmark | N or B |
| Single page or reflowed text | D or T |
| Fit the whole page to the screen in focus mode | W |
| Pin the current page or peek at the pin | F or hold Q |
| Return after a jump | R |
| Zoom in, zoom out, reset | +, −, 0 |
| Show or hide the controls | I |
| Cycle through lighting presets | L |
| Open the book map | M |
| Search | Ctrl/Cmd + F |
| Undo or redo | Ctrl/Cmd + Z or Ctrl/Cmd + Shift + Z |
| Close the active panel, leave a tool or go back | Esc |

## Turning pages in 3D

Select the hand tool (**V**) and drag sideways from anywhere on a page, even when zoomed in. You can also click or tap the outer 30% of either page to turn it. Moving the pointer near an outer corner lifts it. You can catch a single page while it’s moving and pull it back. For instant turns, enable **Reduce motion**.

Each sheet has two sides. In a 34-page book, all 17 sheets start on the right, with just the inside cover on the left. Turn to pages 2–3 and one sheet rests on the left, leaving 16 on the right. For very thick books, Bookworm limits the total height of the stack while keeping both sides in proportion.

Open **Lighting and settings → Light & desk** to adjust **Book tilt** from 0° to 38°. Use **Page curl** to adjust how strongly the open pages arch away from the binding, from 100% (the default) down to 0% for flat pages. The desk lamp stays centered over the spread by default. Enable **Follow the pointer** to aim it with your mouse. **Even lighting** keeps both pages evenly lit and ignores pointer movement.

Switch off **Flickering** to steady the candle and fireplace without changing page animations. **Reduce motion** automatically stops flickering. The reader remembers your choices for each book.

## Reading scans

Open **Search → Recognize scans → Recognition language**. Choose Spanish, German, Italian, French, Russian or English. The default **Russian and English** option processes both languages together and reuses scans from earlier versions. Bookworm remembers your choice for each book on this device, independently of the interface language.

Choose the visible pages or the entire book. Bookworm skips pages that already have text. Select **Minimize and read** or close Search to keep reading while recognition runs. The percentage on the Search button shows progress. To try a different language, stop the current job or wait for it to finish. Search, copying and PDF export use the selected language. Switch back to reuse earlier results.

Return to the library or open another book in the same tab while recognition continues. The library shows the book title, progress and a **Stop** button. Reopen the book to follow the same job. When offline navigation reloads the app, Bookworm uses tab storage to resume unfinished pages.

Each completed page is saved locally. Deleting the book cancels its job. Closing the tab or manually reloading stops recognition. Reopen the book in the same browser to search or copy saved text immediately. Choose **Entire book** again to process any remaining scans.

Use the highlighter or underline tool on the original page. For copying, open **Scanned text** in Search and drag over the words on the scan. **Copy** copies the selection or the full page if nothing is selected. Check the result against the image, especially for low contrast, handwriting and columns.

Tesseract.js uses up to three parallel browser workers, depending on device resources. The offline installation includes all six language models and the recognition engine (about 23 MB in total). Each worker loads only the selected models. Recognition leaves the file unchanged. Text layers are saved separately by language in IndexedDB on this device and removed when you delete the book or clear site data. They are excluded from sync and backups. If storage fills up, the reader warns you and keeps unsaved results in memory until you close the book.

Open **Lighting and settings → Reading → Enhance scans**. Choose a paper swatch or use **Scan background** for a custom color. **Use paper color** returns to the selected swatch. Start at 120% contrast and raise it for faint print. A dark background switches to light ink.

**Preserve illustration colors** starts on. Bookworm estimates the paper tone and protects colorful regions. Pale artwork and strongly tinted paper can be hard to distinguish. Turn enhancement off to compare the original rendering. The filter applies to all rendered pages in this book, including covers, pages with OCR and image-only pages in text view. It runs before annotations and leaves the source file unchanged. The settings carry over to single-page focus.

### Export a searchable PDF

Open **Search → Download searchable PDF**. Bookworm uses saved recognition results and processes any remaining scans before downloading the whole book. You can minimize Search and keep reading. Keep the tab open until the download starts. If offline navigation reloads the app, start the download again after recognition finishes. **Stop** cancels the export and keeps completed OCR pages.

For PDFs, Bookworm adds invisible, selectable words over scans and leaves pages with existing text alone. For CBZ and other illustrated books, it renders each page as a JPEG and adds the text layer. Pages with no detected words remain visible. If the entire book has no readable text, there is no download. Open the downloaded file in a PDF viewer and use **Ctrl+F** or **⌘F** to check the result.

Export runs on this device and keeps the library original unchanged. The copy includes the page content and searchable text, excluding Bookworm notes and highlights. Treat the downloaded PDF as an unencrypted copy. Export assembles the complete PDF in memory, so large books may require more RAM than reading them.

## Note tabs

Press **N**, click a spot on the page, write a note and choose a color. Select **Done** to save it. A matching tab with the page number appears on the edge of the book. Existing notes get tabs automatically, including separate tabs for notes on the same page.

Hover over a tab or focus it with **Tab** to preview the note. Click or tap it to open the page. The reader briefly highlights the note. Press **R** to return to your previous page.

Tabs move from one edge to the other as you turn pages. On narrow screens, all tabs share the visible edge. Scroll along the tabs if they don't all fit. In single-page focus (**D**), use the tabs on the right to scroll directly to a note.

## Sound controls

The speaker in the upper-right corner works in both reading modes. Click or tap it to mute all sounds, including rain and fireplace ambience. Click again to restore your previous levels. Hover over the speaker or focus it with **Tab** to reveal the **Master volume** slider.

For individual controls, open **Lighting and settings → Sound and feedback** in the 3D book or **Font and color → Sound and feedback** in text view.

- **Book sounds** lets you adjust page turns and the sound of opening a book separately.
- **Tool sounds** gives the highlighter, underline tool, pen, pencil, eraser and notes their own volume sliders and mute buttons. Press the play button beside an effect to hear a sample.
- **Background sounds** lets you select rain, a fireplace or silence. Rain and fireplace each remember their own volume.

## Book map

Press **M** or tap the grid beside the progress slider. In text view the grid is beside the pin. The map groups facing pages and shows your marks. The filled page number identifies your reading position. The gold outline follows your selection.

Use **← / →** to select a page, **Page Up / Page Down** to browse groups of spreads, or **Home / End** to reach the first or last page. When available, the chapter and **My places** menus take you to a section or a marked page in the map.

![The book map with page two selected and all seven pages visible](images/book-map.png)

Choose **Go here** or double-click a thumbnail to open that spread in the 3D book. To keep your current place, [pin a reference](#hold-a-page-with-a-virtual-finger) directly from the map or press **Esc** to close it.

## Hold a page with a virtual finger

Keep a map, glossary or figure close while reading another chapter. Press **F** on the reference page, then continue reading. **Hold Q** to see the reference and **release Q** to return. This works in both the 3D book and text view.

- **On a spread**, open **Contents and notes → Bookmarks** to choose the left or right page. Tap the pin beside any bookmark to hold it without jumping there.
- **On touchscreens**, tap the pin in the top bar to hold the current page. Tap the numbered pin to open it, then use **×** to close. **Esc** or leaving the window also closes the preview.
- **Inside the preview**, use **+**, **−** and the percentage button to zoom or reset. Scroll independently to inspect the page and its annotations. The zoom level stays with that pin until you change it or reload.
- **Go here** moves your reading position. Use **R** to return after jumping to another spread. Simply peeking leaves progress, bookmarks and the return point alone.
- **F** replaces the pin. **Unpin** clears it. Each book has one temporary pin per browser tab. It survives a reload in that tab and stays out of cloud sync and JSON backups.

## Smart zoom

Select the hand tool (**V**) and double-click or double-tap inside a page, away from the outer edge. Bookworm uses nearby text and whitespace to find the column or figure under the pointer. On scans it looks for gaps in the page image. The original layout stays intact. Scroll, move two fingers together on the screen or drag an empty area of the desk to follow a column. Double-tap again or press **0** to reset. **Esc** resets zoom before leaving the reader when no panel or tool is active.

Dense layouts and low-contrast scans can fool the detector. Use **+**, **−** or pinch to adjust the view manually. Tap the outer edge of the sheet to turn pages.

### Focus mode

Choose **Single page** or press **D** to read one page at a time with the original layout. Scroll with **↑ / ↓**, turn one page with **← / →**, zoom with **+ / −** (30% to 400%) and reset the scale with **0**. Press **W** or select **Fit the screen** to show the whole page. The page stays fitted when you resize the window or hide the controls. Press **+**, **−** or **0** to turn fitting off. **Esc** returns to the spread containing the current page. Each book remembers its zoom, fit setting and scroll position in this browser.

Press **N** and tap the page to write a note. Tap an existing note to edit or delete it. Highlights, underlines, drawings, the eraser and undo history are shared with the 3D book. Press **V** to return to the hand tool.

In either view, use **I** or the eye button to hide and restore the controls. The full-screen button appears in supported browsers. **Reduce motion** in settings follows your system preference until you change it for the book. It switches the 3D reader to instant page turns and stops the corner lift and flickering light. Audio settings remain shared.

After jumping from a search result, contents entry or internal PDF link, use **Back to where I was reading** or **R**.

For backup, transfer and recovery instructions, see [Storage and sync](storage.md).
