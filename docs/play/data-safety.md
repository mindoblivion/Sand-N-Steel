# Sand & Steel — Data safety + declarations (DRAFT — Walter enters/confirms in Play Console)

Code truth at origin/main ccbd9ba6 (Dec 8 2026): optional Firebase Auth
sign-in (email/password, Google, Facebook, Apple, Microsoft); saves in
localStorage; Drive backup only on user tap into the player's own Google
Drive; no analytics, no ads SDK, no IAP/Play Billing, no chat/UGC, no
location/contacts/photos. Only Android permission: INTERNET
(android/app/src/main/AndroidManifest.xml). App ID `com.phatass.sandandsteel`,
targetSdk 36, versionCode 1, versionName 1.0.

## Data safety form answers

- **Collects data:** Yes — only: email address, display name, user IDs
  (Firebase UID + provider account ID). Optional: guest play is the full game.
  Purpose: account management. Not for marketing/tracking.
- **Shares data:** No. Firebase (auth) and the player's own Google Drive
  (user-initiated backup) are processors / the player's own account —
  re-confirm against the Firebase Play SDK Index at submission time.
- **Encrypted in transit:** Yes (Firebase/HTTPS).
- **Deletion:** Yes — in-app Settings → Game → Delete account
  (src/components/hub/DeleteAccountModal.tsx) plus public `/delete-account`
  page (src/components/legal/LegalPages.tsx). Both need public HTTPS hosting
  for the Console deletion URL. Caveat: in-app sign-in inside the Capacitor
  WebView is documented as not expected to work — guest/offline play is
  unaffected; native-auth vs guest-only-in-app is an open Walter decision.
- **Privacy policy URL:** text ready (`docs/play/privacy-policy.md`, mirrors
  `src/data/privacyPolicy.ts` / `/privacy`) — needs Walter's three bracketed
  values + public HTTPS hosting + URL entered in Console.

## Declarations

- **Ads:** No. **In-app purchases:** No (cosmetics/battle pass planned, NOT
  shipped — declare No today; Play Billing is mandatory before any sale).
- **Simulated gambling:** NO — BET-1 removed bookmaker/Omen/coin-toss; inert
  save fields only; deterministic 25g shrine alms; story dice-cheat chapter
  is narrative, not a mechanic.
- **Target audience:** 18+ / not child-directed.
- **IARC content rating pre-answers:** fantasy violence YES (armed duels, no
  gore/dismemberment), sexual content NO, language NO, controlled substances
  NO, gambling NO, user-generated content NO, location sharing NO, digital
  purchases NO, ads NO. Expected Teen / PEGI 12–16 — unverified until Walter
  runs the questionnaire in Console.
- **News / health / financial / government app:** No.
- **App access for reviewers:** Play as Guest, no credentials needed.
