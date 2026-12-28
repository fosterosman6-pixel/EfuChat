# EfuChat: rules for every session

Read this first. Keep it updated when something changes.

## What this is
EfuChat: chat, feed, stories, reels, market and send-money app for Malawi, a product of EfuLogistix and Technologies. Expo / React Native app (`src/`), Firebase backend (rules, `functions/`), a web admin (`admin/`). Brand: EfuLogistix navy and lime, Open Sans.

## Rules (from the owner)
- New screens or layout changes: send drawn mockups (pictures) first, build after approval.
- Leave existing icons alone unless asked. Text must never be small (WhatsApp-size or larger, for users with sight problems).
- Check first (typecheck, rules tests); build the APK only when told ("Build"). Batch changes; use `[skip ci]`.
- Do not name technology providers in public text (terms, privacy, store text). Never enter secrets for the owner.
- Money: paid directly with Airtel Money and TNM Mpamba, no in-app balance.
- Booking a matola: opens the EfuLogistix app for now; booking inside EfuChat comes later.

## Harness
- App: `npm run typecheck`. Server functions: `npm --prefix functions run typecheck`.
- Security rules (40 tests): `npx firebase-tools emulators:exec --only firestore --project demo-efuchat "npm --prefix rules-test test"` after `npm --prefix rules-test ci`.
- Lint: `npx eslint src` (config `eslint.config.js`): 0 errors, 55 warnings. The warnings are the new React-compiler rules (state set in effects, refs read in render, `Date.now` in render); they are downgraded to warnings because rewriting them changes how chat, call and other screens behave and there is no device test yet. Fix them screen by screen. Lint can gate on errors.

## Untested areas (no automated tests)
Every screen, the offline and push behaviour, calls, and all server functions (only the security rules, `token-worker/test-reels.mjs` and `token-worker/test-erp.mjs` have tests).

## Storage rules
- Reels no longer use Firebase Storage (see Known problems); the rest of `storage.rules` is for avatars, posts, stories and listings, which the app does not upload yet.
- `storage.rules`: only exact image, video and audio types are accepted (no SVG, no scripts, no other files). Chat storage is read-only for members because chat media is sealed and kept in the database. Rules load in the emulator; they are not deployed (needs Firebase Blaze).
- `npm audit` shows 11 issues in `@react-native-firebase/*` and `expo`; the only offered fixes are older major versions, so they are not applied. Re-check after the next Expo upgrade.

## Known problems
- Airtel and TNM collection and payout are not connected (`functions/src/mobileMoney.ts` TODOs); needs merchant accounts.
- Reels are written (`src/app/(tabs)/reels.tsx` (a swipe tab between Home and Market, 28 Dec 2026; swipe order Home, Reels, Market, Messages, Access), `create-reel.tsx`, `src/lib/reels.ts`) and now use the free R2 bucket `efuchat-reels` through the Worker (`token-worker/`), not Firebase Storage. Worker deployed with the `REELS` binding; `REELS_ENABLED` is true in the build of 30 Nov 2026; a reel has never been tried on a real phone yet. Rules require a reel's video to sit in `reels/{my uid}/` (tests cover it). Group calls still show "coming soon".
- Group invite link, chat search, group photo at creation and QR scan/My code are built (30 Nov 2026), compile-checked and rules-tested only; not tried on a phone and not in an APK yet (needs the new `expo-camera` module, so build once). Invite: `chats/{id}/invites/{inviteId}` holds the group key sealed with a secret that lives only in the link `https://efulogistixtech.com/efuchat/join#chatId.inviteId.secret` (page `company-site/efuchat/join.html` in the EfuLogistix repo opens `efuchat://join/<code>`). A joiner adds only themselves with their own key copy (`gkeys.N.from.<uid>` says who wrapped each key, also used by admins adding people). The link stops working when the group key changes (someone removed) or an admin resets or turns it off. Search runs on the phone over the latest 1,000 messages (`searchMessages`). QR codes: `efuchat://user/<uid>` for a person, the invite link for a group (`src/app/scan.tsx`, `src/components/QrCode.tsx`).
- Matola fare is fixed at MWK 3,500 until EfuLogistix can quote.
- Send money (30 Nov 2026) works by USSD: the app opens Airtel Money `*211#` / TNM Mpamba `*444#` with the receiver's number copied; the sender records it (`payments`, `method: 'ussd'`) and only the receiver confirms. EfuChat never holds money; PayChangu is switched off. Receiving numbers (`payouts/{uid}`) are readable by signed-in users. Tried on a real phone: works.
- Market selling options (30 Nov 2026, compile-checked and rules-tested, not yet on a phone): stock (`quantity`, counted down when an order is delivered, sold out at 0, seller can restock), discount (`salePriceMWK`, optional `saleEndsAt`; price today = `priceNow`), how buyers pay (`cashPayment`, `walletPayment` = mobile money to the seller's Wallet number) and delivery (`pickup`, `matolaDelivery`). Orders carry `qty` and `payment: 'cod' | 'mobile'`; rules check the price, stock and that the option is offered. Deals filter and new town picker (`src/components/TownPicker.tsx`, towns in `src/lib/towns.ts` with rough positions for "Use my location").
- Screen upgrade (30 Nov 2026, compile-checked only, not on a phone): Home search bar, pill tabs, Follow on posts, Like/Comment/Tip/Share pills (Tip opens Send money); Chats search, pin up to 3 chats (kept on the phone, `efuchat.pinnedChats`), hold for pin/mute; Market Filters/Sort/Deals row, condition badge, seller photo and name on cards; profile tabs Posts/Reels/Market/About, photo viewer with pinch zoom (`src/components/PhotoViewer.tsx`, no gesture library); My shop stat cards and empty states; shop opening hours and a daily break (`shops.hours` 7 strings, `shops.brk`, `openNow`); full-width bottom bar with a square + button, red unread badge, storefront icon for Market, Me shows your photo or a person icon. New icons added: `sort`, `clock` (existing icons unchanged).
- Seller tools and swipe tabs (30 Nov 2026, compile-checked and rules-tested, not on a phone): on my own item, Edit item (the Sell screen with `?id=`, `saveListingEdit`: photos added/removed, new cover when the first photo changes; category can't change) and Discount (sheet, start/remove); ⋮ has Mark as sold, Pause, Delete. Bottom tabs are now `expo-router/js-top-tabs` at the bottom (needs `react-native-tab-view` + native `react-native-pager-view`): swipe between Home, Chats, Market, Me; the + is drawn by `TabBar` and is not a page (`(tabs)/plus.tsx` removed).

## Calls keep going (30 Nov 2026, compile-checked only, never built yet)
- The call lives in `src/lib/callSession.tsx` (provider in the root layout), not in the call screen: back, the Android back button and the new Minimise button leave the call running; only the red button or the other person ends it. A green bar (`src/components/OngoingCallBar.tsx`) over every screen returns to the call or ends it. A second incoming call while on a call does not take over the screen.
- Background: a local native module `modules/efuchat-call-service` (Kotlin, foreground service type microphone|camera with an ongoing "call in progress" notification) starts when the call connects and stops when it ends, so Android keeps the microphone on with the app minimised. Ring sounds play in the background. The Kotlin has not been compiled yet: the next APK build is its first check.
- The call screen shows the other person's photo.

## End-to-end encryption (built, not deployed)
- Messages, photos, voice notes, files, locations, contacts, the chat-list preview and the pinned message are sealed on the phone before they reach the database. Core: `src/lib/e2eeCore.ts` (tweetnacl box/secretbox, scrypt for the PIN; tests: `npx -y tsx scripts/test-e2ee.ts`). Phone glue: `src/lib/e2ee.ts` (key in secure storage, public key `users/{uid}.e2eePk`, PIN-sealed backup `users/{uid}/e2ee/backup`). `chats.ts` and `media.ts` encrypt on send and decrypt on read, so screens still see plain `text`/`media`.
- Money cards and call lines stay readable (the rules check them against server records). Group key per epoch (`gv`, `gkeys`): new epoch when someone is removed; people who leave are not rotated out.
- Screens: PIN setup/entry (`src/components/EncryptionGate.tsx`), the notice at the top of a chat, the security code (`src/app/security-code.tsx`).
- Rules reject plain text, plain files, plain previews. Rules tests (35) cover it. E2EE core tests (`npx -y tsx scripts/test-e2ee.ts`) also check key rotation, tampering, long and empty messages and the PIN backup. NOT deployed: deploy rules only together with the new app build; old app versions cannot send once the rules are live. Needs an APK build (new native modules `expo-secure-store`, `expo-crypto`).
- Limits: the PIN backup is protected by a slow key derivation on the phone only (no server-side guess limit), so a short PIN can be guessed offline by someone who gets the backup; chat names, member lists and times are not hidden; no real-phone test yet; calls are not covered.

## Account deletion, privacy and terms (built, not deployed)
- In the app: Me → Privacy and security → Delete my account (`src/app/delete-account.tsx`, `src/lib/account.ts`). The phone removes the profile, username, phone lookup, posts, stories, listings, key backup, leaves groups and deletes the login (asks for a new SMS code when the sign-in is older than 4 minutes). Messages in other chats stay, locked. Rules allow only the person to delete their own records (rules tests cover it).
- Public pages live in the EfuLogistix repo, `company-site/efuchat/` (privacy, terms, delete-account), served at efulogistixtech.com/efuchat/privacy, /terms, /delete-account. The in-app Terms screen links to them. Keep the in-app text (`src/app/terms.tsx`) and the web pages in step. Web requests for deletion come by WhatsApp or email (no form).

## Back office link
- The CRM reads EfuChat through the Worker (`token-worker/`): `POST /erp/summary` and `/erp/people` with header `X-Erp-Key`, checked against the Worker secret `ERP_KEY_HASH` (30 Nov 2026). Not through Firebase functions (no Blaze). The "Messages from EfuLogistix and Technologies" switch (`settings.companyMessages` plus `settings.companyMessagesAt`) is not in the app yet, so opted-in is 0.

## Accessibility (30 Nov 2026)
- `src/lib/reduceMotion.ts` (`useReduceMotion`): the typing dots and the ringing pulse stop when the phone's reduce-motion setting is on. Icon buttons already carry labels and 48px tap areas. Typecheck has one older error in `src/app/(tabs)/_layout.tsx` (implicit any); not touched. Not tried on a phone.

## Security review (30 Nov 2026)
- Rules, Worker and secrets were reviewed: Firestore rules limit order changes to the seller or buyer at the right step and lock profile fields; the Worker checks Firebase sign-in, chat membership and call ownership, caps transfers, and compares the CRM key in constant time; no key is committed. Added: a cap of 50 reels per person in the Worker (`REEL_MAX_PER_USER`, tested in `token-worker/test-reels.mjs`; deployed 30 Nov 2026 to `efuchat-agora-token`: secrets and bucket kept, live code rebuilt from the repo file and checked by hash; the live copy had an older 800-character error excerpt that is now back to 200; public keys answer 200, reel upload and back-office calls without credentials answer 401; the cap itself was tested locally only). Still open: `/notify` and `/token` have no per-person rate limit (add a Cloudflare rate-limiting rule), `payouts/{uid}` mobile numbers are readable by any signed-in user, Android API key in `google-services.json` should be restricted to the app in the Google console, `npm audit` 11 issues unchanged.

## Done means
0. Run `docs/DEPLOY_CHECKLIST.md` before any deployment.
1. Typecheck (app and functions) passes and the rules tests pass.
2. Any rules or function change is deployed, then confirmed.
3. The final message says what was checked and what was not.

## Keep this file current
Update this file in the same commit whenever a folder, rule, test or known problem changes.

## Home layout (Facebook/TikTok style, 30 Nov 2026)
Checklist item 28 answers, written before building:
- Who: every signed-in user; Home is the first tab.
- Empty: no stories → only the "Your story" card; no reels → the Reels strip is hidden; no posts → the old empty message plus "Write a post", and the Reels strip under it on For you.
- Failure/slow: pull to refresh reloads posts and reels; a reel that fails to load is hidden; a reel cover that fails shows a plain navy tile; story cards are drawn from the story colour, so no picture is needed.
- Not allowed: blocked people are filtered out of posts and reels; story reading is limited by firestore.rules. No new writes, so no rule change.
- Quick buttons are Post, Reel and Sell. "Photo" from the mockup became "Post" because photo posts are not built yet (create-post shows Photo as "soon").
- Pieces: `StoryCards` (src/components/StoriesRow.tsx), `ReelsStrip` (src/components/ReelsStrip.tsx), `PostCard flat` with the counts line and the Like / Comment / Tip / Share row. Chats still uses the round `StoriesRow`.

## Chat, Me and Market in the Home style (30 Nov 2026)
Item 28 answers: same users and data as before, no new writes or rules. Empty states kept (no chats / nothing for sale / nothing matches with Clear filters). Load errors kept (chats show the error and "pull down"). Pull to refresh kept on Chat and Market.
- All three use the slim navy top bar (no rounded header) and the flat TikTok-style bottom bar.
- Chat: QR scan + new chat in the bar; search, chips and `StoriesRow light` on white; chats are a flat list with dividers. The greeting line was dropped.
- Me: QR in the bar; white profile card (photo opens the viewer, counts, View my profile / Edit profile); shortcuts are a compact 2×2; the "Edit profile" row in YOU was removed because the button replaces it. Settings cards are unchanged.
- Market: Sell / Town / Filters / Sort / Deals chips scroll sideways and never cut off; categories are chips; the "Sell something today" banner was replaced by the Sell chip; cards are edge to edge with the heart on the photo.

## Photo and video stories (30 Nov 2026)
- The + on stories asks Camera, Gallery or Text. Photo/video gets a full-screen preview with a caption (max 280) before posting.
- Photos: shrunk with `shrinkPhoto`, stored base64 in `storyMedia/{id}` (owner, data, createdAt); the story has `photo: id`. Videos (max 60 s): uploaded with `uploadVideo` (same Worker bucket as reels) and the story has `video: 'reels/{uid}/{file}'`. Media stories use bg '#000000' and `text` is the caption.
- Rules: stories now have a fixed field list and the photo/video fields are checked (own video path only); `storyMedia` like `listingMedia`. Test "photo and video stories" (38 tests pass). Old app builds still post text stories (same fields).
- Known gap: when a story expires after 24 h its picture/video file is not removed (only on Delete). Story videos share the Worker's 50-videos-per-person cap with reels, so old story videos count against it until a cleanup job removes them. The app shows the Worker's cap message.
- Rollback for the rules: `git checkout d34b3ad -- firestore.rules` and run "Deploy database".

## Calls ring with the app closed and the screen locked (30 Nov 2026)
- Found in the Worker log: every call push went to all saved tokens of the person and 3 of 4 came back "NotRegistered" (old installs). The Worker now removes dead tokens (`removeTokens`, Firestore commit with removeAllFromArray) and counts only delivered pushes. Worker logs (observability) were switched on.
- New app builds save `callRing: true` in `pushTokens/{uid}`. For them the Worker sends calls as data pushes (`kind: call_ring`, and `call_end` with `missed`), and the phone rings itself: `EfuMessagingService` (extends expo's messaging service, priority 10) shows `IncomingCall`: a CallStyle notification with a full-screen intent, Answer/Decline, ringtone looping (FLAG_INSISTENT) and a 45 s timeout; a missed call is shown natively. Older builds keep the plain notification. Test: `node token-worker/test-push.mjs`.
- Answer/Decline open `efuchat://call/{id}?answer=1|decline=1`. The call screen may show over the lock screen only when opened from that notification (`overLockScreen`), and stops when it closes.
- Me → Notifications and ringing also checks the Android 14 full-screen permission and battery limits and opens the right settings page.
- Rollback: rules `git checkout cd9ec25 -- firestore.rules` + "Deploy database"; Worker: roll back to the previous version in Cloudflare (Workers → efuchat-agora-token → Deployments).

## Share links (1 Dec 2026)
- Every Share carries a real web link: `src/lib/links.ts` (`shareLink.reel/post/user/item/app`) → `https://efulogistixtech.com/efuchat/<kind>#<id>`. The page (`company-site/efuchat/open.html` in the EfuLogistix repo, served for /efuchat/reel|post|user|item by `company-site/_redirects`) opens `efuchat://<kind>/<id>`; `src/app/+native-intent.tsx` (`linkTarget`) turns those into /reels?start=, /post/, /profile/, /market/ (and https join links into /join/).
- No Android App Links yet: the APK is signed with the public React Native debug key (SHA-256 FA:C6:17:45…), so verifying links with it would let any app signed with that key catch invite links. Add `.well-known/assetlinks.json` + `intentFilters` once there is a real release key.
- Fixed broken links: /efuchat had no page (Invite friends) → `company-site/efuchat/index.html`; the Matola button opened a Play Store page for EfuLogistix that does not exist → now offers WhatsApp.

## Video editing, post photos and videos, reels upgrade (1 Dec 2026, compile-checked and rules-tested, not on a phone)
- `modules/efuchat-video-edit` (local Android module, Media3 Transformer 1.9.1 = same version as expo-video): `edit(uri, {startMs, endMs, crop 0..1, rotate, filter})` makes a new MP4 in the cache, at most 1280 px on the long side; `info(uri)` gives size, rotation and length. Filters: normal, bright, warm, cool, mono, vivid, fade, night (saved into the video). The Kotlin is first compiled by the next APK build.
- `src/components/VideoEditor.tsx`: Trim (filmstrip + lime handles; reels 60 s, post videos 3 min), Crop (Original, 9:16, 1:1, 4:5, 16:9, drag the frame, Rotate), Filters (preview on screen is a colour layer; the real filter is applied on save). Opens on Filters right after recording. Big videos are always made smaller even with no edits. Live camera filters while recording are not possible with the current camera.
- New reel: Record / Gallery tiles, editor, preview playing in a tall frame, Edit / Change video, caption with count, upload bar. Reels player: For you / Following, dark fades top and bottom, poster's photo with + follow, Like · Comment · Tip · Share rail (Share carries the link), caption "more", progress bar, tap to pause, sideways videos shown whole (`contain`).
- New post: up to 4 photos (`postMedia/{id}`, base64 like listings) or 1 video (`uploadVideo`, same Worker bucket and 50-per-person cap as reels), Location chip (town from the profile, change or remove with the town picker), Sell item opens Sell. Feed shows photos (1 big, 2, 3 or 4 grid, tap to open) and post videos (player starts only on tap). `deletePost` also removes the photos or video.
- Rules: `postMediaOk` (posts: up to 4 `postMedia/<id>` images or one own video; polls none), `postMedia` like `storyMedia`. Test "posts: up to 4 photos or one own video" (40 pass). Rollback: `git checkout bad0348 -- firestore.rules` + "Deploy database".
- New icons added: scissors, crop, rotate, sparkle (existing icons unchanged).
