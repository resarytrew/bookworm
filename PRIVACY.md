# Bookworm privacy guide · 2.0.0

New libraries start in this browser. Reading a local book, adding a note and running OCR work without a sync account. **About Bookworm → Privacy** shows your current connection and controls for pausing, locking and erasing data.

Desks, quote cards and notebooks stay in this browser’s local storage. A quote can contain text from your books. Enabling book sync does not upload these workspaces. [Full library backups](docs/storage.md#full-library-backup) include them. Exported Markdown files are plain text.

## Where your data goes

| When | Recipient | Information |
| --- | --- | --- |
| Load Bookworm, navigate or update the offline app | Your host and its proxies or CDN | IP, time, browser headers, URL and any host cookies. Reader URLs can contain a local book ID. Public app files can download before you accept an update. |
| Enable Firestore sync on a configured static site | Google Cloud Firestore in the displayed project | Encrypted reading records, vault address, book and annotation IDs, sizes, timing, IP, site origin and SDK information. The browser encrypts the content with AES-GCM. The library code stays on your device. |
| Enable server sync | The displayed Next.js host and its database operator | The server receives your code, book IDs and readable progress, notes, labels, drawings, positions and edit history. The operator can read this content. Use a trusted HTTPS server. |
| Search Open Library or select a result | openlibrary.org and covers.openlibrary.org | Your search text, often the ISBN or title and author, edition and cover IDs. |
| Browse or import from OPDS | Your catalog and approved download or cover hosts | Requested paths, search terms, book or cover selection, IP and potentially the site origin. Basic credentials go to the original origin. A saved URL can contain a secret token. |
| Open sources on Next.js or use the optional Z-Library integration | Your server, its local OPDS bridge and potentially its upstream provider | Opening sources checks configuration. Using the bridge sends catalog credentials and requested paths to the server. Book bytes pass through the server. |
| Check for releases manually or enable daily checks | api.github.com | A fixed request for the latest Bookworm release, IP, time and browser headers. The check omits cookies, referrer, installed version and library data. Following a link opens the destination in your browser and may use your account there. |

Sync can run at startup, on import, while reading, after reconnecting and when backing up or restoring a linked profile. It includes timestamps, deleted marks, revisions and anything you type or paste. New sync records omit original files, filenames, titles, covers, collections and automatically extracted quotations. Older installations may still contain uploaded originals. Transfer and remove them separately before changing codes.

A new library uses a library-specific HMAC identifier. Older libraries send the file SHA-256 until upgraded by a code change. Rotation revokes access but retains the identifier namespace for upgraded libraries. Someone who retained the SQL code or the decrypted Firestore namespace can still compute IDs for known files and compare them with observed IDs. This alone does not grant access to the active library.

## On your device

The first time you use Read aloud, Bookworm downloads about 40 MB of English voice files and software from your Bookworm host. Speech is generated on your device. The installed app caches the files for offline use.

Reading history stores up to 60 page visits, the reading view, position and up to 30 timing samples per book in unencrypted browser storage. Tab-only profiles use session storage for this history. The history contains no note text or quotations. It stays out of sync and library archives. The current page and annotations still follow your sync settings.

Local files, metadata, folder permissions, sources and preferences use browser storage. The basic local library has no separate Bookworm password. Linked profiles encrypt device snapshots. A saved code, a device link or access to scripts on the same origin can expose data. Use the tab-only option on shared devices and lock the profile when finished. Browser session restore may restore tabs. Keep the code separate from your device.

Pausing stops sync for this installation. A request already sent cannot be recalled. Other devices have their own permissions. Locking removes the selected saved credential and leaves local copies. Neither action revokes a leaked code. Change it from a trusted device.

## Erasing data

Back up first, finish edits on every device and close other windows. Removing a book from a shelf or moving notes to Trash preserves recoverable data. Use **Manage data deletion** for permanent actions and enter `DELETE` only after reviewing the scope.

- Clearing revision history keeps current marks. Erasing a book’s reading data resets its progress and annotations on this device and the active service.
- Both partial server operations change the library code. Save the new code after reload. Other devices must reconnect and add the original files again. They retain their old offline profiles. Importing old backups or explicitly linking old copies can restore erased data.
- If interrupted, keep the original code and browser data. Reopen the same profile on the same site and choose **Resume interrupted deletion** in Privacy. For a tab-only code, open the profile locally with the old code first and authorize sync again.
- Deleting the active server library revokes its code. A revocation record remains. Earlier retired vaults, orphaned subcollections, logs, backups and copies on other devices can remain. Contact your operator about retention and server-side cleanup.
- Erasing device data clears Bookworm library stores, pending edits and saved preferences for this browser origin. It does not remove downloaded exports, originals outside Bookworm, host logs, browser history or other devices’ copies. JSON exports contain readable notes. Full library archives are password-protected.

## Choosing an edition

The distributed static ZIPs omit Firebase. A custom build can enable a specific project. The upstream Pages workflow selects its own project. Automatic release checks start off. No Checks disables the GitHub API check. Private also omits the external catalog, metadata and cloud integrations and restricts page connections. Private still needs a trusted host for the app and updates.

The Private ZIP includes a `_headers` rule for hosts that support it. Other hosts must set the following response headers on the actual `sw.js` URL and verify them after deployment. The page policy alone does not cover the service worker.

```http
Content-Security-Policy: default-src 'none'; script-src 'self'; connect-src 'self'
Referrer-Policy: no-referrer
```

The hosted reader uses Firestore in Frankfurt, Germany (`europe-west3`). At the 1.1.0 review, the database retained one hour of document versions. Scheduled backups and extended point-in-time recovery were off. Google Cloud Logging used global storage with 400 days for required logs and 30 days for the default bucket. Project-level Firestore Data Access logging was not explicitly enabled.

Your hosting operator controls access logs, administrator permissions, backups, retention and the code served to your browser. For a private deployment ask the operator about these settings. See [security reporting](SECURITY.md) for software issues.
