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
- Security rules (31 tests): `npx firebase-tools emulators:exec --only firestore --project demo-efuchat "npm --prefix rules-test test"` after `npm --prefix rules-test ci`.
- Lint: `npx eslint src` (config `eslint.config.js`). It reports 53 errors and 21 warnings on the existing code, mostly new React rules (setState in effects, refs during render); not fixed yet, so lint is not a gate.

## Untested areas (no automated tests)
Every screen, the offline and push behaviour, calls, and all server functions (only the security rules have tests).

## Known problems
- Airtel and TNM collection and payout are not connected (`functions/src/mobileMoney.ts` TODOs); needs merchant accounts.
- Reels are written (`src/app/reels.tsx`, `create-reel.tsx`, `src/lib/reels.ts`) but off: `REELS_ENABLED` is false until Firebase Blaze and storage are on. Never run on a device or tested. Group calls, group invite links, message search, group photos and QR scan show "coming soon".
- Matola fare is fixed at MWK 3,500 until EfuLogistix can quote.
- Back office link (`functions/src/erp.ts`: `erpSummary`, `erpPeople`) is not deployed; needs the `ERP_READ_KEY` secret. `erpPeople` returns pages sorted by phone (`p_after`, `p_limit`). The "Messages from EfuLogistix and Technologies" switch (`settings.companyMessages`, plus the change time in `settings.companyMessagesAt`, which `erpPeople` watches) is not in the app yet.

## Done means
1. Typecheck (app and functions) passes and the rules tests pass.
2. Any rules or function change is deployed, then confirmed.
3. The final message says what was checked and what was not.

## Keep this file current
Update this file in the same commit whenever a folder, rule, test or known problem changes.
