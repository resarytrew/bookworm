# Run Bookworm on a NAS with Docker Compose

The [Bookworm Reader preview](https://github.com/users/resarytrew/packages/container/package/bookworm) runs on x86-64 (`linux/amd64`) NAS devices and Linux hosts. You need Docker with Compose and a [browser with WebGL 2](../README.md#requirements). The image is public. You can pull it without signing in to GitHub.

**Your books stay in the browser.** The container serves the reader. Each browser profile keeps its own books, reading progress, annotations, desks and notebooks. This preview has no cross-device sync or server-side library. It needs no database or Docker volumes. Mounting a NAS folder won't add its books to the shelf.

## Start the reader

1. Create a folder for Bookworm and save the following as `compose.yaml` inside it.

   ```yaml
   services:
     bookworm:
       image: ghcr.io/resarytrew/bookworm:preview
       ports:
         - "8787:8080"
       restart: unless-stopped
   ```

2. From that folder, start the container and check its status.

   ```sh
   docker compose up -d
   docker compose ps
   ```

3. On the same network, open `http://YOUR-NAS-IP:8787/` in your browser. Replace `YOUR-NAS-IP` with your NAS address, for example `http://192.168.1.50:8787/`. If port 8787 is busy, change the first port in `8787:8080` and use the new port in the URL.
4. Choose **Add sample book** to test the reader. On a desktop, select **Place on desk** and turn a page. Reload the page to check that your book is still on the shelf.

## Set up HTTPS before importing your library

HTTP on a local network works for basic reading. For offline use and encrypted library backups, serve Bookworm over HTTPS. On a NAS with a reverse proxy, forward the root of a dedicated HTTPS hostname to `http://127.0.0.1:8787/` if the proxy runs on the NAS host. Use a certificate your browser trusts.

Keep using the same protocol, hostname and port. Switching from an HTTP address to an HTTPS hostname opens a separate browser library. If the shelf looks empty, return to the original address in the same browser profile. Keep your original files and [back up your library](storage.md#full-library-backup) before clearing site data. A NAS backup of the container won't include browser data.

## Connect Calibre or OPDS

Open **Sources** and choose **Calibre server** or **OPDS catalog**. Enter an address reachable from the device running the browser. For Calibre, enter the server address and Bookworm will append `/opds`. For OPDS, enter the feed URL.

If the catalog uses a different protocol, hostname or port, its server must allow the Bookworm origin through CORS for both the feed and book downloads. When Bookworm runs over HTTPS, use HTTPS for the catalog and downloads too. See the [catalog setup and troubleshooting guide](reading.md#sources-and-collections).

## Update the preview

Run these commands in the folder containing `compose.yaml`.

```sh
docker compose pull
docker compose up -d
```

To stop and remove the container, run `docker compose down`. Your library stays in the browser.
