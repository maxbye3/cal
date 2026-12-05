# Calendar

Daily icon check-ins, practice stamps, and capsules. Production: https://maxbye.co/cal/

Published by maxbye3/max-game’s Deploy game workflow. Keep it on the same origin as /japanese/ so existing localStorage progress, stamps, and rewards remain available. Storage keys are unchanged. No practice answers are changed by opening the calendar.

Run locally with `python3 -m http.server`.

## Temporary phone upload

Open https://maxbye.co/cal/ on the same phone browser used for practice. Tap **Upload calendar** above the calendar and sign in as maxbye@gmail.com. It uploads all saved category stamps, daily practice counts, kanji daily scores, and capsules to `calendar/calendar` in project `maxbye-b0852`. It merges existing cloud history and leaves local progress untouched. It runs only when tapped; success appears after Firebase confirms the transaction. Other phones/browsers can upload too without replacing already imported dates.

Add this inside the existing Firestore `/databases/{database}/documents` block, preserving other app rules:

```
match /calendar/calendar {
  allow read, write: if request.auth != null
    && request.auth.token.email_verified == true
    && request.auth.token.email == 'maxbye@gmail.com';
}
```

Run `node --test tests/*.test.cjs`.

## Month and week views

**Month** keeps the existing 42-cell calendar and shows stamps only. **Week** runs Monday–Sunday, showing Burns words beside the tartan haggis and correct katakana, listening and kanji answers beside their stamps, with one Japanese daily total. On phones the seven days stack vertically. The arrows navigate the selected view; **Today** returns to the current date. Partial successful Japanese practice is visible in Week before the usual full-day stamp threshold.

Counts are read from the existing Japanese practice stores (`days.correct`, `listeningDailyStats`, and kanji `dailyStats`, plus any current session). Assisted kanji meaning reveals are excluded. The new Burns app uses separate `burns-activity-v1`, `burns-practice-v1`, and `burns-daily-words-v1` keys. Checked words increase only when the attempt extends its longest correct prefix; simply reading or rechecking does not add words. Retrying the entire piece is a new attempt. Existing stamps and progress remain untouched. Historical answer counts that were never saved cannot be recovered. Week view labels those stamps “count not saved”; a daily total ending in “+” is a known minimum when part of the older history is missing.

The special gold Gettysburg completion stamp is a permanent milestone on **5 December 2026**, as requested on that date; it never follows the viewer’s current date. It is included in calendar uploads along with Burns activity and daily counts. Backup merges retain earlier dates and larger known counts.

Katakana accuracy in Calendar’s Week view shows the percentage and correct/attempted answers (for example **83% · 10/12**). Wrong and “don’t know” answers count as attempts; empty unsubmitted answers and grade corrections add no attempts. Corrections update the numerator. Existing days without an attempt history show “Accuracy not saved”; a day already in progress when tracking starts labels the measured subset “since update”. The daily ten-correct goal and Month-view stamps are preserved.
