# Browser practice runner

Run Code loads only the selected runtime. Wasmer runs QuickJS (JavaScript and transpiled TypeScript), Python, SQLite and compiled C/C++. Runno hosts Clang and LLD. Java and Go require the existing server runner. The editor labels server execution. Local failures never retry on the server. Submission and grading are independent of practice output.

The app transfers code, input and runtime bytes to a sandboxed iframe with an opaque origin. Its worker runs the guest in a disposable WASI filesystem. Keep user source out of the frame HTML and out of host JavaScript. The runner receives no app credentials. No cross-origin isolation headers are required.

- The five-second budget includes compilation and excludes asset downloads.
- Each guest linear memory is limited to 128 MiB. Browser memory also includes the compiler, filesystem, Wasmer and worker overhead.
- Code and input are limited to 32,000 and 8,000 UTF-8 bytes. Combined output is capped at 16 KiB.
- QuickJS provides `readline()` and `console.log()`. SQLite starts with an empty in-memory database each run.

From `client`, run `npm run test:sandbox` with Playwright Chromium installed or set `CHROME_CHANNEL=chrome` for installed Chrome. The test serves the sandbox under the site's content security policy.

The dev and build scripts verify pinned downloads and regenerate `public/sandbox`. When changing the toolchains, update the checksums in `scripts/prepare-sandbox.mjs`, the cache version in `src/lib/practiceRunner.ts` and `public/sandbox-notices.txt`.
