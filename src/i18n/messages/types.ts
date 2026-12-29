import type { BodyMeasure } from "../../body/domain/bodyEntry";
import type { ChartRange } from "../../body/domain/chart";
import type { UnitSystem } from "../../body/domain/units";
import type { ContactRefusal } from "../../contacts/domain/contact";
import type { DeliveryOutcome } from "../../sharing/application/ports";
import type { ShareProblem } from "../../sharing/domain/sharedCopy";
import type { HelpTopic, TipTopic } from "../../help/domain/helpTopic";
import type { ExportColumn } from "../../history/domain/export";
import type { MuscleRole } from "../../history/domain/muscles/muscleLoad";
import type { MuscleGroupId } from "../../history/domain/muscles/muscleGroups";
import type { ProgressMeasure } from "../../history/domain/exerciseProgress";
import type { RecordKind } from "../../history/domain/records";
import type { GroupError } from "../../routines/domain/groups";
import type { SoundSwitch } from "../../timer/domain/soundSettings";
import type { PhaseKind } from "../../workouts/domain/timeline";
import type { FieldId, WorkoutMode } from "../../workouts/domain/workout";

/** One feature's help (feature-help D1): what the "?" dialog, the guide and What's new show. */
export interface HelpTopicMessages {
  title: string;
  /** One line: what the feature is. */
  summary: string;
  /** Short steps, shown as a numbered list. */
  steps: readonly string[];
  /** One line, after `exampleLabel`. */
  example: string;
}

/** The help catalogue (feature-help D1-D3): each text exists once, here. */
export interface HelpMessages {
  topics: Record<HelpTopic, HelpTopicMessages>;
  /** The "?" button's accessible name, from its topics' titles, one or more (D2, D8). */
  open(titles: readonly string[]): string;
  /** The title of a help with several topics (D8). */
  title: string;
  exampleLabel: string;
  close: string;
  /** The accessible name of a tip's × (D3). */
  dismissTip: string;
  /** The one-line tip shown in context, for the topics that have one (D3). */
  tips: Record<TipTopic, string>;
  /** What's new (D4): the one-time sheet's title, and Profile's entry and its screen's title. */
  whatsNew: string;
  /** One line under the sheet's title. */
  whatsNewIntro: string;
  /** The button that opens a What's new entry's help (D4). */
  howItWorks: string;
  /** Its accessible name, from the entry's topic title. */
  howItWorksOf(title: string): string;
  /** The guide (D5): Profile's entry and its screen's title. */
  guide: string;
  /** One line under the guide's title. */
  guideIntro: string;
  /** What the welcome tour does not take from the topics above, or from the app's Skip. */
  tour: WelcomeTourMessages;
}

/** The welcome tour's own texts (welcome-tour D2, D6): its first step and its buttons. */
export interface WelcomeTourMessages {
  /** Profile's entry, which shows it again (D7). */
  title: string;
  /** Which step it is, like "Step 2 of 4" (D8). */
  step(current: number, total: number): string;
  /** The first step's title. */
  welcome: string;
  /** What the app is, in a sentence. */
  welcomeText: string;
  back: string;
  next: string;
  createRoutine: string;
  goToApp: string;
}

export interface MarkMessages {
  action: string;
  count(total: number): string;
}

/** Sending feedback by email (feedback S1-S5). */
export interface FeedbackMessages {
  heading: string;
  intro: string;
  /** The button in Settings and How to use, and the title of what it opens. */
  send: string;
  explanation: string;
  openEmail: string;
  /** Before what can be copied, for where there is no email app. */
  otherwise: string;
  subject: string;
  /** The names of the details, before a colon. */
  version: string;
  browser: string;
  screen: string;
  language: string;
  installed: string;
  yes: string;
  no: string;
}

export interface Messages {
  feedback: FeedbackMessages;
  tagline: string;
  language: string;
  modes: Record<WorkoutMode, { label: string; description: string }>;
  fields: Record<FieldId, string>;
  phases: Record<PhaseKind, string>;
  increase(field: string): string;
  decrease(field: string): string;
  roundNames: string;
  roundNamesHint: string;
  roundNameLabel(round: number): string;
  start: string;
  noLimit: string;
  paused: string;
  round(current: number, total: number): string;
  set(current: number, total: number): string;
  next(phase: string): string;
  pause: string;
  resume: string;
  exit: string;
  skip: string;
  finish: string;
  /** The gym mode of a running timer or rest (gym-mode S2, S7, S8): near black, big and locked. */
  gymMode: {
    /** The button that turns it on, for the next timers and rests too. */
    enter: string;
    /** Turns it off for them too; shown, as `lock`, once unlocked. */
    turnOff: string;
    lock: string;
    /** On the locked screen, and the name of its button for the keyboard and screen readers. */
    unlock: string;
    /** In its place while it is held. */
    holding: string;
    /** Describes that button (D8): a screen reader has nothing to hold. */
    unlockNote: string;
  };
  lapMark: MarkMessages;
  roundMark: MarkMessages;
  done: string;
  workoutComplete: string;
  totalTime: string;
  setResult(set: number, time: string): string;
  goAgain: string;
  newWorkout: string;
  signInHeadline: string;
  continueWithGoogle: string;
  signingIn: string;
  signInDataNote: string;
  signInErrorNetwork: string;
  signInErrorUnknown: string;
  signOut: string;
  signingOut: string;
  signOutFailed: string;
  /** Another tab of the account is signing out, which blocks this one meanwhile. */
  signingOutElsewhere: string;
  /** A change made here waited for that sign-out, which ended the session, so it was not saved. */
  lostChangeSignedOutElsewhere: string;
  /** Another tab of the account is deleting it, which blocks this one meanwhile. */
  deletingAccountElsewhere: string;
  /** A change made here waited for that deletion, which removed the account, so it was not saved. */
  lostChangeAccountDeletedElsewhere: string;
  /** The warning before signing out with changes that could not be sent. */
  unsentChanges: string;
  unsentChangesWarning: string;
  stay: string;
  signOutAnyway: string;
  savedWorkouts: string;
  workoutName: string;
  saveWorkout: string;
  noSavedWorkouts: string;
  deleteWorkout(name: string): string;
  editWorkout(name: string): string;
  editingWorkout(name: string): string;
  saveChanges: string;
  confirmDeleteWorkout(name: string): string;
  confirmDelete: string;
  cancel: string;
  cannotBeUndone: string;
  deleteSession(when: string): string;
  routineSessionSummary(exercises: number, sets: number): string;
  /** The weekly streak under the History title (T4, S5), only when it is at least 1. */
  weeklyStreak(weeks: number): string;
  /**
   * The weekly streak when older weeks could not be counted (offline, a failed count, or more
   * than five years past the loaded sessions): at least `weeks` (T13, S15).
   */
  weeklyStreakAtLeast(weeks: number): string;
  /**
   * When the history holds more sessions than were loaded (T13, S15): under the progress chart,
   * the personal records and the calendar (calendar S4, D5). Named for its first user.
   */
  progressWindow(sessions: number): string;
  /** The weight progress of one exercise (T4, S4). */
  progress: string;
  /** The History switch between its sessions and its progress (personal records T5, S5). */
  historyView: string;
  sessions: string;
  /** The History view of the trained days, month by month (calendar T2, S1). */
  calendar: string;
  previousMonth: string;
  nextMonth: string;
  /**
   * A trained day's accessible name in the calendar (S2, D3): `date` already written like
   * "December 9", then how many routines and timers, leaving out a kind with none.
   */
  calendarDay(date: string, routines: number, timers: number): string;
  /** Titles the sessions of the day chosen in the calendar (calendar T3, S3); `date` like "December 9". */
  sessionsOn(date: string): string;
  /** The Progress view of History with nothing to chart or list yet (S5). */
  progressEmpty: string;
  progressExercise: string;
  /**
   * The chart's accessible name; `name` arrives isolated, `from` and `to` already written like
   * "50 kg". With one session only `to` is said.
   */
  progressSummary(name: string, from: string, to: string, sessions: number): string;
  /**
   * The switch of what the Progress chart shows (progress-over-time S2, D6), named apart from
   * `historyView`, which is on the same screen.
   */
  chartView: string;
  progressMeasures: Record<ProgressMeasure, string>;
  /**
   * The `name` of `progressSummary` when the chart shows another measure than the weight, like
   * "Bench press, volume" (progress-over-time D7).
   */
  progressCharted: Record<Exclude<ProgressMeasure, "weight">, (name: string) => string>;
  /**
   * `firstRecord` for the other measures (progress-over-time D5): `measure` from
   * `progressMeasures`, `value` already written like "1800 kg". The weight may have more sessions,
   * so it does not say it is the first.
   */
  onlyMeasured(measure: string, value: string, day: string): string;
  /** Why the chart has nothing to show for a measure of an exercise (progress-over-time D5). */
  progressMissing: Record<Exclude<ProgressMeasure, "weight">, string>;
  /** The newest value of the chart, already written like "65 kg". */
  lastValue(weight: string): string;
  /** Instead of a chart when the exercise was trained with a weight in one session only. */
  firstRecord(weight: string, day: string): string;
  confirmDeleteSession: string;
  deleteSessionFailed: string;
  saveFailed: string;
  sessionSaveFailed: string;
  loadWorkoutsFailed: string;
  /** Why the account's data store refused a save, delete or load. */
  failureNotFound: string;
  /** An edit that waited on this device found the item changed on another one, or in another tab. */
  failureChanged: string;
  failureDenied: string;
  failureSessionEnded: string;
  failureOffline: string;
  failureBusy: string;
  history: string;
  /** The bottom tab bar and its tabs. */
  sections: string;
  tabTimer: string;
  tabSaved: string;
  profile: string;
  /** Installing the app on the device. */
  installTitle: string;
  installOffer: string;
  installIosSteps: string;
  install: string;
  notNow: string;
  installApp: string;
  historyEmpty: string;
  loadHistoryFailed: string;
  back: string;
  loading: string;
  /** Shows the next page of a long list: saved workouts, routines (T38). */
  showMore: string;
  settings: string;
  soundSettings: string;
  soundOptions: Record<SoundSwitch, string>;
  /** Labels the volume slider in the sound settings. */
  soundVolume: string;
  voiceNote: string;
  voiceUnavailable: string;
  spokenTenSecondsLeft: string;
  spokenHalfway: string;
  spokenFinish: string;
  privacy: string;
  privacySections: readonly { heading: string; body: string }[];
  privacyContactHeading: string;
  /** Shown before the contact email, which is not translated. */
  privacyContactBody: string;
  /** Downloading the session history (data export T3, S5, D7): the Profile item and its page. */
  exportData: string;
  exportIntro: string;
  /** How to open the comma-separated CSV in Excel, which a double click splits on `;` in Spanish. */
  exportExcelHint: string;
  downloadCsv: string;
  downloadJson: string;
  /** While every session is read from the server. */
  exporting: string;
  exportedSessions(sessions: number): string;
  exportNothing: string;
  /** The body log in the export (body log T4, S9, D7), shown only with a body log. */
  exportBodyHint: string;
  downloadBodyCsv: string;
  /** While every body entry is read from the server. */
  exportingBody: string;
  exportedBodyEntries(entries: number): string;
  /** The JSON with a body log: its sessions and body entries. */
  exportedAll(sessions: number, entries: number): string;
  exportBodyNothing: string;
  /** The JSON with a body log, when neither has anything. */
  exportAllNothing: string;
  /** When reading the body log fails for a reason nothing more specific explains. */
  exportBodyFailed: string;
  /** The plate calculator (plate calculator T2, S1-S4, S8, D4, D5): the Profile item and its page. */
  plateCalculator: string;
  /** The target weight field; the unit is chosen next to it. */
  plateTarget: string;
  plateBar: string;
  plateOptions: string;
  /** Why the last marked plate cannot be unmarked. */
  lastPlateNote: string;
  /** `plates` already written like "25 + 15". */
  perSide(plates: string): string;
  perSideNone: string;
  plateNotExact: string;
  /** `weight` already written like "60 kg". */
  nearestBelow(weight: string): string;
  nearestAbove(weight: string): string;
  /** `bar` already written like "20 kg". */
  plateBelowBar(bar: string): string;
  /** The drawing's text alternative; `total` like "100 kg", `plates` like "25 + 15". */
  plateDrawing(total: string, plates: string): string;
  plateDrawingBarOnly(total: string): string;
  /** Fills the set with a load (T3); `weight` like "60 kg". */
  applyLoad(weight: string): string;
  /** The button beside a set's weight that opens the plate calculator (T3). */
  plates: string;
  /** Its accessible name and the dialog's title; `exercise` already isolated or numbered. */
  platesForSet(set: number, exercise: string): string;
  /** The bar the dialog uses; `bar` like "20 kg". */
  plateBarUsed(bar: string): string;
  /** When the read fails for a reason nothing more specific explains. */
  exportFailed: string;
  /** The CSV's column headers and type words, in the app's language (S6, D2). */
  exportColumns: Record<ExportColumn, string>;
  exportRoutine: string;
  exportTimer: string;
  shareApp: string;
  shareAppHint: string;
  /** The QR code's accessible name, with the text it holds. */
  qrCodeOf: (value: string) => string;
  shareContact: string;
  shareContactHint: string;
  /** Shown instead of the contact QR while people cannot find the account by email. */
  shareContactNeedsListing: string;
  shareContactLetFind: string;
  /** Shown on the copy buttons under the QR codes, after the text they copy (S9). */
  copy: string;
  copied: string;
  /** When the browser refuses to copy: no clipboard, permission refused or an insecure page. */
  copyFailed: string;
  /** When the code of a screen loaded only when opened, such as a QR screen, fails to load (S10). */
  screenLoadFailed: string;
  /** The heading of the screen a contact QR opens, to add the person it stands for. */
  addFromQr: string;
  addFromQrFinding: string;
  addFromQrConfirm: string;
  deleteAccount: string;
  deleteAccountWarning: string;
  deleteAccountConfirmNote: string;
  confirmDeleteAccount: string;
  deletingAccount: string;
  keepAccount: string;
  deleteAccountErrorNetwork: string;
  deleteAccountErrorUnknown: string;
  deleteAccountErrorWrongAccount: string;
  deleteAccountErrorUnfinished: string;
  deleteAccountErrorSessionEnded: string;
  /** The deletion never started, because a change in another tab was still being saved. */
  deleteAccountErrorChangeInAnotherTab: string;
  accountLoadFailed: string;
  tryAgain: string;
  /** The Routines section of Profile, and its editor. */
  routines: string;
  newRoutine: string;
  editRoutineTitle: string;
  noRoutines: string;
  loadRoutinesFailed: string;
  routineNotFound: string;
  deleteRoutineFailed: string;
  stageCount(total: number): string;
  editRoutine(name: string): string;
  deleteRoutine(name: string): string;
  /**
   * Marks a routine received from a contact (S12). `name` and `email` arrive isolated; `name` is
   * null when the sender has none, and then only the email is said.
   */
  receivedFrom(name: string | null, email: string): string;
  edit: string;
  noStagesYet: string;
  exerciseColumn: string;
  confirmDeleteRoutine(name: string): string;
  routineName: string;
  routineNotes: string;
  saveRoutine: string;
  /** How a stage without a name is shown, by its position. */
  stageNumber(position: number): string;
  stageName: string;
  stageNotes: string;
  addStage: string;
  removeStage(stage: string): string;
  exerciseNumber(position: number): string;
  exerciseName: string;
  reps: string;
  /** The reps column header on a phone too narrow for `reps`. */
  repsShort: string;
  restTime: string;
  weight: string;
  weightUnit: string;
  exerciseNotes: string;
  addExercise: string;
  removeExercise(position: number): string;
  invalidReps: string;
  invalidRest: string;
  invalidWeight: string;
  /** An exercise's optional https link. */
  exerciseLink: string;
  invalidLink: string;
  /** A link to localhost, an IP address or a local network name, refused like any unsafe one. */
  localLink: string;
  /** Its accessible name, by the link's site, when the exercise has no name. */
  viewLinkTo(host: string): string;
  /** Its accessible name when the exercise has a name. */
  viewExerciseLink(host: string, exercise: string): string;
  /**
   * Moving an exercise one place within its stage (routine groups S8). `exercise` is its isolated
   * name, or `exerciseNumber` when it has none.
   */
  moveExerciseUp(exercise: string): string;
  moveExerciseDown(exercise: string): string;
  /** Said after a move that changed the exercise's place. */
  exerciseMoved(exercise: string, position: number, total: number): string;
  /** Said after a move that put the exercise in a group, or took it out of one, in place. */
  exerciseJoinedGroup(exercise: string, group: string): string;
  exerciseLeftGroup(exercise: string, group: string): string;
  /** The visible text of the button that groups an exercise with the next one (S1, S2). */
  groupWithNext: string;
  /** Its accessible name: starts with `groupWithNext`, then the exercise. */
  groupWithNextNamed(exercise: string): string;
  /** A group by its size, a superset of 2 or a circuit of 3 or more, and its letter in the stage. */
  groupTitle(size: number, letter: string): string;
  groupRounds: string;
  /** The group's rest, taken after each round (S4). */
  groupRest: string;
  ungroup: string;
  /** Its accessible name: starts with `ungroup`, then the group's title. */
  ungroupNamed(group: string): string;
  /** Next to an exercise's own rest inside a group, which training does not use (D2). */
  restNotUsedInGroup: string;
  /** Why a group cannot be kept, by the domain's GroupError. */
  groupErrors: Record<GroupError, string>;
  /** A group's header row in the routine's view: its title, rounds and rest (formatted). */
  groupSummary(group: string, rounds: number, rest: string): string;
  /** The Profile switch that lists the user in the directory, found by exact email. */
  findByEmail: string;
  /** What turning it on shows, and to whom. */
  findByEmailHint: string;
  /** Shown above that hint on the Contacts screen: turning it on lets others add you. */
  findByEmailContactsHint: string;
  findByEmailChangeFailed: string;
  findByEmailLoadFailed: string;
  /** The Contacts section of Profile: people found by the exact email they let others use. */
  contacts: string;
  /** The Profile menu item with how many contacts there are, such as "Contacts · 3". */
  contactsMenuItem(total: number): string;
  /** Its accessible name, starting with `contacts`, with the count in words. */
  contactsMenuLabel(total: number): string;
  /** What there is to do with no contacts yet, naming the switch they must turn on. */
  noContacts: string;
  /** How many contacts are kept, out of the most allowed. */
  contactCount(total: number, max: number): string;
  /** The email field's label. */
  contactEmail: string;
  addContact: string;
  addingContact: string;
  contactAdded: string;
  /** Why someone cannot be added, by refusal; `notListed` names the switch `findByEmail`. */
  contactRefusals: Record<ContactRefusal, string>;
  /** Adding failed for a reason none of the refusals explains. */
  addContactFailed: string;
  loadContactsFailed: string;
  removeContactFailed: string;
  /**
   * The server refused a contact added on this device; `name` arrives isolated, and
   * `stillListed` says whether this device still shows them.
   */
  contactNotSaved(name: string, stillListed: boolean): string;
  /** `name` arrives isolated, so its direction cannot reorder the words around it. */
  removeContact(name: string): string;
  confirmRemoveContact(name: string): string;
  removeContactNote: string;
  confirmRemoveContactAction: string;
  /** Sending a copy of a routine to contacts (S12): the button in the routine's view. */
  share: string;
  /** Its accessible name. */
  shareRoutine(name: string): string;
  /** The screen where the recipients are picked. */
  shareTitle: string;
  shareChooseContacts: string;
  /** With no contacts yet, pointing to Contacts. */
  shareNoContacts: string;
  shareOpenContacts: string;
  shareContinue: string;
  /** `routine` and every name arrive isolated; the names are joined as a list. */
  confirmShare(routine: string, names: readonly string[]): string;
  /** What the recipients get, and what they see of the sender. */
  shareNote: string;
  shareSend: string;
  shareSending: string;
  shareNeedsConnection: string;
  /** The copy could not be prepared, for a reason none of the others explains. */
  shareFailed: string;
  /** Before the list of what keeps the routine from being shared. */
  shareCannotSend: string;
  /** What to fix before sending; an exercise's name arrives isolated. */
  shareProblem(problem: ShareProblem): string;
  shareResults: string;
  /** What became of one recipient's copy; `failed` is followed by its reason when known. */
  shareOutcomes: Record<DeliveryOutcome, string>;
  shareDone: string;
  /** The mark on a received routine not seen before in the list (T27, S7). */
  newRoutineMark: string;
  /** The Profile menu item with how many received routines are new, such as "Routines · 2 new". */
  routinesMenuItem(newCount: number): string;
  /** Its accessible name, starting with `routines`, with the count in words. */
  routinesMenuLabel(newCount: number): string;
  /**
   * Blocking the sender of a received routine (T27, S7). `name` and `email` arrive isolated;
   * `name` is null when the sender has none, and then only the email is said.
   */
  blockSender(name: string | null, email: string): string;
  confirmBlockSender(name: string | null, email: string): string;
  /** What blocking does: no more routines from them, and the received ones stay. */
  blockSenderNote: string;
  blockAction: string;
  /** Said on a received routine whose sender is blocked; arguments as for `blockSender`. */
  senderBlocked(name: string | null, email: string): string;
  blockFailed: string;
  /** The blocked list, reached from Contacts. */
  blocked: string;
  noBlocked: string;
  unblock: string;
  /** The accessible name of Unblock for one person; `name` arrives isolated. */
  unblockSender(name: string): string;
  unblockFailed: string;
  loadBlockedFailed: string;
  /** The list of copies a contact sent that could not be opened (T29 W5), in Routines. */
  unopenedRoutines: string;
  /**
   * One such copy, by its sender; arguments as for `blockSender` (isolated, `name` null when the
   * sender has none).
   */
  unopenedRoutine(name: string | null, email: string): string;
  /** The accessible name of its Delete button; arguments as for `unopenedRoutine`. */
  deleteUnopenedRoutine(name: string | null, email: string): string;
  /** The visible text of the button that blocks its sender. */
  blockSenderAction: string;
  /** Training a routine (T2, S1): the visible text of the button that starts it. */
  train: string;
  /** Its accessible name; `name` arrives isolated. */
  trainRoutine(name: string): string;
  /** Opens the editor on a copy of a routine, to save as a new one (T6, S8). */
  duplicate: string;
  duplicateRoutine(name: string): string;
  /** Ends the name of a routine's copy, like "Push (copy)". */
  copySuffix: string;
  /** Where the exercise being trained sits in the routine, such as "Exercise 2 of 5". */
  trainingExercise(current: number, total: number): string;
  setDone: string;
  /** The list of the sets done on the exercise being trained. */
  setsDone: string;
  /** One set done, `set` already written like "10 × 60 kg". */
  loggedSet(position: number, set: string): string;
  /** What was done on the exercise the last time (T3, S4), sets already written and joined. */
  lastTime(sets: string): string;
  /**
   * The exercise's records to beat (personal records S3), like "Record: 65 kg · est. 1RM 80 kg";
   * `records` already written and joined.
   */
  recordToBeat(records: string): string;
  /** The best estimated 1RM among the records to beat, `weight` already written like "80 kg". */
  recordOneRepMax(weight: string): string;
  /** The most reps among the records to beat, for an exercise without weight. */
  recordReps(reps: number): string;
  /**
   * Shown and said when a set done beats a record (personal records S4), like "New record!
   * Heaviest: 70 kg"; `records` already written with `beatenRecord` and joined.
   */
  newRecord(records: string): string;
  /** The name of each kind of record (S2). */
  recordKinds: Record<RecordKind, string>;
  /** One record beaten: `kind` from `recordKinds`, `value` already written like "70 kg" or "16". */
  beatenRecord(kind: string, value: string): string;
  /**
   * The title of the list of each exercise's records in History (personal records T3, S4); each
   * record is written with `recordKinds` and `beatenRecord`.
   */
  personalRecords: string;
  /**
   * Why more weight is suggested (next-weight S1, S4), like "You reached 10 reps at 60 kg. Try
   * 62.5 kg."; `from` and `to` already written like "60 kg". Short, to fit one line of a phone:
   * the last time's sets are shown right above.
   */
  nextWeight(reps: number, from: string, to: string): string;
  /**
   * The step the suggestion goes up by, already written like "2.5 kg" (next-weight D4, D8): the
   * user's own, the default one, or the default because the user's could not be read yet.
   */
  weightStepInUse(step: string, source: "own" | "default" | "unread"): string;
  /** The button that opens an exercise's step (D11), and that sheet's title; `name` isolated. */
  editWeightStep(name: string): string;
  weightStepOf(name: string): string;
  weightStepSheetNote: string;
  /**
   * The step that applies now with weights in a unit (D4), already written like "2.5 kg": the
   * user's `own` or the default one.
   */
  weightStepNow(unit: string, step: string, own: boolean): string;
  /** The same when the user's is in the other unit, so the default applies, and why. */
  weightStepOtherUnit(unit: string, step: string, own: string): string;
  /** The amount's field; the unit's is `weightUnit`. */
  weightStepAmount: string;
  invalidWeightStep(max: number): string;
  useDefaultWeightStep: string;
  /** While the user's steps are being read, or after they could not be: nothing can be saved. */
  weightStepsLoading: string;
  weightStepLoadFailed: string;
  weightStepsListLoadFailed: string;
  /** Known only from this device, with no step of the user's: what saving may do. */
  weightStepUnchecked: string;
  weightStepChangedMeanwhile: string;
  /** A change to an exercise's step that was refused; `name` isolated. Why follows apart. */
  weightStepUnsaved(name: string): string;
  /** The same for the exercises that are not in "My exercises". */
  weightStepsUnsavedUnlisted(count: number): string;
  dismissWeightStepUnsaved(name: string): string;
  dismissWeightStepsUnsavedOthers: string;
  /** The button that fills the set in with the suggestion, `set` like "8 × 62.5 kg". */
  useNextWeight(set: string): string;
  /** Said once it is filled in (next-weight D6); `set` like "8 × 62.5 kg". */
  nextWeightFilledIn(set: string): string;
  undoLastSet: string;
  previousExercise: string;
  nextExercise: string;
  /** Said once when the rest after a set starts, and when it ends by itself (S3). */
  resting: string;
  restOver: string;
  skipRest: string;
  finishTraining: string;
  /** Asked before leaving a training with sets done. */
  discardTraining: string;
  discardTrainingNote: string;
  discard: string;
  /** The reps of a set done are one whole number, not a range. */
  invalidSetReps: string;
  /** Why Set done is off once an exercise has the most sets kept (T10, S12). */
  setLimitReached(max: number): string;
  /**
   * Said when the exercise being trained changes (T10, S12), like "Exercise 2 of 5: Row"; `name`
   * arrives isolated, or as "Exercise 2" when it has none.
   */
  exerciseShown(current: number, total: number, name: string): string;
  /**
   * The group being trained and its round (routine-groups S5), like "Superset A · round 2 of 3";
   * `group` is groupTitle's.
   */
  groupRound(group: string, round: number, rounds: number): string;
  /**
   * Said when a set done moves on by itself (routine-groups S5), like "Next: Plank"; `name` arrives
   * isolated, or as "Exercise 2" when it has none.
   */
  nextUp(name: string): string;
  /** The same, to an exercise of a group, like "Next: A2 Row, round 1 of 3". */
  nextUpInGroup(name: string, round: number, rounds: number): string;
  /** Asked before finishing a training (T10, S12). */
  finishTrainingQuestion: string;
  finishTrainingNote: string;
  /** Said instead when no set was logged. */
  finishNothingSaved: string;
  /** Said instead when a set was typed but not logged; `set` already written like "10 × 60 kg". */
  finishUnloggedSet(set: string): string;
  logAndFinish: string;
  finishWithoutIt: string;
  /** Offered when the app starts with a training kept on the device (T11, S13); `name` isolated. */
  resumeTrainingOffer(name: string): string;
  /** Each kind of timer as "your …" names it, in the offers below (gym-mode S6). */
  timerNames: Record<WorkoutMode, string>;
  /**
   * Offered when the app starts with a timer kept on the device (gym-mode S10); `time` is the one
   * it has reached, like "03:12".
   */
  resumeTimerOffer(name: string, time: string): string;
  /** The same, for a timer that was paused. */
  resumePausedTimerOffer(name: string, time: string): string;
  /** Asked when it ended while the app was closed (S6); `date` only when that was not today. */
  timerEndedOffer(name: string, time: string, date?: string): string;
  dontSaveTimer: string;
  /** Asked before forgetting a timer that can still be resumed. */
  discardTimer: string;
  discardTimerNote: string;
  /** The body log (body log T3, S1-S7, D1-D6): the Profile item and its page. */
  myBody: string;
  /** The kg/cm | lb/in switch (D3): its group's name and each choice. */
  bodyUnits: string;
  bodyUnitOptions: Record<UnitSystem, string>;
  bodyMeasures: Record<BodyMeasure, string>;
  /** A measure's field, like "Weight (kg)". */
  bodyField(measure: string, unit: string): string;
  bodyDate: string;
  bodyNewEntry: string;
  /** Over the form while a listed entry is being edited; `day` like "Dec 10, 2026". */
  bodyEditing(day: string): string;
  bodySave: string;
  bodyInvalidValue: string;
  /** `min` and `max` already written with their unit, like "20 kg". */
  bodyOutOfRange(min: string, max: string): string;
  bodyDateInvalid: string;
  bodyDateFuture: string;
  bodyNoValue: string;
  bodySaved(day: string): string;
  /** Said instead when the day already had an entry, which the save replaced (S3). */
  bodyReplaced(day: string): string;
  bodySaveFailed: string;
  /** A day saved on an earlier visit that the server refused (T5c); `day` like "Dec 9, 2026". */
  bodyRefused(day: string): string;
  bodyRefusedDismiss: string;
  /** The dismiss button's accessible name, naming the day. */
  dismissBodyRefused(day: string): string;
  bodyRemoveFailed: string;
  bodyLoadFailed: string;
  /** The list of entries. */
  bodyEntries: string;
  bodyEmpty: string;
  editBodyEntry(day: string): string;
  deleteBodyEntry(day: string): string;
  confirmDeleteBodyEntry(day: string): string;
  /** The chart (S6): its title, the measure chosen, the range group and each range. */
  bodyChart: string;
  bodyMeasure: string;
  bodyPeriod: string;
  bodyRanges: Record<ChartRange, string>;
  /** The chart's text alternative; `from` and `to` written with their unit. */
  bodyChartSummary(measure: string, from: string, to: string, entries: number): string;
  /** Said instead of charting a lone value; `day` like "Dec 10". */
  bodyChartOne(value: string, day: string): string;
  /** Under the chart: the last value charted, with its unit, of any measure. */
  bodyChartLast(value: string): string;
  /** The measure has entries, none in the range chosen. */
  bodyChartNone: string;
  /**
   * A History session row's button that opens its detail (history-session-edit T3, S4): `name` is
   * a routine's name, which arrives isolated, or a timer's mode label, which arrives as is; `when`
   * as the row shows it.
   */
  openSession(name: string, when: string): string;
  /** The detail's mark for a session edited after it finished (S7). */
  sessionEdited: string;
  sessionWhen: string;
  sessionDuration: string;
  /** The title of the detail's table of exercises (S5). */
  sessionExercises: string;
  /** The title of a timer session's settings, shown read-only (D1). */
  timerSettings: string;
  /** The detail opened was deleted meanwhile (here or on another device). */
  sessionGone: string;
  /** The edit form (T4, S3): its title and fields. */
  editSession: string;
  sessionDate: string;
  sessionTime: string;
  durationMinutes: string;
  durationSeconds: string;
  setNumber(position: number): string;
  addSet: string;
  removeSet(set: number, exercise: number): string;
  exerciseNameTooLong(max: number): string;
  sessionNeedsSet: string;
  sessionNeedsExercise: string;
  sessionExerciseLimit(max: number): string;
  sessionDateInvalid: string;
  sessionTimeInvalid: string;
  sessionInFuture: string;
  sessionDurationInvalid: string;
  sessionDurationTooLong: string;
  /** Asked before saving the edit (S6). */
  confirmSaveSession: string;
  confirmSaveSessionMessage: string;
  sessionUpdated: string;
  sessionUpdateFailed: string;
  /**
   * In History, a save of a session's edit refused after its detail was left (T6, S6, S9): which
   * session, by its routine name, isolated, and `when` as its row shows it; why follows apart.
   */
  sessionUpdateFailedOf(name: string, when: string): string;
  /**
   * An edit of a workout, routine or session that in the end was not saved, told once its screen
   * was left or the app was opened again (durable-edits S4): `item` is its name before the edit,
   * isolated, or `sessionNamed`.
   */
  editUnmade(item: string, why: "changed" | "gone" | "refused"): string;
  editUnmadeDismiss: string;
  /** The dismiss button's accessible name, naming the item as the notice does. */
  dismissEditUnmade(item: string): string;
  /** A session in those texts: its routine's name, isolated, and when it finished. */
  sessionNamed(name: string, when: string): string;
  /** The session detail's muscle map (muscle-map T3; S2, S3, D3-D5): its title and each group. */
  musclesWorked: string;
  muscleGroups: Record<MuscleGroupId, string>;
  /** The captions of the body seen from the front and from the back. */
  muscleFront: string;
  muscleBack: string;
  /** The legend's ends, from the lightest red to the strongest (D3). */
  muscleLegendFewer: string;
  muscleLegendMore: string;
  muscleSecondaryHalf: string;
  /** A count of sets, `written` being `sets` in the language's numbers (it may be 1.5). */
  muscleSets(sets: number, written: string): string;
  /** Whether a muscle is an exercise's primary or secondary one (D5). */
  muscleRoles: Record<MuscleRole, string>;
  /** The panel of a muscle chosen that no exercise of the session worked. */
  muscleNotWorked: string;
  muscleClose: string;
  /** The text alternative to the map: the muscles worked as a list (D3). */
  musclesList: string;
  /** Before the names of the exercises with no muscles assigned (D4). */
  musclesUnassigned: string;
  /** The ✎ next to an exercise, which opens its muscles (muscle-map D11); `name` isolated. */
  editMuscles(name: string): string;
  /** The button below the map, and the dialog it opens: every exercise of the session. */
  musclesReview: string;
  /** Where an exercise's muscles come from: guessed by the app, set by the user, or nowhere. */
  musclesAutomatic: string;
  musclesYours: string;
  musclesNotRecognised: string;
  /** The title of an exercise's sheet; `name` isolated. */
  musclesOf(name: string): string;
  musclesSheetNote: string;
  /** Next to `muscleRoles` in the sheet: a muscle the exercise does not work. */
  muscleRoleNone: string;
  musclesSave: string;
  musclesUseDetected: string;
  /**
   * The sheet when the user's corrections are not known for sure (muscle-map D12): still being
   * read; not readable, with `tryAgain` below; or known only from this device's copy, which has
   * none for the exercise. The session's list says the first two at its top.
   */
  musclesLoading: string;
  musclesLoadFailed: string;
  musclesListLoadFailed: string;
  musclesUnchecked: string;
  /** A change that arrived from elsewhere while the sheet was being filled in (D12). */
  musclesChangedMeanwhile: string;
  /** Saving the sheet with no muscle marked (D8). */
  musclesNoneMarked: string;
  /** A change to an exercise's muscles that was refused; `name` isolated. Why follows apart. */
  musclesUnsaved(name: string): string;
  /** The same for exercises that are not in the session, whose names are not known. */
  musclesUnsavedOthers(count: number): string;
  musclesUnsavedDismiss: string;
  dismissMusclesUnsaved(name: string): string;
  dismissMusclesUnsavedOthers: string;
  /** "My exercises" (muscle-map D13): every exercise of the user's routines and whole history. */
  myExercises: string;
  myExercisesIntro: string;
  /** Goes after the intro: the button with a dumbbell (next-weight D11). */
  myExercisesSteps: string;
  /** Said while the list may lack some: still being read, or part of it could not be. */
  myExercisesReading: string;
  myExercisesHistoryFailed: string;
  myExercisesRoutinesFailed: string;
  myExercisesNone: string;
  /** The filter that leaves those with neither a guess nor a correction, and what it leaves. */
  onlyNotRecognised: string;
  notRecognisedCount(count: number): string;
  allRecognised: string;
  myExercisesCount(count: number): string;
  /** `musclesUnsavedOthers` for the exercises that are not in "My exercises". */
  musclesUnsavedUnlisted(count: number): string;
  /** The muscles worked in a week, first in the Progress view of History (weekly-muscles T1). */
  muscleWeek: {
    title: string;
    previous: string;
    next: string;
    /** The week that is not over yet; `dates` already written, like "Dec 21 – 27" (D6). */
    current(dates: string): string;
    /** In place of the body: a week without routine sessions, or whose exercises have no name. */
    empty: string;
    unnamed: string;
    /** The week may lack older sessions, as only the last `sessions` are loaded (D7). */
    partial(sessions: number): string;
    /** Why the muscles are not beside those of the week before (D7). */
    notCompared: string;
    /** Beside a muscle's sets, those of the week before, already written: not a difference (D4). */
    before(sets: string): string;
    /** The button under the most worked muscles: shows all `muscles` of the list, or fewer (D10). */
    showAll(muscles: number): string;
    showFewer: string;
    /** The muscles without sets, in this week or in both, as a list already written (D4). */
    unworked(muscles: string): string;
    unworkedEither(muscles: string): string;
    /** What a session's `musclesReview`, `muscleNotWorked` and `musclesUnsavedOthers` say, here. */
    review: string;
    notWorked: string;
    unsavedOthers(count: number): string;
  };
  /** Help for the features (feature-help T1). */
  help: HelpMessages;
}
