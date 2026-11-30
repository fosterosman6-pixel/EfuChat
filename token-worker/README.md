# EfuChat call-token server

Cloudflare Worker `efuchat-agora-token`. The app POSTs `{ channel }` to `/token` with the
user's Firebase ID token and gets an Agora RTC token (uid 0, 1 hour, renewed by the app).

Settings on the Worker:
- `AGORA_APP_ID` (text): `8af9286daac94ca7b6e2d14090f0cdff`
- `FIREBASE_PROJECT_ID` (text): `project-72f5d6ed-81b6-4920-86b`
- `AGORA_APP_CERT` (secret): the Agora project's primary certificate. Set it in the
  Cloudflare dashboard only; never commit it.

The token layout matches Agora's `RtcTokenBuilder2.buildTokenWithUid` (checked against the
`agora-token` package).

## Reel videos (free file bucket)
Reels are stored in the R2 bucket `efuchat-reels`, bound to this Worker as `REELS`. Routes:
- `PUT /reel/up` (signed-in, `content-type` mp4/mov/3gp/webm, `content-length` up to 100 MB) returns `{ path: "reels/{uid}/{file}" }`.
- `GET /reel/{uid}/{file}` plays the video (public, supports Range so it can start and seek).
- `DELETE /reel/{uid}/{file}` removes my own file.
Local test: `node token-worker/test-reels.mjs` (in-memory bucket, fake Firebase login). The app's `REELS_ENABLED` stays false until the new app build is out.

## Back office (ERP) for EfuLogistix and Technologies
Read-only summaries for the company back office (the CRM). Header `X-Erp-Key`; the key is checked
against the secret `ERP_KEY_HASH` (SHA-256 hex of the key). The key itself is only in the back office
settings (`Apps__EfuChat__ErpKey`). Nothing is changed in EfuChat.
- `POST /erp/summary { p_day: "YYYY-MM-DD" }` (Malawi day) returns `{ day, stats: { active_users, new_users, listings_new, reports_open, market_fees, messages_opted_in } }`.
- `POST /erp/people { p_since, p_after?, p_limit? }` returns people who joined, were active or changed their
  message choice since then, sorted by phone, at most `p_limit` (1 to 5,000) after `p_after`.
- Test: `node token-worker/test-erp.mjs` (fake database; covers the key check, paging past 1,000 and sorting).
- Needs the collection-wide indexes on `private.settings.companyMessages` and `settings.companyMessagesAt` (`firestore.indexes.json`).
