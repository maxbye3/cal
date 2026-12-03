# Calendar

Daily icon check-ins, practice stamps, and capsules. Production: https://maxbye.co/cal/

Published by maxbye3/max-game’s Deploy game workflow. Keep it on the same origin as /japanese/ so existing localStorage progress, stamps, and rewards remain available. Storage keys are unchanged. No practice answers are changed by opening the calendar.

Run locally with `python3 -m http.server`.

## Temporary phone upload

Open https://maxbye.co/cal/ on the same phone browser used for practice. Tap **Upload calendar** above the calendar and sign in as maxbye@gmail.com. It uploads all saved category stamps, kanji daily scores, and capsules to `calendar/calendar` in project `maxbye-b0852`. It merges existing cloud history and leaves local progress untouched. It runs only when tapped; success appears after Firebase confirms the transaction. Other phones/browsers can upload too without replacing already imported dates.

Add this inside the existing Firestore `/databases/{database}/documents` block, preserving other app rules:

```
match /calendar/calendar {
  allow read, write: if request.auth != null
    && request.auth.token.email_verified == true
    && request.auth.token.email == 'maxbye@gmail.com';
}
```

Run `node --test tests/*.test.cjs`.
