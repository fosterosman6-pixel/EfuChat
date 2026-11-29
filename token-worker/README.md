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
