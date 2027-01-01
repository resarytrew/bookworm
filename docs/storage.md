# Storage, sync and backups

[Bookworm](../README.md) · [Back up a library](#full-library-backup) · [Transfer notes](#portable-backups) · [Connect a device](#sync-across-devices) · [Recover a note](#note-history-and-conflicts)

**Keep a copy of each original outside the browser.** Clearing site data removes imported books and pending edits. Sync can restore reading data when you add the same file again. Only a full library archive contains the books themselves.

## Where your books live

| Edition | Book files on each device | Reading data |
| --- | --- | --- |
| All editions, default | IndexedDB | This browser profile only |
| GitHub Pages with sync | Encrypted IndexedDB | Firestore records keyed by library-specific ID for new libraries, with encrypted progress and annotations |
| Local development with sync | Encrypted IndexedDB | PGlite in `.folio-db/` |
| Self-hosted server with sync | Encrypted IndexedDB | PostgreSQL via `DATABASE_URL` |

Use HTTPS or localhost for sync and backups. Without Web Crypto, Bookworm falls back to browser-only storage. See [How the storage layers fit together](architecture.md#storage-and-sync) for the differences between local copies and remote records.

## Catalog connections and privacy

- **Linked folders.** Bookworm keeps directory handles and scan records in the browser. Disconnecting a folder removes its link and scan records. Imported books stay on the device.
- **OPDS.** Bookworm saves the catalog address. Enter login details in the separate fields. Basic authentication is available over HTTPS or loopback, and Bookworm sends the authorization header only to the original origin. Linked downloads and covers can come from other hosts.
- **Open Library.** Searching sends the text in the search box to `openlibrary.org`. Selecting a result can request edition and work records there and an image from `covers.openlibrary.org`. The lookup sends no book file or annotations.

## Why Bookworm keeps files local

To put a bookmark back on page 42, Bookworm only needs to identify the file and remember the page. Your browser computes a SHA-256 fingerprint when you add the book. Two devices can match their copies without uploading the book.

> **Keep the original file.** If Calibre or an EPUB editor rewrites even one byte of internal metadata, the SHA-256 fingerprint changes. Bookworm treats the edited file as a separate book. Notes, highlights, bookmarks and reading progress do not transfer automatically. Import the same unmodified file on every device. Renaming it is fine.

- **Privacy.** A private manuscript, textbook or annotated PDF stays under your control. The sync service never needs a copy of its pages, cover or filename.
- **Offline access.** Once the app is ready for offline use, you can read an imported book even when the sync service is unreachable.
- **Less data to transfer and store.** Adding a large scan sends only a small reading record when sync is enabled. Bookworm avoids hosting and redistributing readers’ files.

If you used an earlier release, [check for uploaded copies](#move-files-from-an-older-installation) before changing your sync code.

## Install Bookworm and read offline

When an updated offline copy is ready, choose **Update now** in the library or **Later** to keep reading. You can return to **About Bookworm** to apply it. Finish imports and close other Bookworm windows first. The browser can also activate a waiting update normally after all windows close. No update prompt interrupts the reader.

**About Bookworm** shows the current version and local release notes. On self-hosted builds, **Check for updates** asks GitHub for the latest stable release. Automatic checks are off by default. If enabled, they run when Bookworm is visible and online, with a day between attempts. Turning them off cancels a pending automatic check. A request already sent cannot be recalled.

GitHub can see your public IP address, request time, browser headers and the repository being checked. The check uses an isolated frame with an opaque origin, omits credentials and referrer, and sends no library content, server address or installed version. If isolation or cross-origin access is blocked, the check fails without a direct fallback. Opening the release history or notes is a separate visit to GitHub and may use your GitHub login.

The preference, last check and skipped version stay in this browser. A manual check shows a skipped version again. Only the host can deploy new server files. To disable GitHub API checks entirely, use the **no-checks** archive or build with `BOOKWORM_UPDATE_CHECKS=off`. This does not disable updates from your own host or other features such as optional cloud sync.

Open the production build on HTTPS or localhost. In **About Bookworm** on the shelf, wait for **Bookworm is ready for offline use**. Choose **Install Bookworm** where offered, or use the browser’s install menu. In Safari on iPhone or iPad, choose **Share → Add to Home Screen**. Check readiness in the installed app before disconnecting.

Every imported book is stored on this device and opens offline. If sync is enabled, reading progress and annotation edits sync when you reconnect with Bookworm open or next launch it online. Accessing synced version history needs a connection.

## Choose a backup

| | [Library archive](#full-library-backup) | [JSON export](#portable-backups) |
| --- | --- | --- |
| Scope | All shelves in this profile on one device | One book |
| Original book files | Included | Keep separately |
| Reading data | Progress, marks, saved history and settings | Progress and current marks, including deleted ones |
| Protection | Password required, no password recovery | Unencrypted, even with sync enabled |

Neither format includes cached OCR text. You can run recognition again on the destination device.

## Desks and notebooks

Each named desk saves the arrangement of books, open pages, quote cards and notebook in this browser’s local storage. These stay on the device even when book sync is enabled. A highlight in the original book follows the normal annotation sync rules. The card you make from it belongs to the desk.

Move desks between devices with a full library backup. On the restore screen, select **Import desks from the archive**. This choice is independent of the settings checkbox. If two versions differ, Bookworm keeps them separately. A single book’s JSON export does not include the desk.

## Full library backup

The backup dialog shows estimated browser storage usage and remaining quota for the site. **Request persistent storage** asks the browser to protect local data from automatic removal under storage pressure. Browsers can decline. Clearing site data manually still deletes local content, including offline copies and pending edits.

The shelf reminds you to back up a nonempty library until you export an archive, then every 30 days. Dismiss a reminder to snooze it for seven days. The date records the last archive download started in this browser for this library. Confirm that the file was saved.

Use **Library backup** in the shelf toolbar on HTTPS or localhost. This includes every shelf on this device in the current profile, even when a filter is active. Back up each device that holds unique files.

1. Choose **Back up**, enter a password of at least eight characters twice and select **Download archive**. Keep the resulting `.bookworm` file and the password separately. There is no password recovery.
2. In the destination library choose **Restore**, select the archive and enter its password. **Verify archive** checks the complete file before any library changes. Review the book and annotation counts and decide whether to apply the saved settings.
3. Choose **Restore library**. New books recover their original files, shelves, titles, authors, binding colors, progress, bookmarks, drawings, notes, deleted marks and saved history. The settings option restores shared preferences, shelf lighting and new books’ reading and focus settings.

For newly restored books, the archive restores publication details, saved cover thumbnails and up to five Open Library changes. Reconnect sources and recreate smart shelf rules in the destination browser. Dismissed duplicate suggestions can appear again.

Matching files keep their current metadata, progress and edits. Restore adds missing annotations and history, counts conflicting marks and leaves the current versions in place. If storage or connectivity runs out, completed books remain available. Run restore again to finish. Allow space for the archive and keep the tab open. Each book can have up to 64 MiB of archive metadata, including its annotations and history.

New archives store book data in individually authenticated 4 MiB chunks. This version can restore older archives. Update Bookworm on the receiving device before opening a new archive. The browser encrypts the archive using Web Crypto with AES-256-GCM and a password-derived key (PBKDF2-HMAC-SHA-256, 600,000 iterations). Library access codes, temporary pins and device credentials stay out of the archive. Finish pending saves before exporting.

## Portable backups

For one open book, use **Contents and notes → Notes**.

1. Choose **Save JSON**. The versioned backup contains the current page, bookmarks, margin notes, highlights, underlines, pen and pencil strokes. Markdown remains available for a readable outline.
2. Keep the original book separately. **The JSON file is unencrypted**, even for a cloud library. It includes deleted annotations. Store it somewhere private.
3. Add the book on the destination device. Choose **Load JSON** under **All annotations** or in the open book. Bookworm checks the SHA-256 digest of the original bytes and the page count. A renamed file works. Only the shelf offers a manual exception when one different file has the same title, author and page count. Review it carefully because highlights can shift.
4. Review the counts and confirm. Existing marks with conflicting IDs are kept. Repeating an import from the same backup skips marks already present. Deleted entries cannot erase matching live notes. Schema 2 includes a checksum for accidental corruption, stable annotation IDs, timestamps and text around new selections. Older version 1 exports receive structural validation only.

### If a save fails

Pending changes are recorded in this browser's IndexedDB, separately for each book and library. Cloud and server journals are encrypted. Failed writes retry while the reader is open, when connectivity returns and when you reopen the book. Use **Retry save** for an immediate retry. If the warning persists, export JSON before leaving. Clearing site data also removes pending changes.

## Sync across devices

Sync uses a library-specific ID (the file SHA-256 in older libraries until code rotation), reading position and timestamp, and annotations (including bookmarks, drawings and note history). Someone with a copy of a file can match its fingerprint. Anything you type or paste into a synced note travels with that note.

Bookworm does not sync titles, authors, filenames, covers, shelves, collections, series, genres, tags, settings, device names or automatically extracted excerpts. To transfer your books and organization to a new device, restore a [full library backup](#full-library-backup) before adding the same files there. Existing matches keep their local book details.

1. On GitHub Pages, open **Sync devices** and create a library. To include existing books, check **Link books in this browser**. It copies files into the linked profile on this device and syncs reading data. On the server edition, open **Sync devices** and enable server sync to create a code. See the [privacy guide](../PRIVACY.md) for server access and deletion controls.
2. Enter the same private code on the other device. Keep the code safe. It grants access to reading data and cannot be recovered.
3. Add the same file there. Its name can be different. Bookworm matches the contents and restores marks and progress. Different file contents, even another edition with the same title, get a separate reading record.

Removing a book on one device leaves synced reading data intact. Add the file again to reconnect it. Disconnecting on GitHub Pages returns to the local profile. To reopen a linked profile you need its code. Keep your originals or encrypted backups outside browser storage.

### Change your sync code and link

1. Let pending changes sync on all your devices. Keep a [library backup](#full-library-backup) on a trusted device.
2. On that device, open **Sync devices → Change code and link → Confirm change**. Keep the tab open until Bookworm displays the new code. If the connection drops, retry the change in the same browser profile before clearing any site data.
3. Save the new code. Use **Copy code** or the link button to reconnect your other devices. Enter the new code while the previous profile is still selected to keep its local books and pending edits. On a fresh device, add the same book files as usual.

Once the change finishes, the service rejects the old code and every link containing it. Reading positions, annotations, bookmarks, deleted marks and revision history transfer together, including records for books missing from the current device. Previously downloaded copies remain on other devices. Anyone with the current code or link can also change it, so keep both private.

On GitHub Pages, the browser transfers any legacy cloud files to this device first. It then pauses writes to the old library and encrypts the reading records again under the new code. If interrupted, the write lock expires after one hour. The old code remains valid until the transfer completes.

### Move files from an older installation

> **Old cloud copies are not deleted automatically.** Transferring books leaves their files in Firestore or on your server until you explicitly remove them. On GitHub Pages, complete cleanup before changing the sync code while you still have access to the old library.

After updating the server or Firestore rules, open **Sync devices → Books from an earlier version**.

1. **Transfer.** Choose **Transfer to this device**. Bookworm downloads the files, verifies each copy by SHA-256 and links the existing reading data.
2. **Back up.** Save a [full library backup](#full-library-backup) and verify the archive before removing anything.
3. **Remove.** Return to **Books from an earlier version**. If you closed the dialog, choose **Transfer to this device** again to verify the local copies. Choose **Remove verified files from the cloud** and confirm. Other devices will need the original files locally.

## Find and recover notes

Open **All annotations** on the shelf to search across books by title, author, quote or note. Click a result to open its page. **Trash** lets you restore deleted annotations and locally archived books.

### Note history and conflicts

Select the clock icon beside a note in **Notes**, **All annotations** or **Trash**. Review the text and color, then choose **Restore version**. The current version stays in history. If the note changes while you are reviewing it, refresh the history before trying again.

- Concurrent edits keep both texts as separate notes. The second copy is listed in **Notes** even when the page markers overlap.
- If a note changed while the editor was open, review its new text before confirming deletion. A deletion sent from a disconnected device cannot erase a newer revision.
- A late edit to a deleted note appears as a draft under **All annotations → Trash → Version history**. Restore it explicitly to put it back on the page.
- History follows the storage backend. Firestore history uses the existing encrypted revisions. For older browser and SQL libraries, history starts with the first change saved after version history became available. JSON exports contain current annotations including deleted ones. Earlier revisions and drafts stay in the source library.
