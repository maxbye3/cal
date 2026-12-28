# Calendar

Production: https://maxbye.co/cal/. Publish through `maxbye3/max-game`’s **Deploy game** workflow. The same origin hosts `/japanese/`, so Firebase Authentication uses the same signed-in session across the apps.

**Go Learn** opens https://maxbye.co/japanese/. The **I am max** hyperlink at the bottom signs in with Google. There is one owner, the verified `maxbye@gmail.com` account. A remembered owner session loads automatically; the link becomes **sign out** while signed in.

## Firebase is authoritative

The calendar reads `calendar/calendar` in Firebase project `maxbye-b0852`. Confirmed server snapshots replace the displayed stamps, counts and capsules, including changes from another device. Signed-out pages load the calendar read only without diary entries. Only the verified owner can write. Check-ins merge individual stamp fields and capsule collection uses transactions. Both wait for server confirmation. Offline pages can show the last confirmed data with an offline status, but cannot create device-only successes. Denied writes leave confirmed Firebase data unchanged.

There is no Upload calendar action. Old browser history remains untouched for recovery, but is never imported over an existing database calendar or treated as the current calendar. `calendar-backup.js` now normalizes and merges capsule rewards; it does not provide an upload UI.

Japanese and Burns use the same document’s `practiceState` map for their canonical drafts, daily sessions, review history and counts. Each entry has a JSON `value` and a `revision`. Practice writes update this state and the calendar’s derived `stamps`, `dailyCounts` and `kanjiStats` in the same transaction. Stale devices cannot silently replace a newer practice record. Manual check-ins and capsule history are preserved when practice changes. The existing `japanese/japan.correctAnswers` records remain available as the answer archive.

On first practice sign-in after this upgrade, initial state is derived only from already-saved Firebase counts, stamps and answer records. It does not import the browser’s old practice copy. History that was never saved to Firebase remains in its original browser storage for recovery. The previously requested Gettysburg completion for **5 December 2026** is preserved with a one-time database migration; later explicit database removals are respected.

Google sign-in must be enabled in Firebase Authentication, with `maxbye.co` listed as an authorized domain. These rules belong **inside the existing** `/databases/{database}/documents` block, preserving every other app’s rules:

```
match /calendar/calendar {
  allow get: if !resource.data.keys().hasAny(['journalEntries']);
  allow read: if request.auth != null
    && request.auth.token.email_verified == true
    && request.auth.token.email == 'maxbye@gmail.com';
  allow create, update: if request.auth != null
    && request.auth.token.email_verified == true
    && request.auth.token.email == 'maxbye@gmail.com'
    && !request.resource.data.keys().hasAny(['journalEntries']);
  allow delete: if request.auth != null
    && request.auth.token.email_verified == true
    && request.auth.token.email == 'maxbye@gmail.com';
}
match /calendar/diary {
  allow read, write: if request.auth != null
    && request.auth.token.email_verified == true
    && request.auth.token.email == 'maxbye@gmail.com';
}
match /japanese/japan {
  allow read, write: if request.auth != null
    && request.auth.token.email_verified == true
    && request.auth.token.email == 'maxbye@gmail.com';
}
```

Client checks complement these server rules; they do not replace them. Real owner-account permissions require an authenticated check against the production database.

## Views

[Solar](https://maxbye.co/solar/) sits next to Todos on the second toolbar row. The charging form writes unique sessions and cumulative daily percentage/exposure totals to the shared calendar document in one transaction. `stamps.solar` supplies one icon per day; week and day views show `dailyCounts.<date>.solarPercent` and `solarMinutes`. Multiple sessions add together, including totals above 100%. Solar dates use Washington, DC time. Current weather observations are saved with individual sessions. The `/calander/` alias opens this calendar.

[Pomodoro](https://maxbye.co/pomodoro/) runs 45 minutes of focus followed by a 15-minute break. A completed work session adds a tomato stamp and 45 to `dailyCounts.<date>.pomodoroMinutes`; the calendar shows focus hours beside the tomato in month view and tomato totals plus focus hours in week view. Completed work + break cycles increment `pomodoroCycles`. Work is attributed to its local completion date. The timer writes `pomodoroSessions` with unique IDs in transactions, so retries do not double-count. Other stamps, counts and capsules remain unchanged. New sessions wait in the timer's browser queue while offline or signed out and appear here only after Firebase confirms them.

**Month** shows stamps only. **Week** runs Monday–Sunday and shows Burns words, Katakana accuracy (for example **83% · 10/12**), listening and kanji successes, and the Japanese daily total. On phones the week stacks vertically. Arrows navigate the selected view; **Today** returns to the current date. Unknown historic counts are labelled rather than invented. Check-in controls are icon-only. The tooth-and-pill dropdown opens the Flossing and Supplement buttons. The ramen dropdown opens the Ramen video and Journal compilation buttons. Each records one stamp per Monday–Sunday week on the selected date. Tap a manual check-in stamp on its date in month or week view to undo it. Removal saves to Firebase, preserves other dates, practice results and journal entries, and makes that check-in available again when its day or week has no stamp. The 🌍 Countries control beside Quiet moment and Exercised records one Countries stamp for today, saves it to Firebase, and counts toward calendar reward streaks.

Run `node --test tests/*.test.cjs`. Firebase contract tests cover signed-out and owner sessions, stale local history, automatic saves, rejected writes, other accounts, server snapshots and capsule preservation. Browser integration tests use a simulated Firebase SDK and do not access private production data.

## Daily journal

Click a day in either view to open its stamps and entry. Today and past dates include the icon-only manual check-in controls, so missed stamps can be added directly to their original date. Already stamped controls are disabled; future dates have no add controls. Backdated check-ins use the same confirmed Firebase transaction as today's check-ins and preserve journal drafts, practice counts and other dates. Dates show a notebook stamp only when a nonempty entry has been saved to Firebase; blank dates have no journal label or stamp. The verified Max session can edit; the large **Save entry** button at the bottom saves only when clicked, using Firebase transactions with a comparison against the last loaded text to reject stale-device overwrites. Typing, pausing, leaving the text box and closing never trigger a save. Edits made during a save wait for another click. Entries live in `journalEntries` on the private `calendar/diary` document. The owner’s calendar automatically migrates legacy entries in one transaction, copying entries into the private document and removing the legacy field. Failed and offline saves retain the open draft, and unsaved drafts block accidental closing. No journal content is written to browser storage.

Sunday also opens a cumulative combined entry containing every nonempty daily entry strictly before that Sunday, sorted by date with dated headings. Cal generates it when you open Sunday. You can edit it in the dialog and copy the edited text to the clipboard. These edits last until you close the dialog. Sunday has its own daily entry too. Visitors can open a day to see its stamps. Journal text, entry indicators, and journal counts are available only to Max.

The checklist stamp shows the number of completed tasks per local day from the to-do app’s confirmed `sharedTodos/tasks` records, including archived tasks with completion timestamps. It updates when tasks are completed or unchecked. Undated legacy tasks are excluded. Month shows a compact count; week and the day entry show the completed count beside the icon. This derived stamp is changed through the to-do app.

## Insights

Insights sit between the calendar and Capsules, using confirmed Firebase snapshots and the existing completed-task subscription. The sticky Time range slider defaults to 7 days and sets a 3–365-day window through today for every Insights chart. Habit balance uses the scheduled goals within that window for On pace and prorates weekly goals for Period target. Historical comparisons use non-overlapping windows of the same length aligned to the same weekdays. Comparisons require tracking coverage from the start of the comparison window for each habit due in the category. Diary and task scores require access to their respective records.

Weekdays defaults to Todos, with blue bars for tasks added and teal bars for tasks completed. Both use task counts on the same scale within the selected period and browser timezone. Creation timestamps include unfinished and archived tasks; missing timestamps are not invented. Other weekday activities retain their days-logged view. Completion times also defaults to Todos and shows paired blue/teal counts for additions and completions in each local six-hour bin.

Weekday counts, completion-time heatmaps, daily timelines, weekly totals clipped to the selected dates, and a streak leaderboard share the same records. The leaderboard shows up to five longest and five shortest streaks ending today. Ties use days logged in the selected period. Only activities logged through today are eligible; an activity can appear in only one list. Task and focus timestamps are displayed in the browser timezone. Date-only stamps stay undated within the day; historic focus stamps without saved minutes do not become zero-hour totals. Journal text is never displayed in Insights. Viewing and filtering do not write or create subscriptions. Task totals follow currently completed tasks, so unchecking a task changes its historical totals.

`insights-model.js` contains the calculations, tested for date boundaries, DST, unknown history, time bins, weekly totals and source availability. Browser integration checks cover layout, live snapshots, source errors, sign-out clearing and read-only chart interactions.

Capsules reset automatically after collection. Sushi, ramen, Glowforge material and ikebana unlock after another 7, 14, 30 or 60 consecutive stamped days respectively, counted after their most recent collection date. Each card shows the remaining stamped days; missed days reset progress. Existing uncollected capsules remain available, and original rewards and recurring collection records remain in Firebase.
