# Features

What each part of Sportime does, in detail. For a summary, see the [README](../README.md).

Labels are the ones the app shows in English, with the Spanish one in parentheses where it helps.

- **Timers and training:** [Timers](#timers), [Cues](#cues), [Saved workouts](#saved-workouts), [Routines](#routines), [Supersets](#supersets), [Training](#training), [Plates](#plates)
- **Progress:** [History](#history), [Session detail](#session-detail), [My exercises](#my-exercises), [My body](#my-body)
- **People:** [Contacts](#contacts), [Sharing](#sharing), [QR codes](#qr-codes)
- **Your account and the app:** [Account](#account), [Export](#export), [Offline](#offline), [Installable](#installable), [Help](#help), [Feedback](#feedback), [Languages](#languages)

## Timers and training

### Timers

- **Modes.** Stopwatch, For Time, AMRAP, EMOM, Tabata and intervals, each with a get-ready countdown, rounds and named intervals.
- **Resuming.** A running timer is kept on this device: if the phone closes the app, reopening it offers to resume it where it should be by then (a paused one stays paused) or discard it, and one that ended meanwhile is asked about, to save it to History with the time it really ended. Each one waits for an answer, even if other timers are started meanwhile, and they are offered one at a time, the oldest first. A timer running in another tab is not offered. Signing out or deleting the account erases them.
- **Gym mode.** Gym mode (Modo gimnasio), a button on a running timer or rest, shows the time as big as fits on a near-black screen, in each phase's color, where touches, clicks and keys do nothing: holding 1 s anywhere, or Enter or Space on its button, unlocks it, and a screen reader just activates that button.
- **Locking again.** It locks again with Lock, on resuming a paused timer and with each new timer or rest, until Turn off gym mode; the choice is kept on this device. The phone's own buttons and gestures cannot be blocked.

### Cues

- **Announcements.** Tones, vibration and optional spoken announcements: countdown, 10 seconds left, halfway and the interval's name, each switchable in Settings, with a short beep before the voice, a near-silent hold before each spoken 3-2-1 number so the music stays lowered on Android, and a volume control.
- **Screen.** The screen stays awake while a timer runs and during the whole of a training, also between sets.

### Saved workouts

- **Use.** Save the settings on screen under a name, load them later, edit or delete them.
- **Long lists.** Saved workouts and routines show the 20 newest; Show more brings 20 more (offline, those already on the device).

### Routines

- **Structure.** Plan your training in up to 10 stages, each with a name, notes and up to 15 exercises: reps or a range such as 8 - 10, rest, weight in kg or lb, notes and an https link, for example to a video.
- **Links.** Links to the local network or an IP address are refused.
- **Editor.** The editor suggests exercise names you already used and shows each exercise's muscles under its name as you type it; its ✎ corrects them at once, without saving the routine.
- **View.** A routine's view shows each stage as a table; an exercise's link is a small icon right after its name that opens it in a new tab. From the view you can train the routine, edit, duplicate, delete or share it; on a phone those four buttons sit two by two.

### Supersets

- **Grouping.** In the routine editor, ↑ and ↓ move an exercise within its stage, and Group with next (Agrupar con el siguiente) joins exercises in a row into a superset of 2 (A1, A2) or a circuit of 3 to 15, with its rounds (1 to 20) and a rest after each round (0 to 3600 s); Ungroup undoes it, and moving or removing an exercise updates its group.
- **Training.** The view shows each group with its rounds and rest. Training goes A1 → A2 → A1 with no rest between them, starts the group's rest when each round ends, and after the last round moves past the group; other exercises rest after every set as before.
- **Results.** History, records and progress keep each exercise with all its sets. Duplicating or sharing a routine keeps its groups.

### Training

- **Sets and rest.** Train a routine exercise by exercise: add each set as you do it (up to 20 per exercise), with its reps and weight. Marking a set done starts the exercise's rest with the timer's cues, ending in Rest over; the rest can be followed in gym mode too. Finish asks to confirm and saves the session to History.
- **Resuming.** A training in progress is kept on this device: reopening the app offers to resume, with its rest where it should be by then, or discard it, and signing out or deleting the account erases it.
- **Records.** While training, an exercise shows its record to beat (heaviest weight, best estimated 1RM, most reps without weight), and a set that beats one is celebrated as a new record.
- **Next weight.** Before an exercise's first set, if every set at the heaviest weight of last time reached the top of today's rep range, it suggests more weight: a button fills in that weight and the bottom of the range, and nothing changes unless it is tapped.
- **Weight step.** It goes up by 2.5 kg, or 5 lb for a weight in lb; tapping that step in the suggestion changes it for the exercise, above 0 and up to 100 in kg or lb, in every routine with that exercise name, until Use the default (Usar el predeterminado) undoes it. A step in the other unit is not converted: the default is used, and its sheet says so. Steps are kept in your account, work offline and sync later.

### Plates

- **Calculator.** From Profile, Plate calculator (Calculadora de discos, after Export my data) shows which plates go on each side of the bar for a total weight, as a list per side ("Per side: 25 + 15") and a simple drawing of the loaded bar.
- **Options.** It works in kg or lb, with a 20, 15 or 10 kg bar (45, 35 or 25 lb; 20 kg and 45 lb by default) and the standard plates (25 to 1.25 kg, 45 to 2.5 lb); you can unmark the plates you don't have, and that choice and the bar are saved on this device.
- **Inexact weights.** Collars are not counted. A weight the plates cannot make exactly shows the nearest load below and above.
- **While training.** While training, the Plates button next to a set's weight opens the calculator with that weight and unit, and Use fills the set's weight with the load you pick.

## Progress

### History

- **Sessions and streak.** Every finished workout and routine training is recorded; you can review and delete entries. The weekly streak counts the weeks in a row (Monday to Sunday) with at least one session. History opens on its sessions; a Sessions/Calendar/Progress switch shows the calendar or the progress and the personal records instead.
- **Calendar.** The calendar shows a month of trained days, with routines and timers marked apart; tapping a day lists its sessions below.
- **Muscles by week.** Progress opens with Muscles by week (Músculos por semana): the session detail's body map over the sets of a week's routine sessions, Monday to Sunday (secondary muscles count half), and a list of each muscle's sets beside those of the week before. The 5 most worked are listed, and a button shows the rest. ‹ and › go from this week back to the oldest one with a loaded session; a week that may lack older sessions says so and is not compared with. Tapping a muscle lists its exercises that week, and the ✎ corrects them as in a session.
- **Progress by exercise.** Below, Progress charts an exercise per routine session, switching between its weight (the heaviest set), its estimated 1RM (the best of its sets, by the formula of the personal records) and its volume (weight × reps of every set, warm-ups included): from two sessions on, a chart with the first and last day below it and the last value; with only one, its value and day in words; with none, why.
- **Limits.** The calendar and Progress are drawn from the last 100 sessions, which they say when there are more.
- **Personal records.** Personal records lists each exercise's records from the same sessions.

### Session detail

- **What it shows.** Tapping a session in History's Sessions or Calendar opens it on its own screen: when it finished, how long it lasted and, for a routine, a table with one row per exercise and each set's reps and weight; a timer session shows its settings, read-only.
- **Editing.** A routine session can be edited to fix what was not logged: each set's reps, weight and unit, sets and exercises added or removed, exercise names, the date and time (never in the future) and the duration. Saving asks to confirm and marks the session Edited (Editada); records, progress, the calendar and the streak are recalculated from it, and the export includes when it was edited. Edits work offline and sync later. Timer sessions cannot be edited. Back returns to the view it was opened from.
- **Muscle map.** Below a routine's table, a front and back body map colors each muscle group by the sets that worked it (secondary muscles count half), guessed from the exercise names; tapping a muscle lists its exercises, sets and role, and a text list and the exercises with no muscles assigned are shown too.
- **Correcting muscles.** A wrong or missing guess is corrected with the ✎ next to an exercise, or from Review this session's muscles (Revisar músculos de esta sesión), which lists them all: each of the 16 muscle groups is marked Primary, Secondary or No, and the choice applies to every session with that exercise name, past and future, until Use what the app detected (Usar lo detectado por la app) undoes it. Corrections work offline and sync later; marking waits until they are read. Offline, if this device knows none for the exercise, the sheet warns that saving replaces any made elsewhere.

### My exercises

- **List.** From Profile, My exercises (Mis ejercicios, after Routines) lists every distinct exercise of all your routines and your whole history, in alphabetical order, with its muscles and whether they are the app's guess or yours. Names that differ only in capitals, accents or symbols are one exercise, shown by the name used most recently (a routine's names count from when it was created).
- **Corrections.** Each one is corrected with its ✎, as in a session, and Only the ones not recognised (Solo los no reconocidos) leaves those with neither a guess nor a correction. The dumbbell next to the ✎ edits the exercise's weight step, as in training, and its row shows the step when you have your own.
- **Reading the history.** The history is read whole from the server each time it opens, one read per session, so it needs a connection: while it is being read, or if it or the routines could not be, the screen says that some exercises may be missing.

### My body

- **Entries.** From Profile, My body (Mi cuerpo, after the plate calculator) logs your body weight and five measurements: waist, chest, hips, arm and thigh, each optional. Values are entered and shown in kg/cm or lb/in, a choice kept on this device, and stored exactly whatever the unit.
- **One per day.** One entry per day: today by default or any past day, and saving a day again replaces it. Entries can be edited or deleted.
- **Chart.** A chart shows one measure at a time over its real dates, for 30 days, 90 days or all.
- **Storage.** Entries are stored in your account, work offline and sync later, and are part of Export my data.

## People

### Contacts

- **Being found.** Opt in from Profile to be found by your exact email (only your Google name and photo show).
- **Adding.** Add up to 50 contacts by email, with their photo, and remove them.

### Sharing

- **Sending.** Send a copy of a routine to one or more contacts from its view, after confirming. It needs a connection: a copy is never queued, and each recipient's result is shown. Only contacts who still let people find them by email can receive one.
- **Receiving.** A copy you receive is saved among your routines by itself, marked with the sender's name, email and Google photo (or the initial of their name). One the app cannot open is shown in Routines by its sender, to delete it or block them. Received routines you have not seen yet are marked New in the list and counted on Profile, on this device.
- **Blocking.** From a received routine you can block its sender: they can no longer send you routines, and those you received stay; the blocked list, in Contacts, lets you unblock them.

### QR codes

- **The app.** From Profile, Share SporTime shows a QR code of the app's address, with the address below it as a button that copies it, to paste it in a message.
- **Your contact.** My contact QR shows a QR code with a link to the app carrying your email: someone scans it with their phone's normal camera (no reader inside the app), the link opens SporTime, asks them to sign in if needed, shows your name and photo, and adds you as a contact once they confirm with Add contact.
- **Privacy.** It needs Let people find me by email: until it is on, the screen explains why and offers to turn it on. Your email below the code is a button that copies it the same way. The QR contains your email, so anyone who scans it sees it. Both screens load only when opened.

## Your account and the app

### Account

- **Data used.** Sign in with Google: only your name, email, profile photo and the date you started using Sportime (your first sign-in) are used (the date only to tell whether to show the welcome tour and which What's new entries to show, never stored).
- **Deletion.** You can delete your account and all its data from Profile.
- **Signing out.** Signing out first sends your pending changes; if some cannot be sent, the app warns you and lets you stay or sign out anyway. It then erases the account's copy from this browser. Other open tabs wait meanwhile, and a change made in one of them is refused with a message instead of being lost silently.

### Export

- **Formats.** From Profile, Export my data (Exportar mis datos, next to Privacy) downloads your whole history as a file: CSV for a spreadsheet, one row per set (date, type, name, exercise, set, reps, weight, unit and duration), or JSON with every detail.
- **Spreadsheets.** The CSV puts `,` between columns in both languages, which Google Sheets, Numbers and most apps split; in Excel you may need Data > From Text/CSV. Headers follow the app language, and in Spanish weights keep the decimal comma in quotes (`"62,5"`), in English a decimal point (62.5).
- **Connection.** It reads every session from the server, so it needs a connection; sessions this device has not sent yet are included.
- **Measurements.** The JSON also has your body log; Download measurements (CSV) saves it apart, a row per day in your kg/cm or lb/in.

### Offline

- **Offline.** After the first visit, the app loads and times workouts with no connection. What you save, edit or delete offline, or before the app reaches your account, is kept on the device even if you close the app, and sent when the connection returns.
- **Conflicts.** If a workout, routine or session was changed or deleted elsewhere before an edit kept that way could be sent, that change stays and the app tells you the edit was not saved.

### Installable

- **Installing.** It is a PWA: the app offers installing on Android and shows the steps on iPhone.
- **Updates.** New versions apply on their own, but never in the middle of a workout.

### Help

- **In context.** A "?" button next to each feature's title (Timer, Saved, History, Profile, Settings, Routines and the routine editor, My exercises, training, the plate calculator, My body, Contacts and My contact QR), and beside a grouped stage's name and Muscles worked; the routine editor has a single "?" with separate Routines and Supersets sections, opens that feature's help: what it does, the steps and an example, in English or Spanish.
- **Tips.** One-line tips in context (grouping exercises in the routine editor, tapping a muscle on the body map) show once and go away for good with their ×.
- **What's new.** After an update, What's new (Novedades) shows the features released after you started using Sportime that this device has not seen yet, once and never during a workout or a training, each with How it works to open its help; someone who started after a feature never sees it.
- **How to use.** Profile → What's new lists every entry at any time, and Profile → How to use (Cómo usar) lists all 18 help topics, the language too.
- **Welcome tour.** A new account (its first 30 days, on a device that has not shown it) starts with a welcome tour of four short steps: what SporTime is, the timers, the routines and the history with its progress. It can be skipped at any step and ends offering to create the first routine; it shows once per device, waits for whatever is in progress, and goes before What's new. Profile → Welcome tour (Recorrido de bienvenida) shows it again to anyone. What was seen is kept on this device only.

### Feedback

- **Sending.** At the end of Settings (Configuración) and of How to use (Cómo usar), Send feedback (Enviar comentarios) opens an email to us with the app's version, the browser and system, the screen size, the language and whether the app is installed already written, to edit or delete before sending.
- **No email app.** Where there is no email app, the same address and details can be copied.
- **Privacy.** Nothing of the account or the workouts is added, and nothing is stored on our servers.

### Languages

English and Spanish, following the browser's language, with a switch in Profile.
