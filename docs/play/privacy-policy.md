# Privacy Policy — Sand & Steel

> **Hosting note (not part of the public page):** host this text on a public
> HTTPS page (e.g. GitHub Pages, free) and put that URL in Play Console. It
> mirrors the in-app policy (`src/data/privacyPolicy.ts`, served at
> `/privacy`); if the code changes what is collected, update both.
>
> **UNCONFIRMED VALUES — developer name, contact email and date below are
> aligned to the values already filled in the in-app policy
> (`src/data/privacyPolicy.ts`) so the two texts match. Walter has NOT yet
> confirmed these values for publication; confirm with him before hosting
> or entering the URL in Play Console. Do not treat alignment as approval.**

**Developer:** Phatass
**Contact:** phatass731@gmail.com
**Last updated:** December 8, 2026

Sand & Steel is a single-player gladiator game. This page says, in plain
words, what the game collects, what it never collects, where your saves live
and how long anything is kept. It is written from the game's own code: if the
code said something else, this page would too.

## What we collect

Only what a sign-in account needs: the email address on the account, the
display name your sign-in provider gives us, and user IDs (your Firebase user
ID and your provider's own account ID).

Sign-in is handled by Google Firebase Authentication. You can sign in with an
email address and password, or with Google, Facebook, Apple or Microsoft. We
never see your password: it goes to Firebase, not to us.

Sign-in is optional. You can play the full game without an account; nothing is
presented before you decide to make one.

Beyond that sign-in identity (which can include the display name and
profile photo your provider shows), nothing else is collected: no
address, no phone number, no payment details, no contacts and no
location. Firebase also sees your IP address and browser/device
user-agent when you sign in, which Google uses to keep accounts secure.

## What we never do

No analytics. No advertising. No tracking. Your data is never sold, rented or
shared for marketing, and there is nothing in the game that reports on how you
play.

The only third parties involved are Google Firebase, which handles signing in,
and Google Drive, which holds the backup you ask for.

## Where your game saves live

Your gladiator, your progress and your settings are stored on your own device,
in the browser's local storage. They are not uploaded anywhere by themselves.

A cloud backup is created only when you tap the backup button, and it is
written to your own Google Drive, under your Google account, at your
direction. It is your file: we keep no copy of it. The game asks Google
only for access to files it created itself, so it cannot see the rest of
your Drive; it reads the backup only when you tap restore.

## How long we keep it

We keep your account details — the email address, display name and user IDs
your sign-in gives us — for as long as your account exists, and no longer.
Deleting your account deletes the account itself, and it deletes the Google
Drive backup only if you tick that option when you confirm, because that file
is yours and we ask rather than assume. Saves on your device stay on your
device until you erase them in the app or clear your browser's data.

## Deleting your account and your data

You can delete your account at any time, yourself, in the game: open Settings
(the gear on the title screen or in the city), choose the Game section, and
choose "Delete account". You sign in again to confirm it is you, and then you
confirm what is removed.

To ask us to delete your data for you, write to phatass731@gmail.com.

## Children

Sand & Steel is not directed at children, and we do not knowingly collect data
from them. If you believe a child has created an account, write to us and we
will remove it.

## Changes to this policy

If this policy changes, the date at the top of this page changes with it. If a
change affects what is collected, it will be said here in plain words rather
than buried in a revision.

Questions, or a request about your data: write to phatass731@gmail.com.

<!-- CRASHLYTICS DELTA — do not publish until the VITE_CRASHLYTICS=1 build
     ships; then insert the paragraph below under "What we collect", soften
     "No analytics... nothing reports on how you play" to exclude crash
     reports, and mirror the same text in src/data/privacyPolicy.ts and the
     hosted page in the same change. Until then collection is disabled in
     the Android manifest and the current text is the true one.

     "If the game crashes, a crash report is sent to Google Firebase
     Crashlytics: the technical stack trace, the state of the app and basic
     device details at the moment of the crash, and a random installation
     ID Crashlytics assigns to this copy of the game. It never includes
     your gladiator, your save, your name or your email, and it is used
     only to find and fix crashes."
-->
