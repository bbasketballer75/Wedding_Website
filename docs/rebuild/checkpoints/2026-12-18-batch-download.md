# 21-photo batch download — root cause and fix (2026-12-18)

## Symptom

`POST /.netlify/functions/download-pack` with the first 21 gallery photo ids (ordered by
`album_sort_order nulls last, id`) returned HTTP 504, then HTTP 502 `Sandbox.Timedout` after 30 s.

## Root cause

Netlify's synchronous Function response payload limit is **6,291,556 bytes (6 MiB)**. Once the
images were warm, the same 21-photo request failed in 2.09 s with:

`{"errorType":"Function.ResponseSizeTooLarge","errorMessage":"Response payload size exceeded maximum allowed payload size (6291556 bytes)."}`

Each of the 21 photos succeeds individually (HTTP 200, 244–1,965 ms, 0.06–2.39 MB ZIP);
together they are **14,403,698 bytes** before the function's base64 response inflation (~19.2 MB).
The earlier 30 s timeouts were cold-cache symptoms of the same impossible response. No timeout
tuning or retry can make this synchronous function return a 21-photo archive.

## Fix

- The browser ZIP is now the only batch strategy for 1–50 photos. The server-pack strategy,
  endpoint field and count-header handling were removed, along with
  `rebuild/netlify/functions/download-pack.ts`, its unit test and the `[functions]` block in
  `rebuild/netlify.toml`.
- Updated gallery download tests to assert 21 photos fetch and package in the browser, plus the
  20-photo and invalid-count cases.

## Verification

- Targeted gallery tests: 97 passed.
- Full rebuild suite: 136 passed / 1 skipped; 1,170 passed / 9 skipped (removed 20 server-only tests).
- `tsc --noEmit`, ESLint, Prettier: clean.
- `npm run build:prod`: exit 0. Strict budgets: PASS (initial 119.9/180 KiB, total 406.6/450 KiB, CSS 27.3/40 KiB).
- PR #395 merged as `5f4f9b58`; Netlify deploy `6b2496faf661504256641df0` reached **ready** for that
  commit at 2026-12-18T02:14:37Z.
- Main CI on `5f4f9b58`: PR CI, CodeQL and Lighthouse CI all **success**.
- Old `POST /.netlify/functions/download-pack` → **404**; production `gallery-route` chunk has no
  `download-pack`/`server-pack` references.
- **Live production browser test** (Playwright, headless Chromium): opened `/gallery`, entered Select,
  loaded more tiles, selected **21 photos**, clicked Download Queue → Download Batch Zip. Received
  `theporadas-photos.zip`, **5,116,354 bytes**, in 27.56 s; Python `zipfile` reports **21 entries**,
  `testzip()` is `None` (all CRCs OK), uncompressed 5,113,788 bytes. The page reported
  `Downloaded 21 photos.`
