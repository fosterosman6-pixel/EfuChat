# Pre-deploy checklist (all apps: EfuChat, EfuLogistix, Kongo, EmuRide, CRM/ERP)

Run it in order before every deployment. Tick each line or write why it does not apply.
The final message of the deploy says which lines were checked and which were not.

## A. The 10 steps
1. **Environment variables** - database credentials, API keys and tokens live in environment variables or the host's secret settings, never in code, never in a commit.
2. **Secrets** - no secret in the repo, logs, screenshots or chat. Owner types secrets. Rotate anything that leaked.
3. **Debug mode off** - no debug flags, test accounts, verbose logs or dev URLs in the release build.
4. **Database migrations ready** - written, saved in the repo, run on a scratch copy first, applied, then confirmed by querying. Rules (Firestore/RLS) deployed with them.
5. **Security** - access rules checked (who can read/write what), auth on every endpoint, no open admin, dependencies up to date.
6. **Validation** - every input checked on the server, not only in the app (ids, amounts, lengths, types).
7. **HTTPS** - every address, API and web page uses HTTPS only.
8. **Logging** - errors are logged with enough detail to find the cause, without personal data or secrets.
9. **Monitoring** - something tells us when it breaks (uptime check, error reports, billing/usage alerts).
10. **Rollback plan** - the previous version is kept and the steps to go back are written down before deploying.

## B. Extra gates (from the shared videos)
11. **Project map first** - use the project map (file/function/link graph) instead of re-reading the whole codebase; update it after big changes.
12. **Second opinion** - important claims need evidence; an unproven claim does not decide anything. A second reviewer (or a second pass) checks before calling it finished.
13. **Clone protection** - release builds are hardened so the app is slow and costly to copy (obfuscation, no secrets in the bundle; BLA is a free open-source tool).
14. **AI features** - use a router over free model providers with automatic fallback instead of one paid model, where it fits.
15. **Jakob's Law layout** - at most 5 bottom tabs; Home far left, Profile/Me far right; Create button in the middle; swipe from the edge goes back; pull down to refresh on every list.
16. **CodeRabbit** - read the review report emails (Gmail) and act on what they flag before deploying.
17. **Patch fast** - (from the "AI vs AI cyber brief" video: AI attack tools scan for weak servers, guess passwords and add ready-made exploits the same day a flaw is fixed) install security updates for the runtime, packages and server software as soon as they ship; check for known flaws in dependencies before deploying.
18. **Turn on MFA** - multi-factor login on every account that can change or deploy anything (GitHub, Cloudflare, database, Firebase/Google, email, app stores) and on the admin sign-in. Use app or key codes, not only SMS.
19. **Lock down uploads** - never let an uploaded file run as code: check type and size, store uploads away from the app code, serve them as plain files (nosniff), and never execute or render them as pages.
20. **Least access** - keys and accounts get only the access they need, so a stolen one cannot reach the whole cloud account; rotate keys that may have leaked.
21. **Watch for AI attack traffic** - (from the "AI pentest tool the FBI is warning about" video: autonomous tools like ARTEX probe many endpoints fast, guess logins, and try the same request with many small changes) rate-limit logins and public functions, keep logs, and review them for bursts of probing: many 401/403/404 from one address, sweeps of many paths, repeated failed logins. A daily read-only log check runs as a scheduled task; the public Agentic Attack Detections rules list what to look for.
22. **Right method and status code** - (from the "Backend interview" video, 1 of 6 concepts shown: HTTP and APIs) GET only reads, POST creates, PUT/PATCH changes, DELETE removes; never change data on a GET. Return the honest code: 200 worked, 400 bad input, 401 not signed in, 403 not allowed, 500 our fault.
23. **Who you are, then what you may do** - sign-in (authentication) and permission (authorization) are two separate checks; do both on the server for every request, never only in the app screen.
24. **Index what you search by** - index the columns used to find, join and sort rows (like a book index) and check slow queries; every index makes writes slower and uses storage, so do not index everything.
25. **Both sides or neither** - a money move or any multi-step change (debit and credit, booking and payment) runs in one database transaction: all of it works or none of it does.
26. **Two at once** - when two people act on the same thing together (two buyers, one seat), only one may win: lock the row or use a unique rule or a conditional update, and test with two simultaneous requests.
27. **Cache with care** - cache results that are asked often and change rarely (for example Redis or an edge cache), always with an expiry and a clear-on-change; never put one person's private data in a shared cache.
28. **Grill the feature first** - before building a new feature, answer one question at a time and write the answers down: who is it for, what do they see when the list is empty, what happens when it fails or is slow, who is not allowed to use it. Build only after the answers are clear.

30. **System design check (from the "25 concepts you can't skip" video, 8 Dec 2026)** - before a release, answer each concept for this project and write down what was found (see the findings list in CLAUDE.md):
    - *Caching*: cache only data read often and changed rarely; always an expiry and clear-on-change.
    - *Load balancer*: the host (Cloudflare, Supabase) spreads traffic; check the app does not depend on one server.
    - *CDN*: static sites and the admin are served from the edge; no secrets in cached files.
    - *Database index*: every column used to find, join or sort is indexed; check slow queries.
    - *Read replicas*: reads that can wait may go to a replica; not used today (note it).
    - *Sharding*: split data only when one database is too small; not needed today (note it).
    - *Consistent hashing*: only for spreading keys over many servers; not needed today.
    - *Message queue*: work that can wait goes on a queue and is retried; the phone's offline queue is one.
    - *Pub/Sub*: one event, many listeners; check the realtime channels only send what each user may see.
    - *Stream processing*: only for a constant flood of events; not needed today.
    - *WebSockets*: live updates use the realtime channel; each channel checked for row security.
    - *Rate limiting*: logins, public forms and chat are rate-limited; check the limits hold per address and per account.
    - *API gateway*: one place for auth, limits and logs in front of the APIs; the database API is the gateway today.
    - *Circuit breaker*: a failing service is paused, not hammered; retries back off and stop after a limit.
    - *Replication*: the database has backups and a tested restore; check the provider's point-in-time restore.
    - *Leader election*: only one worker runs a scheduled job at a time (database cron, one scheduled task).
    - *CAP theorem*: for each feature decide consistent or available during a network split (seat booking is consistent; offline reads are available).
    - *SQL transactions*: money and multi-step changes run in one transaction (checklist 25).
    - *NoSQL*: a document store only where the data has no fixed shape; not used today.
    - *Saga*: a long multi-step flow has a written undo for each step if a later step fails.
    - *Object storage*: photos and files in private buckets with size and type limits (checklist 19).
    - *Search index*: text search uses an index, not a scan of every row.
    - *Bloom filter*: a quick "definitely not present" check before a costly lookup; not used today.
    - *Idempotency key*: a request that may be sent twice (after a lost reply) carries a key so the server applies it once (checklist 26 is the related two-at-once rule).
    - *Monitoring*: uptime checks, error logs and usage alerts tell us when something breaks (checklist 9).

## C. This project's own rules (never skip)
- Compile/type check passes; build only when told "Build"; commits use `[skip ci]`.
- New screens or layout changes: drawn mockups first. Existing icons untouched unless asked.
- No technology provider names in public text. Money is shown in each country's own currency.
- "Done" means proven: checks run, database change confirmed, final message lists what was and was not checked.

## D. EfuChat specifics
- `npm run typecheck`, `npm --prefix functions run typecheck`, and the 35 rules tests pass.
- Worker (`token-worker/`): secrets stay in Worker settings (AGORA_APP_CERT, FIREBASE_PROJECT_ID, PUSH_SA, GCP_PROVIDER); upload keeps bindings; note the previous version for rollback.
- Admin (`chat-admin.efulogistixtech.com`) must not touch the EfuLogistix admin.
- Reels use the free R2 bucket `efuchat-reels` through the Worker (`REELS` binding, `node token-worker/test-reels.mjs`). `REELS_ENABLED=true` only with a build that has the new reels code; flip it back to false to switch reels off.
29. **Attack-surface review** - (from the owner's "how can we be hacked" review, 30 Nov 2026) before a release, and at least monthly, walk through how an outsider or a normal logged-in user could abuse the system, and write down what was checked:
    - *Database door*: every table has row security; list policies that let the public (anon) role in; list database functions that anon or any signed-in user can run (`has_function_privilege`) and take away the ones the apps do not call (triggers, cron jobs, internal helpers). Check the platform's security advisor.
    - *Permissions*: a limited role cannot do an admin thing by calling the database directly; hiding a button is not protection.
    - *Accounts*: MFA on admin, GitHub, Cloudflare, database, email, domain registrar; SMS-code takeover (SIM swap) considered for money actions.
    - *Money*: every payment claim is confirmed by the other side or by the provider, never only by the sender; office staff verify before crediting or paying out.
    - *Untrusted text*: customer messages that AI helpers or the office read are treated as data, not instructions; helpers only write to their own queue.
    - *Secrets and uploads*: no key in a repo, log or chat; documents and selfies in private storage; uploads never run as code.
    - *Supply chain and cost*: dependency audit; usage/billing alerts so a flood of requests cannot run up the bill unseen.
