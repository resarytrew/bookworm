# Bookworm · Tiny Voca English

Standalone browser experiment. From the repository root with Node.js 24:

```sh
npm ci --prefix prototype/tts
npm start --prefix prototype/tts
```

Open http://127.0.0.1:4178 with a recent Chrome. The first start downloads
[the model and pronunciation dictionary](https://huggingface.co/oddadmix/tiny-voca-english/tree/fdc1245c29917d7fc71192ebf7103370ca2a3195)
and their licenses into the ignored assets directory. The server verifies
SHA-256 on startup. Subsequent starts work without Internet as long as
the dependencies and assets stay on disk. The local server must be running
to open the page. It only serves an allowlist of files.

Inference uses ONNX Runtime Web in a dedicated worker with one WASM thread.
The UI reports summed inference and normalization time, excluding model
load, text preparation, WAV packaging and playback. Audio starts after all
chunks are ready. The 3000-character limit bounds memory use.

The simplified English frontend uses the supplied Dizione lexicon and
stress markers. It does not reproduce contextual pronunciation, number
expansion or neural pronunciation prediction. Unknown words are spelled
out. Model license and dictionary attribution are in assets/LICENSE and
assets/LICENSE.cmudict.

For a browser smoke test, install the root project's dependencies as well,
start the server and run `node prototype/tts/smoke.mjs` with Chrome
installed. This checks all voices, local synthesis after disconnecting,
playback, WAV downloads, longer text and input validation.
