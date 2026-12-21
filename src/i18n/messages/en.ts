import { CONTACT_LIMITS } from "../../contacts/domain/contact";
import { ROUTINE_LIMITS } from "../../routines/domain/routine";
import type { ShareProblem } from "../../sharing/domain/sharedCopy";
import type { Messages } from "./types";

const names = new Intl.ListFormat("en", { type: "conjunction" });

/** Where an exercise is: by its name when it has one that can be shown, else by position. */
const exerciseIn = (problem: Extract<ShareProblem, { kind: "exercise" }>) =>
  problem.exerciseName === undefined
    ? `exercise ${problem.exercise} of stage ${problem.stage}`
    : `exercise "${problem.exerciseName}" of stage ${problem.stage}`;

function shareProblem(problem: ShareProblem): string {
  switch (problem.kind) {
    case "senderName":
      return "Your Google name is longer than 100 characters or holds characters that can't be sent. Change it in your Google Account, then try again.";
    case "senderEmail":
      return "Your Google account has no verified email that can be sent with a routine (at most 254 characters, without control characters), so you can't share routines.";
    case "routineName":
      return `Check the routine's name: it must start with a visible character and fit in ${ROUTINE_LIMITS.nameLength} characters.`;
    case "routineNotes":
      return `Check the routine's notes: they must start with a visible character and fit in ${ROUTINE_LIMITS.notesLength} characters.`;
    case "tooManyStages":
      return `A shared routine can have at most ${ROUTINE_LIMITS.stages} stages.`;
    case "stageName":
      return `Check the name of stage ${problem.stage}: it must start with a visible character.`;
    case "stageNotes":
      return `Check the notes of stage ${problem.stage}: they must start with a visible character.`;
    case "emptyStage":
      return `Stage ${problem.stage} is empty: add an exercise, a name or notes.`;
    case "tooManyExercises":
      return `Stage ${problem.stage} has more than ${ROUTINE_LIMITS.exercisesPerStage} exercises.`;
    case "exercise": {
      const where = exerciseIn(problem);
      switch (problem.field) {
        case "name":
          return `Check the name of ${where}: it must start with a visible character.`;
        case "notes":
          return `Check the notes of ${where}: they must start with a visible character.`;
        case "reps":
          return `Check the reps of ${where}: use a number like 10 or a range from lower to higher, like 8 - 10.`;
        case "rest":
          return `Check the rest of ${where}.`;
        case "weight":
          return `Check the weight of ${where}.`;
        case "link":
          return `Check the link of ${where}: it must be a website address that can be shared, with no underscores, a valid port and a real domain ending.`;
        case "empty":
          return `Check ${where}: it is empty. Fill in a field or remove it.`;
      }
    }
  }
}

export const en: Messages = {
  tagline: "Pick your fight.",
  language: "Language",
  modes: {
    stopwatch: { label: "Stopwatch", description: "Count up with no limit and record laps." },
    forTime: {
      label: "For Time",
      description: "Finish the work as fast as you can, up to a time cap.",
    },
    amrap: { label: "AMRAP", description: "As many rounds as possible in a fixed time." },
    emom: { label: "EMOM", description: "Start your work at the top of every interval." },
    tabata: { label: "Tabata", description: "Short, all-out efforts with brief rests." },
    intervals: { label: "Intervals", description: "Build your own work and rest cycles." },
  },
  fields: {
    prepare: "Get ready",
    timeCap: "Time cap",
    duration: "Duration",
    every: "Every",
    work: "Work",
    rest: "Rest",
    rounds: "Rounds",
    sets: "Sets",
    setRest: "Rest between sets",
  },
  phases: {
    prepare: "Get ready",
    work: "Work",
    rest: "Rest",
    setRest: "Rest between sets",
  },
  increase: (field) => `Increase ${field}`,
  decrease: (field) => `Decrease ${field}`,
  roundNames: "Round names",
  roundNamesHint:
    "Name the work of each round, like Burpees. An empty round keeps the default name.",
  roundNameLabel: (round) => `Round ${round}`,
  start: "Start",
  noLimit: "No limit",
  paused: "Paused",
  round: (current, total) => `Round ${current}/${total}`,
  set: (current, total) => `Set ${current}/${total}`,
  next: (phase) => `Next: ${phase}`,
  pause: "Pause",
  resume: "Resume",
  exit: "Exit",
  skip: "Skip",
  finish: "Finish",
  lapMark: { action: "Lap", count: (total) => `Laps: ${total}` },
  roundMark: { action: "+1 Round", count: (total) => `Rounds: ${total}` },
  done: "Done!",
  workoutComplete: "Workout complete",
  totalTime: "Total time",
  setResult: (set, time) => `Set ${set}: ${time}`,
  goAgain: "Go again",
  newWorkout: "New workout",
  signInHeadline: "Every second counts.",
  continueWithGoogle: "Continue with Google",
  signingIn: "Opening Google…",
  signInDataNote: "We only use your name, email and profile photo.",
  signInErrorNetwork: "You need a connection to sign in. Try again when you're back online.",
  signInErrorUnknown: "We couldn't sign you in. Please try again.",
  signOut: "Sign out",
  signingOut: "Signing out…",
  signOutFailed: "We couldn't sign you out. Please try again.",
  signingOutElsewhere: "Signing out in another tab…",
  lostChangeSignedOutElsewhere: "Couldn't save: you signed out in another tab.",
  deletingAccountElsewhere: "Deleting the account in another tab…",
  lostChangeAccountDeletedElsewhere: "Couldn't save: the account was deleted in another tab.",
  unsentChanges: "Unsent changes",
  unsentChangesWarning: "You have unsent changes. If you sign out now, they will be lost.",
  stay: "Stay",
  signOutAnyway: "Sign out anyway",
  savedWorkouts: "Saved workouts",
  workoutName: "Workout name",
  saveWorkout: "Save",
  noSavedWorkouts: "Save your settings here to use them again.",
  deleteWorkout: (name) => `Delete ${name}`,
  editWorkout: (name) => `Edit ${name}`,
  editingWorkout: (name) => `Editing “${name}”`,
  saveChanges: "Save changes",
  confirmDeleteWorkout: (name) => `Delete "${name}"?`,
  confirmDelete: "Delete",
  cancel: "Cancel",
  cannotBeUndone: "This cannot be undone.",
  deleteSession: (when) => `Delete session of ${when}`,
  routineSessionSummary: (exercises, sets) =>
    `${exercises} ${exercises === 1 ? "exercise" : "exercises"} · ${sets} ${sets === 1 ? "set" : "sets"}`,
  weeklyStreak: (weeks) => `${weeks} ${weeks === 1 ? "week" : "weeks"} in a row`,
  weeklyStreakAtLeast: (weeks) => `${weeks}+ ${weeks === 1 ? "week" : "weeks"} in a row`,
  progressWindow: (sessions) => `From your last ${sessions} sessions`,
  progress: "Progress",
  historyView: "History view",
  sessions: "Sessions",
  calendar: "Calendar",
  previousMonth: "Previous month",
  nextMonth: "Next month",
  calendarDay: (date, routines, timers) =>
    `${date}: ${[
      routines > 0 && `${routines} ${routines === 1 ? "routine" : "routines"}`,
      timers > 0 && `${timers} ${timers === 1 ? "timer" : "timers"}`,
    ]
      .filter(Boolean)
      .join(", ")}`,
  sessionsOn: (date) => `Sessions on ${date}`,
  progressEmpty: "Log reps or weights in a routine to see your progress here.",
  progressExercise: "Exercise",
  progressSummary: (name, from, to, sessions) =>
    sessions === 1
      ? `${name}: ${to} in 1 session`
      : `${name}: from ${from} to ${to} in ${sessions} sessions`,
  lastWeight: (weight) => `Last: ${weight}`,
  firstRecord: (weight, day) =>
    `First record: ${weight} on ${day}. Train it again to see your progress.`,
  confirmDeleteSession: "Delete this session?",
  deleteSessionFailed: "We couldn't delete that session.",
  saveFailed: "We couldn't save that to your account. Please try again.",
  sessionSaveFailed: "We couldn't save your last session to your account.",
  loadWorkoutsFailed: "We couldn't load your saved workouts.",
  failureNotFound: "That workout no longer exists: it was deleted on another device.",
  failureDenied:
    "The server refused the change. Update the app; if it keeps happening, write to us.",
  failureSessionEnded: "Your session expired. Sign in again.",
  failureOffline: "Can't reach the server. Try again in a while.",
  failureBusy: "Too many attempts in a row. Wait a moment.",
  history: "History",
  sections: "Sections",
  tabTimer: "Timer",
  tabSaved: "Saved",
  profile: "Profile",
  installTitle: "Install Sportime",
  installOffer: "Install Sportime on your phone",
  installIosSteps: "To install it, tap Share, then “Add to Home Screen”.",
  install: "Install",
  notNow: "Not now",
  installApp: "Install app",
  historyEmpty: "No finished workouts yet.",
  loadHistoryFailed: "We couldn't load your history.",
  back: "Back",
  loading: "Loading…",
  showMore: "Show more",
  settings: "Settings",
  soundSettings: "Sound settings",
  soundOptions: {
    voice: "Voice announcements",
    beforeVoice: "Beep before the voice",
    countdown: "3-2-1 countdown",
    tenSecondsLeft: "10 seconds left",
    halfway: "Halfway",
    intervalName: "Interval name",
    intervalSound: "Interval sound",
  },
  soundVolume: "Volume",
  voiceNote: "The voice is your device's own. If it has none available, you'll hear tones instead.",
  voiceUnavailable:
    "This browser has no voice for this language, so you'll hear tones instead. Try another browser or your phone.",
  spokenTenSecondsLeft: "10 seconds left",
  spokenHalfway: "Halfway",
  spokenFinish: "Workout complete",
  privacy: "Privacy",
  privacySections: [
    {
      heading: "What we keep",
      body: "From your Google account we use your name, email and profile photo, to show who is signed in. We also keep your saved workouts, routines, finished sessions and the body weight and measurements you log, so you can use them on any device. Routines a contact sends you are saved among yours, with the Google name, email and photo they sent them with. Your contacts, the people you add by the email they let others find them by, are kept with that email and the Google name and photo they listed, and only you can see them. The people you block, from a routine they sent you, are kept with the Google name and email of that routine, and only you can see them too. If you turn on Let people find me by email, in Profile, anyone signed in who enters your exact email can find you by email and see your Google name and photo, and your contacts can send you routines; the addresses are never listed for anyone. Turning it off also stops anyone from sending you routines. Your contact QR, in Profile, contains your email, so anyone who scans it sees it.",
    },
    {
      heading: "Where it is kept",
      body: "Your account and your data are stored with Google Firebase. Each account can only reach its own data, apart from that name and photo while you let people find you by email.",
    },
    {
      heading: "On this device",
      body: "While you are signed in, this browser keeps your name, email and photo address, a copy of your saved workouts, routines, finished sessions, body measurements, contacts and the people you blocked, a note of which received routines you have already seen, the training in progress, and anything not yet sent, so the app works without a connection. All of it is erased from this device when you sign out: anything not yet sent is sent first, and if it can't be, the app warns you before erasing it. Your language choice, your sound settings and your kg/cm or lb/in choice stay here.",
    },
    {
      heading: "What we don't do",
      body: "We use no analytics and no advertising, and we don't sell your data. Your profile photo loads directly from Google.",
    },
    {
      heading: "Removing your data",
      body: "Delete account, on the main screen, permanently removes your account, your saved workouts, your routines, including those contacts sent you, your finished sessions, your body weight and measurements, your contacts, the people you blocked and your name and photo from finding by email. Anyone who added you as a contact keeps the name, photo and email they saw then. Routines you shared stay with the people you sent them to, with your Google name, email and photo. Close the app in other tabs and on other devices first: anything they save after the deletion can stay on our servers, with no account left to reach or remove it.",
    },
  ],
  privacyContactHeading: "Contact",
  privacyContactBody: "For questions about your data, or to ask us to remove it, write to",
  exportData: "Export my data",
  exportIntro:
    "Save a copy of all your sessions from History. CSV opens in a spreadsheet; JSON keeps every detail. They are read from the server, so you need a connection.",
  exportExcelHint: "In Excel: Data → From Text/CSV.",
  downloadCsv: "Download CSV",
  downloadJson: "Download JSON",
  exporting: "Reading your history…",
  exportedSessions: (sessions) =>
    `Exported ${sessions} ${sessions === 1 ? "session" : "sessions"}.`,
  exportNothing: "There are no sessions to export.",
  exportBodyHint:
    "The JSON also includes your body weight and measurements, which you can download as their own CSV.",
  downloadBodyCsv: "Download measurements (CSV)",
  exportingBody: "Reading your measurements…",
  exportedBodyEntries: (entries) =>
    `Exported ${entries} ${entries === 1 ? "measurement entry" : "measurement entries"}.`,
  exportedAll: (sessions, entries) =>
    `Exported ${sessions} ${sessions === 1 ? "session" : "sessions"} and ${entries} ${entries === 1 ? "measurement entry" : "measurement entries"}.`,
  exportBodyNothing: "There are no measurements to export.",
  exportAllNothing: "There are no sessions or measurements to export.",
  exportBodyFailed: "We couldn't read your measurements to export them. Try again.",
  plateCalculator: "Plate calculator",
  plateTarget: "Total weight",
  plateBar: "Bar",
  plateOptions: "Plates you have",
  lastPlateNote: "Keep at least one plate marked.",
  perSide: (plates) => `Per side: ${plates}`,
  perSideNone: "Per side: nothing, just the bar",
  plateNotExact: "That weight can't be loaded exactly with your plates.",
  nearestBelow: (weight) => `Nearest below: ${weight}`,
  nearestAbove: (weight) => `Nearest above: ${weight}`,
  plateBelowBar: (bar) => `That weight is less than the bar alone (${bar}).`,
  plateDrawing: (total, plates) => `Bar loaded to ${total}: ${plates} per side`,
  plateDrawingBarOnly: (total) => `Bar only: ${total}`,
  applyLoad: (weight) => `Use ${weight}`,
  plates: "Plates",
  platesForSet: (set, exercise) => `Plates for set ${set} of ${exercise}`,
  plateBarUsed: (bar) => `Bar: ${bar}. You can change it and your plates in Profile.`,
  exportFailed: "We couldn't read your history to export it. Try again.",
  exportColumns: {
    date: "Date",
    type: "Type",
    name: "Name",
    exercise: "Exercise",
    set: "Set",
    reps: "Reps",
    weight: "Weight",
    unit: "Unit",
    duration: "Duration (s)",
  },
  exportRoutine: "Routine",
  exportTimer: "Timer",
  shareApp: "Share SporTime",
  shareAppHint:
    "Show this code to someone: they can scan it with their phone's camera to open SporTime.",
  qrCodeOf: (value) => `QR code: ${value}`,
  shareContact: "My contact QR",
  shareContactHint:
    "Show this code to someone: when they scan it with their phone's camera, SporTime offers to add you as a contact.",
  shareContactNeedsListing:
    "To add you from your code, people need to be able to find you by email.",
  shareContactLetFind: "Let people find me",
  copy: "Copy",
  copied: "Copied",
  copyFailed: "Couldn't copy. Select the text to copy it.",
  screenLoadFailed: "Couldn't open this screen. Check your connection and try again.",
  addFromQr: "Add contact",
  addFromQrFinding: "Looking them up…",
  addFromQrConfirm: "Add contact",
  deleteAccount: "Delete account",
  deleteAccountWarning:
    "This permanently removes your account, your saved workouts, your routines, including those contacts sent you, your finished sessions and your contacts, the people you blocked and your body weight and measurements. Routines you shared stay with the people you sent them to, with your Google name, email and photo. It cannot be undone.",
  deleteAccountConfirmNote:
    "Google may ask you to confirm it's you; the deletion then finishes by itself.",
  confirmDeleteAccount: "Delete my account",
  deletingAccount: "Deleting…",
  keepAccount: "Keep my account",
  deleteAccountErrorNetwork:
    "We couldn't confirm the deletion on this connection. Your account may still exist. Part or all of your data may already be gone, or may finish being deleted when the connection returns. Try again when you're back online.",
  deleteAccountErrorUnknown:
    "We couldn't confirm the deletion finished. Your account may still exist, and part or all of your data may already be gone. Please try again.",
  deleteAccountErrorWrongAccount: "Use the same Google account you signed in with, then try again.",
  deleteAccountErrorUnfinished:
    "Your data is already erased, but your account still exists. Press the button again and confirm with the same Google account to finish.",
  deleteAccountErrorSessionEnded:
    "Your session ended before we could confirm the deletion finished. Your account may still exist, and part or all of your data may already be gone. Sign in and delete your account again to finish.",
  deleteAccountErrorChangeInAnotherTab:
    "Nothing was deleted: a change is still being saved in another tab. Try again in a few seconds.",
  accountLoadFailed: "We couldn't load your account. Check your connection and try again.",
  tryAgain: "Try again",
  routines: "Routines",
  newRoutine: "New routine",
  editRoutineTitle: "Edit routine",
  noRoutines: "No routines yet. Create one to plan your training in stages.",
  loadRoutinesFailed: "We couldn't load your routines.",
  routineNotFound: "That routine no longer exists: it was deleted on another device.",
  deleteRoutineFailed: "We couldn't delete that routine.",
  stageCount: (total) => (total === 0 ? "No stages" : total === 1 ? "1 stage" : `${total} stages`),
  editRoutine: (name) => `Edit ${name}`,
  deleteRoutine: (name) => `Delete ${name}`,
  receivedFrom: (name, email) =>
    name === null ? `Received from ${email}` : `Received from ${name} (${email})`,
  edit: "Edit",
  noStagesYet: "No stages yet",
  exerciseColumn: "Exercise",
  confirmDeleteRoutine: (name) => `Delete "${name}"?`,
  routineName: "Routine name",
  routineNotes: "Notes",
  saveRoutine: "Save routine",
  stageNumber: (position) => `Stage ${position}`,
  stageName: "Stage name",
  stageNotes: "Stage notes",
  addStage: "Add stage",
  removeStage: (stage) => `Remove ${stage}`,
  exerciseNumber: (position) => `Exercise ${position}`,
  exerciseName: "Exercise name",
  reps: "Reps",
  repsShort: "Reps",
  restTime: "Rest",
  weight: "Weight",
  weightUnit: "Weight unit",
  exerciseNotes: "Exercise notes",
  addExercise: "Add exercise",
  removeExercise: (position) => `Remove exercise ${position}`,
  invalidReps: "Use a number like 10 or a range like 8 - 10.",
  invalidRest: "Use seconds like 90 or minutes like 1:30.",
  invalidWeight: "Use a number like 62.5.",
  exerciseLink: "Link",
  invalidLink: "Use a full link that starts with https://.",
  localLink: "Use a website link, not a local network or IP address.",
  viewLinkTo: (host) => `View ${host}`,
  viewExerciseLink: (host, exercise) => `View ${host} (${exercise})`,
  findByEmail: "Let people find me by email",
  findByEmailHint:
    "Anyone signed in who enters your exact email will see your Google name and photo. Turn it off and nobody can send you routines.",
  findByEmailContactsHint: "Turn it on so others can add you as a contact and send you routines.",
  findByEmailChangeFailed: "We couldn't change whether people can find you by email.",
  findByEmailLoadFailed: "We couldn't check whether people can find you by email.",
  contacts: "Contacts",
  contactsMenuItem: (total) => `Contacts · ${total}`,
  contactsMenuLabel: (total) => `Contacts, ${total} ${total === 1 ? "contact" : "contacts"}`,
  noContacts:
    "No contacts yet. Add someone by the email they use here; they must first turn on “Let people find me by email” in their Profile.",
  contactCount: (total, max) => `${total} of ${max} contacts`,
  contactEmail: "Contact's email",
  addContact: "Add",
  addingContact: "Adding…",
  contactAdded: "Contact added.",
  contactRefusals: {
    invalidEmail: "Enter a full email address, like name@example.com.",
    notListed:
      "Nobody can be found by that email. Ask them to turn on “Let people find me by email” in their Profile.",
    self: "That is your own email.",
    duplicate: "That person is already in your contacts.",
    full: `You already have ${CONTACT_LIMITS.contacts} contacts. Remove one to add someone else.`,
    offline: "Adding a contact needs a connection. Try again when you are online.",
  },
  addContactFailed: "We couldn't add that contact. Try again.",
  loadContactsFailed: "We couldn't load your contacts.",
  removeContactFailed: "We couldn't remove that contact.",
  contactNotSaved: (name, stillListed) =>
    stillListed
      ? `We couldn't save ${name} on the server; they still show in your list for now.`
      : `We couldn't save ${name} on the server, so they are not in your list.`,
  removeContact: (name) => `Remove ${name}`,
  confirmRemoveContact: (name) => `Remove ${name} from your contacts?`,
  removeContactNote: "You can add them again by their email while they let people find them.",
  confirmRemoveContactAction: "Remove",
  share: "Share",
  shareRoutine: (name) => `Share ${name}`,
  shareTitle: "Share routine",
  shareChooseContacts: "Choose who gets a copy",
  shareNoContacts: "You have no contacts yet. Add them in Contacts to share routines.",
  shareOpenContacts: "Go to Contacts",
  shareContinue: "Continue",
  confirmShare: (routine, recipients) => `Send "${routine}" to ${names.format(recipients)}?`,
  shareNote: "Each one gets their own copy, with your Google name, photo and email.",
  shareSend: "Send",
  shareSending: "Sending…",
  shareNeedsConnection: "You need a connection to share.",
  shareFailed: "We couldn't prepare the copy. Try again.",
  shareCannotSend: "This routine can't be shared yet:",
  shareProblem,
  shareResults: "Result",
  shareOutcomes: {
    sent: "Sent.",
    refused: "Not sent: the server refused it. Check they are still in your contacts.",
    mayHaveArrived: "It may have arrived: the answer was lost. Trying again never sends it twice.",
    offline: "Not sent: you need a connection to share.",
    failed: "Not sent.",
  },
  shareDone: "Done",
  newRoutineMark: "New",
  routinesMenuItem: (newCount) => `Routines · ${newCount} new`,
  routinesMenuLabel: (newCount) =>
    `Routines, ${newCount} new ${newCount === 1 ? "routine" : "routines"}`,
  blockSender: (name, email) => (name === null ? `Block ${email}` : `Block ${name} (${email})`),
  confirmBlockSender: (name, email) =>
    name === null ? `Block ${email}?` : `Block ${name} (${email})?`,
  blockSenderNote:
    "They won't be able to send you routines. The routines you already received stay. You can unblock them from Contacts.",
  blockAction: "Block",
  senderBlocked: (name, email) =>
    `You blocked ${name === null ? email : `${name} (${email})`}: they can't send you routines.`,
  blockFailed: "We couldn't block that person. Try again.",
  blocked: "Blocked",
  noBlocked: "You haven't blocked anyone. You can block someone from a routine they sent you.",
  unblock: "Unblock",
  unblockSender: (name) => `Unblock ${name}`,
  unblockFailed: "We couldn't unblock that person.",
  loadBlockedFailed: "We couldn't load who you blocked.",
  unopenedRoutines: "Routines that couldn't be opened",
  unopenedRoutine: (name, email) =>
    `${name === null ? email : `${name} (${email})`} sent you a routine that couldn't be opened.`,
  deleteUnopenedRoutine: (name, email) =>
    `Delete the routine from ${name === null ? email : `${name} (${email})`}`,
  blockSenderAction: "Block sender",
  train: "Train",
  trainRoutine: (name) => `Train ${name}`,
  duplicate: "Duplicate",
  duplicateRoutine: (name) => `Duplicate ${name}`,
  copySuffix: "(copy)",
  trainingExercise: (current, total) => `Exercise ${current} of ${total}`,
  setDone: "Set done",
  setsDone: "Sets done",
  loggedSet: (position, set) => `Set ${position}: ${set}`,
  lastTime: (sets) => `Last time: ${sets}`,
  recordToBeat: (records) => `Record: ${records}`,
  recordOneRepMax: (weight) => `est. 1RM ${weight}`,
  recordReps: (reps) => (reps === 1 ? "1 rep" : `${reps} reps`),
  newRecord: (records) => `New record! ${records}`,
  recordKinds: { heaviest: "Heaviest", oneRepMax: "Estimated 1RM", mostReps: "Most reps" },
  beatenRecord: (kind, value) => `${kind}: ${value}`,
  personalRecords: "Personal records",
  undoLastSet: "Undo last set",
  previousExercise: "Previous exercise",
  nextExercise: "Next exercise",
  resting: "Resting",
  restOver: "Rest over",
  skipRest: "Skip rest",
  finishTraining: "Finish",
  discardTraining: "Discard this training?",
  discardTrainingNote: "The sets you logged won't be saved.",
  discard: "Discard",
  invalidSetReps: "Use a whole number from 1 to 999.",
  setLimitReached: (max) => `${max} sets is the most per exercise.`,
  exerciseShown: (current, total, name) => `Exercise ${current} of ${total}: ${name}`,
  finishTrainingQuestion: "Finish this training?",
  finishTrainingNote: "The sets you logged will be saved in History.",
  finishNothingSaved: "You haven't logged any set, so nothing will be saved.",
  finishUnloggedSet: (set) => `You typed a set you haven't logged: ${set}.`,
  logAndFinish: "Log it and finish",
  finishWithoutIt: "Finish without it",
  myBody: "My body",
  bodyUnits: "Units",
  bodyUnitOptions: { metric: "kg/cm", imperial: "lb/in" },
  bodyMeasures: {
    weight: "Weight",
    waist: "Waist",
    chest: "Chest",
    hips: "Hips",
    arm: "Arm",
    thigh: "Thigh",
  },
  bodyField: (measure, unit) => `${measure} (${unit})`,
  bodyDate: "Date",
  bodyNewEntry: "New entry",
  bodyEditing: (day) => `Editing the entry for ${day}`,
  bodySave: "Save",
  bodyInvalidValue: "Enter a number with up to one decimal, like 80.5.",
  bodyOutOfRange: (min, max) => `Enter a value from ${min} to ${max}.`,
  bodyDateInvalid: "Choose a valid date.",
  bodyDateFuture: "Choose today or an earlier date.",
  bodyNoValue: "Enter at least one value.",
  bodySaved: (day) => `Saved the entry for ${day}.`,
  bodyReplaced: (day) => `Replaced the entry for ${day}.`,
  bodySaveFailed: "We couldn't save the entry.",
  bodyRefused: (day) => `We couldn't save the entry for ${day}; enter it again.`,
  bodyRefusedDismiss: "Dismiss",
  dismissBodyRefused: (day) => `Dismiss the notice for ${day}`,
  bodyRemoveFailed: "We couldn't delete the entry.",
  bodyLoadFailed: "We couldn't load your entries.",
  bodyEntries: "Entries",
  bodyEmpty: "No entries yet. Log your weight or measurements to see how they change.",
  editBodyEntry: (day) => `Edit the entry for ${day}`,
  deleteBodyEntry: (day) => `Delete the entry for ${day}`,
  confirmDeleteBodyEntry: (day) => `Delete the entry for ${day}?`,
  bodyChart: "Over time",
  bodyMeasure: "Measure",
  bodyPeriod: "Period",
  bodyRanges: { "30d": "30 d", "90d": "90 d", all: "All" },
  bodyChartSummary: (measure, from, to, entries) =>
    `${measure}: from ${from} to ${to} in ${entries} ${entries === 1 ? "entry" : "entries"}`,
  bodyChartOne: (value, day) =>
    `Only one entry: ${value} on ${day}. Log another to see how it changes.`,
  bodyChartLast: (value) => `Last: ${value}`,
  bodyChartNone: "No entries of this measure in this period.",
  resumeTrainingOffer: (name) => `Resume your training of ${name}?`,
  openSession: (name, when) => `Open ${name}, ${when}`,
  sessionEdited: "Edited",
  sessionWhen: "Date and time",
  sessionDuration: "Duration",
  sessionExercises: "Exercises",
  timerSettings: "Timer settings",
  sessionGone: "This session is no longer in your history.",
  editSession: "Edit session",
  sessionDate: "Date",
  sessionTime: "Time",
  durationMinutes: "Minutes",
  durationSeconds: "Seconds",
  setNumber: (position) => `Set ${position}`,
  addSet: "Add set",
  removeSet: (set, exercise) => `Remove set ${set} of exercise ${exercise}`,
  exerciseNameTooLong: (max) => `Use at most ${max} characters.`,
  sessionNeedsSet: "Keep at least one set.",
  sessionNeedsExercise: "Keep at least one exercise.",
  sessionExerciseLimit: (max) => `${max} exercises is the most per session.`,
  sessionDateInvalid: "Choose a valid date.",
  sessionTimeInvalid: "Choose a valid time.",
  sessionInFuture: "The session cannot finish in the future.",
  sessionDurationInvalid: "Use whole minutes and 0 to 59 seconds.",
  sessionDurationTooLong: "A session lasts at most a week.",
  confirmSaveSession: "Save the changes to this session?",
  confirmSaveSessionMessage: "Records and progress are recalculated with the new data.",
  sessionUpdated: "Changes saved.",
  sessionUpdateFailed: "The changes could not be saved.",
  sessionUpdateFailedOf: (name, when) => `The changes to ${name} of ${when} could not be saved.`,
};
