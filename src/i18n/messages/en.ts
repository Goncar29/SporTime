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
  gymMode: {
    enter: "Gym mode",
    turnOff: "Turn off gym mode",
    lock: "Lock",
    unlock: "Hold 1 s to unlock",
    holding: "Keep holding…",
    unlockNote: "With a screen reader, just activate this button.",
  },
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
  signInDataNote:
    "We only use your name, email, profile photo and the date you started using Sportime.",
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
  chartView: "Chart view",
  progressMeasures: { weight: "Weight", oneRepMax: "Estimated 1RM", volume: "Volume" },
  progressCharted: {
    oneRepMax: (name) => `${name}, estimated 1RM`,
    volume: (name) => `${name}, volume`,
  },
  onlyMeasured: (measure, value, day) =>
    `${measure}: ${value} on ${day}. Train it again to see your progress.`,
  progressMissing: {
    oneRepMax: "No estimated 1RM yet: it needs a set with reps and a weight above 0.",
    volume: "No volume yet: it needs a set with both reps and weight.",
  },
  lastValue: (weight) => `Last: ${weight}`,
  firstRecord: (weight, day) =>
    `First record: ${weight} on ${day}. Train it again to see your progress.`,
  confirmDeleteSession: "Delete this session?",
  deleteSessionFailed: "We couldn't delete that session.",
  saveFailed: "We couldn't save that to your account. Please try again.",
  sessionSaveFailed: "We couldn't save your last session to your account.",
  loadWorkoutsFailed: "We couldn't load your saved workouts.",
  failureNotFound: "That workout no longer exists: it was deleted on another device.",
  failureChanged:
    "It was changed elsewhere meanwhile: that version stays, and yours was not saved.",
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
  feedback: {
    heading: "Feedback",
    intro: "Something wrong or missing? Tell us.",
    send: "Send feedback",
    explanation:
      "Your email opens with the details below filled in, to help us find the problem. You can delete them before sending.",
    openEmail: "Open email",
    otherwise: "If it doesn't open, copy this and write to us from your email:",
    subject: "Feedback about Sportime",
    version: "App version",
    browser: "Browser",
    screen: "Screen",
    language: "Language",
    installed: "Installed",
    yes: "yes",
    no: "no",
  },
  privacy: "Privacy",
  privacySections: [
    {
      heading: "What we keep",
      body: "From your Google account we use your name, email and profile photo, to show who is signed in, and the date you started using Sportime, only to know whether to show you the welcome tour and which news to show you; that date comes with your sign-in, and we don't store it anywhere else. We also keep your saved workouts, routines, finished sessions, the body weight and measurements you log and the muscles you set for an exercise, so you can use them on any device. We also keep the weight step you choose for an exercise, to suggest your next weight on any device. Routines a contact sends you are saved among yours, with the Google name, email and photo they sent them with. Your contacts, the people you add by the email they let others find them by, are kept with that email and the Google name and photo they listed, and only you can see them. The people you block, from a routine they sent you, are kept with the Google name and email of that routine, and only you can see them too. If you turn on Let people find me by email, in Profile, anyone signed in who enters your exact email can find you by email and see your Google name and photo, and your contacts can send you routines; the addresses are never listed for anyone. Turning it off also stops anyone from sending you routines. Your contact QR, in Profile, contains your email, so anyone who scans it sees it.",
    },
    {
      heading: "Where it is kept",
      body: "Your account and your data are stored with Google Firebase. Each account can only reach its own data, apart from that name and photo while you let people find you by email. Every day we make an encrypted copy of your data and keep each one for 4 weeks on GitHub. We use them only to recover data lost by mistake. If you send us feedback, it reaches us as an email from your address, kept in our mailbox. It comes with the app's version, your browser and system, your screen size, your language and whether the app is installed, which you can delete before sending.",
    },
    {
      heading: "On this device",
      body: "While you are signed in, this browser keeps your name, email and photo address, a copy of your saved workouts, routines, finished sessions, body measurements, the muscles you set for an exercise, the weight step you choose for an exercise, contacts and the people you blocked, a note of which received routines you have already seen, the timers in progress or waiting for your answer, the training in progress and its rest, and anything not yet sent, so the app works without a connection. All of it is erased from this device when you sign out: anything not yet sent is sent first, and if it can't be, the app warns you before erasing it. Your language choice, your sound settings, whether you use gym mode and your kg/cm or lb/in choice stay here. So does a note of the tips you dismissed and the What's new entries you have seen. Whether you saw the welcome tour stays here too.",
    },
    {
      heading: "What we don't do",
      body: "We use no analytics and no advertising, and we don't sell your data. Your profile photo loads directly from Google.",
    },
    {
      heading: "Removing your data",
      body: "Delete account, on the main screen, permanently removes your account, your saved workouts, your routines, including those contacts sent you, your finished sessions, your body weight and measurements, the muscles you set for an exercise, the weight step you choose for an exercise, your contacts, the people you blocked and your name and photo from finding by email. Anyone who added you as a contact keeps the name, photo and email they saw then. Routines you shared stay with the people you sent them to, with your Google name, email and photo. Your data stays in the backups until they expire, 4 weeks later at most. The emails you sent us stay in our mailbox: write to us to have them deleted. Close the app in other tabs and on other devices first: anything they save after the deletion can stay on our servers, with no account left to reach or remove it.",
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
    "This permanently removes your account, your saved workouts, your routines, including those contacts sent you, your finished sessions and your contacts, the people you blocked, your body weight and measurements and the muscles you set for an exercise, as well as the weight step you choose for an exercise. Routines you shared stay with the people you sent them to, with your Google name, email and photo. It cannot be undone.",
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
  moveExerciseUp: (exercise) => `Move ${exercise} up`,
  moveExerciseDown: (exercise) => `Move ${exercise} down`,
  exerciseMoved: (exercise, position, total) => `${exercise}, position ${position} of ${total}`,
  exerciseJoinedGroup: (exercise, group) => `${exercise} joined ${group}`,
  exerciseLeftGroup: (exercise, group) => `${exercise} left ${group}`,
  groupWithNext: "Group with next",
  groupWithNextNamed: (exercise) => `Group with next (${exercise})`,
  groupTitle: (size, letter) => (size === 2 ? `Superset ${letter}` : `Circuit ${letter}`),
  groupRounds: "Rounds",
  groupRest: "Rest after each round",
  ungroup: "Ungroup",
  ungroupNamed: (group) => `Ungroup (${group})`,
  restNotUsedInGroup: "Not used in the group: rest comes after each round.",
  groupErrors: {
    stage: "That stage no longer exists.",
    range: "Those exercises are no longer in the stage.",
    size: "A group holds 2 to 15 exercises in a row.",
    rounds: "Use 1 to 20 rounds.",
    rest: "Use 0 to 3600 seconds, like 90, or minutes like 1:30.",
    overlap: "Those exercises are already in another group.",
    missing: "That group no longer exists.",
  },
  groupSummary: (group, rounds, rest) =>
    `${group}: ${rounds === 1 ? "1 round" : `${rounds} rounds`}, ${rest} rest after each round`,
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
  nextWeight: (reps, from, to) =>
    `You reached ${reps === 1 ? "1 rep" : `${reps} reps`} at ${from}. Try ${to}.`,
  weightStepInUse: (step, source) =>
    source === "own"
      ? `Your weight step: ${step}`
      : `Weight step: ${step} (default)${source === "unread" ? ". We couldn't read yours yet." : ""}`,
  editWeightStep: (name) => `Edit ${name}'s weight step`,
  weightStepOf: (name) => `Weight step of “${name}”`,
  weightStepSheetNote: "This applies to every routine with this exercise name.",
  weightStepNow: (unit, step, own) =>
    `With weights in ${unit}, ${own ? "yours" : "the default"} is used now: ${step}.`,
  weightStepOtherUnit: (unit, step, own) =>
    `With weights in ${unit}, the default is used now, ${step}: yours is ${own}, and a step in another unit is not converted. Saving replaces it.`,
  weightStepAmount: "Go up by",
  invalidWeightStep: (max) =>
    `Use a number above 0 and up to ${max}, with one decimal at most, like 2.5.`,
  useDefaultWeightStep: "Use the default",
  weightStepsLoading: "Reading your weight steps…",
  weightStepLoadFailed: "Your weight steps could not be read, so this one cannot be edited yet.",
  weightStepsListLoadFailed: "Your weight steps could not be read, so they are not shown here.",
  weightStepUnchecked:
    "Not connected to the server: if you set this exercise's step on another device, saving replaces it.",
  weightStepChangedMeanwhile:
    "This exercise's weight step changed while you were editing: saving replaces it.",
  weightStepUnsaved: (name) => `The change to ${name}'s weight step was not saved.`,
  weightStepsUnsavedUnlisted: (count) =>
    count === 1
      ? "The change to the weight step of an exercise that is not in this list was not saved."
      : `The changes to the weight steps of ${count} exercises that are not in this list were not saved.`,
  dismissWeightStepUnsaved: (name) => `Dismiss the notice about ${name}'s weight step`,
  dismissWeightStepsUnsavedOthers: "Dismiss the notice about other exercises' weight steps",
  useNextWeight: (set) => `Use ${set}`,
  nextWeightFilledIn: (set) => `Filled in ${set}. The set is not logged yet.`,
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
  groupRound: (group, round, rounds) => `${group} · round ${round} of ${rounds}`,
  nextUp: (name) => `Next: ${name}`,
  nextUpInGroup: (name, round, rounds) => `Next: ${name}, round ${round} of ${rounds}`,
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
  timerNames: {
    stopwatch: "stopwatch",
    forTime: "For Time",
    amrap: "AMRAP",
    emom: "EMOM",
    tabata: "Tabata",
    intervals: "interval timer",
  },
  resumeTimerOffer: (name, time) => `Resume your ${name}? It is at ${time}.`,
  resumePausedTimerOffer: (name, time) => `Resume your ${name}? It is paused at ${time}.`,
  timerEndedOffer: (name, time, date) =>
    `Your ${name} finished ${date === undefined ? "" : `on ${date} `}at ${time}. Save it to your history?`,
  dontSaveTimer: "Don't save",
  discardTimer: "Discard this timer?",
  discardTimerNote: "It won't be saved in your history.",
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
  editUnmade: (item, why) =>
    `We couldn't save your changes to ${item}: ${
      {
        changed:
          "it was changed elsewhere meanwhile, and that version stays. Check it, and edit it again if needed.",
        gone: "it was deleted elsewhere.",
        refused: "the server refused them.",
      }[why]
    }`,
  editUnmadeDismiss: "Dismiss",
  dismissEditUnmade: (item) => `Dismiss the notice for ${item}`,
  sessionNamed: (name, when) => `${name} of ${when}`,
  musclesWorked: "Muscles worked",
  muscleGroups: {
    chest: "Chest",
    deltoids: "Shoulders",
    biceps: "Biceps",
    triceps: "Triceps",
    forearms: "Forearms",
    abs: "Abs",
    obliques: "Obliques",
    trapezius: "Trapezius",
    upperBack: "Upper back",
    lowerBack: "Lower back",
    glutes: "Glutes",
    quadriceps: "Quadriceps",
    hamstrings: "Hamstrings",
    adductors: "Adductors",
    calves: "Calves",
    tibialis: "Tibialis",
  },
  muscleFront: "Front",
  muscleBack: "Back",
  muscleLegendFewer: "Fewer sets",
  muscleLegendMore: "More sets",
  muscleSecondaryHalf: "Secondary muscles count half a set.",
  muscleSets: (sets, written) => `${written} ${sets === 1 ? "set" : "sets"}`,
  muscleRoles: { primary: "Primary", secondary: "Secondary" },
  muscleNotWorked: "No exercise of this session worked it.",
  muscleClose: "Close",
  musclesList: "List of muscles worked",
  musclesUnassigned: "No muscles assigned:",
  editMuscles: (name) => `Edit ${name}'s muscles`,
  musclesReview: "Review this session's muscles",
  musclesAutomatic: "automatic",
  musclesYours: "yours",
  musclesNotRecognised: "not recognised",
  musclesOf: (name) => `Muscles of “${name}”`,
  musclesSheetNote: "This applies to every session with this exercise name, past and future.",
  muscleRoleNone: "No",
  musclesSave: "Save",
  musclesUseDetected: "Use what the app detected",
  musclesLoading: "Reading your corrections…",
  musclesLoadFailed: "Your corrections could not be read, so this exercise cannot be edited yet.",
  musclesListLoadFailed:
    "Your corrections could not be read, so this is only what the app detected.",
  musclesUnchecked:
    "Not connected to the server: if you corrected this exercise on another device, saving replaces that correction.",
  musclesChangedMeanwhile:
    "This exercise's correction changed while you were editing: saving replaces it.",
  musclesNoneMarked: "Mark at least one muscle as Primary or Secondary.",
  musclesUnsaved: (name) => `The change to ${name}'s muscles was not saved.`,
  musclesUnsavedOthers: (count) =>
    count === 1
      ? "The change to the muscles of an exercise that is not in this session was not saved."
      : `The changes to the muscles of ${count} exercises that are not in this session were not saved.`,
  musclesUnsavedDismiss: "Dismiss",
  dismissMusclesUnsaved: (name) => `Dismiss the notice for ${name}`,
  dismissMusclesUnsavedOthers: "Dismiss the notice for other exercises",
  myExercises: "My exercises",
  myExercisesIntro:
    "The exercises in your routines and your whole history, with the muscles they work. Tap ✎ to correct them.",
  myExercisesSteps: "Tap the dumbbell to change how much weight each one goes up by.",
  myExercisesReading:
    "Reading your routines and your whole history: some exercises may still be missing.",
  myExercisesHistoryFailed:
    "We couldn't read your whole history, so some exercises may be missing.",
  myExercisesRoutinesFailed:
    "We couldn't read all your routines, so some exercises may be missing.",
  myExercisesNone:
    "No exercises yet. They show up here when you add them to a routine or train one.",
  onlyNotRecognised: "Only the ones not recognised",
  notRecognisedCount: (count) =>
    count === 1 ? "1 exercise not recognised" : `${count} exercises not recognised`,
  allRecognised: "No exercise is left unrecognised.",
  myExercisesCount: (count) => (count === 1 ? "1 exercise" : `${count} exercises`),
  musclesUnsavedUnlisted: (count) =>
    count === 1
      ? "The change to the muscles of an exercise that is not in this list was not saved."
      : `The changes to the muscles of ${count} exercises that are not in this list were not saved.`,
  muscleWeek: {
    title: "Muscles by week",
    previous: "Previous week",
    next: "Next week",
    current: (dates) => `This week · ${dates}`,
    empty: "No routine sessions in this week.",
    unnamed: "This week's routine sessions have no named exercises.",
    partial: (sessions) =>
      `This week may be incomplete: only your last ${sessions} sessions are counted.`,
    notCompared: "Not compared: the week before may be incomplete.",
    before: (sets) => `week before: ${sets}`,
    showAll: (muscles) => `Show all ${muscles} muscles`,
    showFewer: "Show fewer",
    unworked: (muscles) => `Not worked: ${muscles}.`,
    unworkedEither: (muscles) => `Not worked in either week: ${muscles}.`,
    review: "Review this week's muscles",
    notWorked: "No exercise of this week worked it.",
    unsavedOthers: (count) =>
      count === 1
        ? "The change to the muscles of an exercise that is not in this week was not saved."
        : `The changes to the muscles of ${count} exercises that are not in this week were not saved.`,
  },
  help: {
    topics: {
      timers: {
        title: "Timers",
        summary: "Six modes to time your workout: pick one, set the times and tap “Start”.",
        steps: [
          "In “Timer”, pick the mode: “Stopwatch”, “For Time”, “AMRAP”, “EMOM”, “Tabata” or “Intervals”; the line below explains each one.",
          "Set each value with − and +, such as “Get ready”, “Work”, “Rest”, “Rounds” or “Sets”. The “Start” button shows the total time.",
          "In “EMOM”, “Tabata” and “Intervals”, open “Round names” to name the work of each round, like Burpees.",
          "Tap “Start”. You can tap “Pause” and, while paused, “Exit”. “Skip” moves on to the next phase; in “Stopwatch” and “For Time”, tap “Finish” when the work is done.",
          "In “Stopwatch”, “Lap” marks each lap; in “AMRAP”, tap “+1 Round” each time you complete one.",
          "When it ends, the session is saved in “History”. The screen stays on while the timer runs. If the app closes midway, it offers to “Resume” or “Discard” it when you come back; if it already finished, it asks whether to save it.",
        ],
        example: "Tabata: 8 rounds of 20 s of work and 10 s of rest.",
      },
      sound: {
        title: "Sound and voice",
        summary:
          "Choose which cues you hear during a timer and a routine's rests: tones, voice and volume.",
        steps: [
          "Go to “Profile” → “Settings” → “Sound settings”.",
          "“Interval sound” plays a tone when the phase changes and at the end; “3-2-1 countdown” marks the last 3 seconds of a phase.",
          "Turn on “Voice announcements” to hear the countdown spoken and, if you leave them on, “10 seconds left”, “Halfway” and the “Interval name”.",
          "With the voice on, “Beep before the voice” plays a short beep before a spoken cue, so you hear it over music.",
          "“Volume” sets the tones and the voice together.",
          "The voice is your device's own: if it has none for your language, you'll hear tones instead.",
        ],
        example:
          "With “Voice announcements” and “Halfway” on, a 12-minute AMRAP says “Halfway” at 6 minutes.",
      },
      gymMode: {
        title: "Gym mode",
        summary:
          "An almost black screen with the time in big digits, for timers and a routine's rests, where touches do nothing by accident.",
        steps: [
          "While a timer or a rest is running, tap “Gym mode”. It is remembered on this device: your next timers and rests open that way.",
          "While it is locked, touches do nothing. To pause, skip or exit, hold any part of the screen for 1 second: the usual buttons come back.",
          "With a keyboard, hold Enter or Space for 1 second on “Hold 1 s to unlock”. With a screen reader, just activate that button.",
          "It locks again when you tap “Lock”, when you “Resume” a paused timer, and with each new timer or rest. When a timer or a rest ends, it unlocks by itself.",
          "To turn it off, unlock it and tap “Turn off gym mode”: the next timers and rests open as usual again.",
          "It can't block the phone's own buttons and gestures. The screen stays on while a timer runs and during a whole training, which uses more battery.",
        ],
        example:
          "You log a set and its 90 s rest shows big, in blue on black. To cut it short, hold the screen for 1 second and tap “Skip rest”.",
      },
      savedWorkouts: {
        title: "Saved workouts",
        summary: "Save a timer's settings under a name to use them again whenever you want.",
        steps: [
          "In “Timer”, pick the mode and set the values.",
          "Type a “Workout name” and tap “Save”.",
          "In “Saved”, tap a workout to load it on the Timer, then tap “Start”.",
          "To change it, tap the pencil next to its name, adjust the values on the Timer and tap “Save changes”.",
          "To delete it, tap × and confirm with “Delete”.",
          "The 20 newest are shown; “Show more” brings 20 more.",
        ],
        example:
          "You set a 10-round Tabata, save it as Leg Tabata, and next time you open it from “Saved” and tap “Start”.",
      },
      routines: {
        title: "Routines",
        summary: "Plan your training in stages, with each exercise's reps, rest and weight.",
        steps: [
          "Go to “Profile” → “Routines” and tap “New routine”.",
          "Type the “Routine name” and, if you like, “Notes”. Add stages with “Add stage” (up to 10) and exercises with “Add exercise” (up to 15 per stage).",
          "Fill in what you need for each exercise: “Exercise name”, “Reps” (10 or a range like 8 - 10), “Rest” (90 or 1:30), “Weight” in kg or lb, notes and an https “Link”, such as a video.",
          "As you type a name, the app suggests exercises you already used and shows its muscles below; the ✎ corrects them right away, without saving the routine.",
          "Tap “Save routine”. When you open it, each stage shows as a table.",
          "From the routine you can “Train”, “Edit”, “Duplicate”, “Delete” or “Share” it.",
        ],
        example: "Push routine, Strength stage: Bench press, 8 - 10 reps, 1:30 rest, 60 kg.",
      },
      training: {
        title: "Training a routine",
        summary: "Follow a routine exercise by exercise, log each set and rest with the timer.",
        steps: [
          "Open a routine in “Profile” → “Routines” and tap “Train”.",
          "“Reps” and “Weight” come filled in with your last set, the one from last time or the routine's target. Change them if needed and tap “Set done”.",
          "Logging a set starts the exercise's “Rest”, with the timer's cues; you can tap “Skip rest”.",
          "You'll see “Last time” and your “Record”; beat it and “New record!” shows. If you reached the top reps last time, it suggests more weight.",
          "Move with “Previous exercise” and “Next exercise”; “Undo last set” removes the last one you logged.",
          "Tap “Finish” and confirm: the session is saved in “History”. If the app closes midway, it offers to “Resume” or “Discard” it when you come back, and the rest goes on where it should be.",
        ],
        example: "Bench press: you type 8 and 60 kg, tap “Set done” and the 90 s rest starts.",
      },
      nextWeight: {
        title: "Going up in weight",
        summary:
          "When you reached the top reps last time, the app suggests more weight. Nothing changes unless you tap it.",
        steps: [
          "While training, before an exercise's first set, the app looks at what you did last time. Only the heaviest sets count, so lighter warm-up sets don't matter.",
          "If all of them reached the top of the reps the routine has today (10 in 8 - 10), it suggests more weight. In a superset or a circuit there must also be as many as its rounds.",
          "Tap the suggestion to fill in the new weight and the lowest reps of the range. You can still change them, and nothing is logged until “Set done”.",
          "The weight step is 2.5 kg, or 5 lb for weights in lb. To change it for an exercise, tap the ✎ beside it in the suggestion, or the exercise's dumbbell in “Profile” → “My exercises”.",
          "Type how much to “Go up by”, up to 100 and with one decimal at most, choose kg or lb and tap “Save”: it applies to every routine with that exercise name. “Use the default” undoes it.",
          "A weight step in kg is not converted to lb, nor the other way round: with weights in the other unit, the default is used.",
        ],
        example:
          "Bench press, 8 - 10: last time you did 3 sets of 10 at 60 kg, so it suggests 8 at 62.5 kg.",
      },
      history: {
        title: "History and calendar",
        summary:
          "Every timer and routine you finish is saved in “History”, with your streak of weeks in a row.",
        steps: [
          "Open “History”. “Sessions” lists every finished workout, newest first.",
          "Tap a session to see when it was, how long it took and, for a routine, each set with its reps and weight.",
          "In a routine session, “Edit” fixes what you logged wrong: sets, weights, exercises, date and duration.",
          "To delete a session, tap its × and confirm with “Delete”.",
          "“Calendar” shows the month with the days you trained, routines and timers marked apart; tap a day to see its sessions.",
          "The streak counts the weeks in a row, Monday to Sunday, with at least one session.",
        ],
        example: "Trained this week and the week before? You'll see “2 weeks in a row”.",
      },
      progress: {
        title: "Progress and records",
        summary:
          "See how many sets each muscle got each week, how the weight, the estimated 1RM and the volume of each exercise go up, and your personal records, from the routines you train.",
        steps: [
          "In “History”, tap “Progress”. It all comes from your last 100 sessions; if you edit a session, it is recalculated.",
          "“Muscles by week” adds up the sets each muscle got from Monday to Sunday, beside those of the week before; a secondary muscle counts half a set. ‹ and › change the week. Tap a muscle to see its exercises.",
          "Choose the “Exercise” and what the chart shows. “Weight” is the heaviest set of each routine session. With a single session it tells you the value and its day; from the second one on you see the chart.",
          "“Estimated 1RM” is the most you could lift once, worked out from the weight and reps of your best set of the session: it is an estimate.",
          "“Volume” adds up weight × reps of every set of the session, warm-up sets included: 3 sets of 10 at 60 kg are 1800 kg.",
          "“Personal records” shows, for each exercise, “Heaviest”, “Estimated 1RM” and “Most reps” (in sets without weight). While you train, each exercise shows its “Record” and celebrates when you beat it.",
        ],
        example:
          "Bench press: 60 kg on 3 March and 70 kg on 2 April; the chart goes up and below it says “Last: 70 kg”.",
      },
      plates: {
        title: "Plate calculator",
        summary: "Tells you which plates go on each side of the bar to reach a total weight.",
        steps: [
          "Go to “Profile” → “Plate calculator”.",
          "Choose kg or lb and type the “Total weight”.",
          "In “Bar”, choose yours: 20, 15 or 10 kg (45, 35 or 25 lb).",
          "In “Plates you have”, unmark the ones you don't have. The bar and the plates are kept on this device.",
          "You'll see “Per side” and a drawing of the loaded bar. If the weight can't be made exactly, it shows the nearest below and above. Collars are not counted.",
          "While training, the “Plates” button next to the weight opens the calculator, and “Use” with the weight you pick puts it in the set.",
        ],
        example: "100 kg with a 20 kg bar: “Per side: 25 + 15”.",
      },
      body: {
        title: "My body",
        summary: "Log your weight and measurements, and see how they change over time.",
        steps: [
          "Go to “Profile” → “My body” and choose your “Units”: “kg/cm” or “lb/in”.",
          "In “New entry”, choose the “Date” (today or an earlier day) and type the values you want: “Weight”, “Waist”, “Chest”, “Hips”, “Arm” or “Thigh”.",
          "Tap “Save”. There is one entry per day: saving the same day again replaces it.",
          "In “Entries” you can edit or delete each one.",
          "In “Over time”, choose the “Measure” and the “Period”: “30 d”, “90 d” or “All”.",
          "Your entries are kept in your account, work offline and are included in “Export my data”.",
        ],
        example:
          "Every Monday you log your weight, like 80.5 kg; in “Over time”, with “90 d”, you see how it changed in three months.",
      },
      contacts: {
        title: "Contacts and sharing",
        summary: "Add people by email or with a QR code and send them a copy of your routines.",
        steps: [
          "In “Profile”, turn on “Let people find me by email”: whoever types your exact email will see your Google name and photo.",
          "In “Profile” → “Contacts”, type the “Contact's email” and tap “Add”. That person must have the same option on. You can have up to 50 contacts.",
          "Or show them “My contact QR”: they scan it with their phone's camera and tap “Add contact”. The code contains your email. “Share SporTime” shows another QR, to open the app.",
          "To share a routine, open it, tap “Share”, choose who gets a copy, tap “Continue” and then “Send”. You need a connection.",
          "Routines sent to you show up by themselves in “Routines”, marked “New”.",
          "From a received routine you can block whoever sent it; unblock them in “Contacts” → “Blocked”.",
        ],
        example:
          "You add ana@example.com, share your Push routine with her, and she gets her own copy, with your Google name, photo and email.",
      },
      data: {
        title: "Your data",
        summary:
          "Export your history, use the app offline, install it and decide what happens to your account.",
        steps: [
          "“Export my data”, in “Profile”, downloads your history: “Download CSV” for a spreadsheet or “Download JSON” with every detail. You need a connection.",
          "After the first visit, the app opens and times workouts offline. What you save offline is sent when the connection returns.",
          "If “Install app” shows in “Profile”, tap it to install the app; on iPhone it explains the steps.",
          "“Sign out” first sends what is pending; if something can't be sent, it warns you and you can choose “Stay”. Then it erases your account's copy from this device.",
          "“Delete account” permanently deletes your account and your data: saved workouts, routines, sessions, measurements, the muscles you set for an exercise, the weight step you choose for an exercise and contacts. It asks first: “Delete my account” deletes it and “Keep my account” cancels. It cannot be undone.",
          "Routines you shared stay with the people who got them. “Privacy” explains what we keep and where.",
        ],
        example:
          "You download the CSV and open it in a spreadsheet: one row per set, with the date, exercise, reps and weight.",
      },
      feedback: {
        title: "Feedback",
        summary: "Write to us about a problem or an idea, by email.",
        steps: [
          "Go to “Profile” → “Settings”, or to the end of “How to use”, and tap “Send feedback”.",
          "Tap “Open email” and write above the details already filled in: the app's version, your browser and system, your screen, your language and whether the app is installed. You can delete those details. Nothing about your account or your workouts is added.",
          "Send it from your email app: we get it from your address, so we can answer you.",
          "If no email opens, tap “Copy” to take our address and the details to wherever you read your email.",
        ],
        example:
          "The voice doesn't count down on your phone: you tap “Send feedback”, write what happened and send it.",
      },
      language: {
        title: "Language",
        summary: "The app speaks English and Spanish, and starts in your browser's language.",
        steps: [
          "Go to “Profile”.",
          "In “Language”, tap EN for English or ES for Spanish.",
          "The change is immediate and is kept on this device.",
        ],
        example:
          "If your browser is in Spanish, tap EN in “Language” and the whole app switches to English.",
      },
      supersets: {
        title: "Supersets and circuits",
        summary:
          "2 exercises in a row with no rest make a superset, and 3 to 15 a circuit; you rest after each round.",
        steps: [
          "In the routine editor, use ↑ and ↓ to put the exercises next to each other in their stage.",
          "Tap “Group with next” on the first one: 2 exercises make a superset (A1, A2); group more for a circuit of 3 to 15.",
          "Choose the “Rounds” (1 to 20) and the “Rest after each round”.",
          "When training, you go from A1 to A2 (and on to A3 in a circuit) with no rest; the group's rest starts after each round, and after the last round you move on to the next exercise.",
          "To undo it, tap “Ungroup”.",
        ],
        example: "Bench press + Row, 4 rounds, 90 s: bench press → row → 90 s rest, 4 times.",
      },
      muscleMap: {
        title: "Muscle map",
        summary: "Shows the muscles this session worked: the more sets, the stronger the red.",
        steps: [
          "Each set counts 1 for the exercise's primary muscles; secondary muscles count half a set.",
          "A muscle with no red was not worked; the strongest red is the one with the most sets in the session.",
          "Tap a muscle to see which exercises worked it, how many sets and whether it was primary or secondary.",
          "The muscles are guessed from each exercise's name, unless you set them. “No muscles assigned” lists the exercises whose name the app did not recognise.",
          "To correct an exercise, tap the ✎ next to it, there or among a muscle's exercises. “Review this session's muscles” lists them all, each with its ✎.",
          "Mark each muscle as “Primary”, “Secondary” or “No” and tap “Save”: it applies to every session with that exercise name. “Use what the app detected” undoes it.",
        ],
        example:
          "Bench press, 4 sets: chest 4 sets (primary); triceps and shoulders 2 each (secondary).",
      },
      myExercises: {
        title: "My exercises",
        summary:
          "Brings together the exercises in your routines and your whole history, with each one's muscles, to correct them.",
        steps: [
          "Go to “Profile” → “My exercises”. You need a connection to see the ones from your whole history.",
          "Each exercise shows its muscles and where they come from: “automatic” if the app guessed them, “yours” if you set them. If you chose its weight step, you see it too; the dumbbell changes it.",
          "Turn on “Only the ones not recognised” to see those the app does not recognise and you have not corrected yet.",
          "Tap an exercise's ✎, mark each muscle as “Primary”, “Secondary” or “No” and tap “Save”: it applies to every session with that name, past and future.",
          "Names that differ only in capitals, accents or symbols are the same exercise: you see the one you used last.",
          "In the routine editor, each exercise's muscles and its ✎ are under its name.",
        ],
        example:
          "The app does not recognise Juggling: you tap its ✎, mark Forearms as “Primary”, and from then on it counts in the muscle map.",
      },
    },
    open: (titles) => `Help: ${names.format(titles)}`,
    title: "Help",
    exampleLabel: "Example:",
    close: "Close",
    dismissTip: "Dismiss tip",
    whatsNew: "What's new",
    whatsNewIntro: "New in SporTime since you last used it.",
    howItWorks: "How it works",
    howItWorksOf: (title) => `How it works: ${title}`,
    guide: "How to use",
    guideIntro: "Tap a topic to see how it works, step by step.",
    tour: {
      title: "Welcome tour",
      step: (current, total) => `Step ${current} of ${total}`,
      welcome: "Welcome to SporTime",
      welcomeText: "Time your workouts, plan your routines and see your progress, all in one app.",
      back: "Back",
      next: "Next",
      createRoutine: "Create my first routine",
      goToApp: "Go to the app",
    },
    tips: {
      supersets: "Want to do exercises back to back? Use “Group with next” to make a superset.",
      muscleMap: "Tap a muscle to see which exercises worked it.",
    },
  },
};
