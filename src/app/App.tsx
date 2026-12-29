import { Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { OtherTabsStatus } from "../account/application/ports";
import { ProfileScreen } from "../account/ui/ProfileScreen";
import { useAccountDeletion } from "../account/ui/useAccountDeletion";
import screenStyles from "../account/ui/AccountScreens.module.css";
import { PrivacyScreen } from "../account/ui/PrivacyScreen";
import { SettingsScreen } from "../settings/ui/SettingsScreen";
import { GuideScreen } from "../help/ui/GuideScreen";
import { NewsScreen } from "../help/ui/NewsScreen";
import { WelcomeTour } from "../help/ui/WelcomeTour";
import { WhatsNew } from "../help/ui/WhatsNew";
import { useWelcomeTour } from "../help/ui/useWelcomeTour";
import type { PlateSettingsStore } from "../plates/application/ports";
import type { BodyLog, BodyUnitsStore } from "../body/application/ports";
import { PlateCalculatorScreen } from "../plates/ui/PlateCalculatorScreen";
import { BodyScreen } from "../body/ui/BodyScreen";
import type { HistoryLog, MuscleCorrections, WeightSteps } from "../history/application/ports";
import {
  recordFinishedSessions,
  recordKeptTimer,
} from "../history/application/recordFinishedSessions";
import { ExportScreen } from "../history/ui/ExportScreen";
import { HistoryScreen } from "../history/ui/HistoryScreen";
import { MyExercisesScreen } from "../history/ui/MyExercisesScreen";
import { useExerciseCorrections } from "../history/ui/muscleMap/useExerciseCorrections";
import { useWeightSteps } from "../history/ui/useWeightSteps";
import type { ContactStore } from "../contacts/application/ports";
import type { Contact } from "../contacts/domain/contact";
import { ContactsScreen } from "../contacts/ui/ContactsScreen";
import { useContactSaveFailures } from "../contacts/ui/useContactSaveFailures";
import type { DirectoryListing } from "../directory/application/ports";
import { FindByEmailSwitch } from "../directory/ui/FindByEmailSwitch";
import { useI18n } from "../i18n/ui/I18nProvider";
import type { RoutineLibrary, SeenRoutines } from "../routines/application/ports";
import type { Routine } from "../routines/domain/routine";
import {
  duplicateRoutine,
  exerciseNameSuggestions,
  type RoutineTemplate,
} from "../routines/domain/routineHelpers";
import { RoutineEditor } from "../routines/ui/RoutineEditor";
import { RoutineView } from "../routines/ui/RoutineView";
import { RoutinesScreen } from "../routines/ui/RoutinesScreen";
import { useNewRoutines } from "../routines/ui/useNewRoutines";
import type {
  BlockedSenders,
  InboxReceiving,
  RoutineSharing,
  UnopenedCopy,
} from "../sharing/application/ports";
import { blockedSenderOf, isBlocked, type BlockedSender } from "../sharing/domain/blockedSender";
import type { PendingAdd } from "../share/application/ports";
import { appAddress } from "../share/domain/appAddress";
import { AddContactScreen } from "../share/ui/AddContactScreen";
import { BlockedScreen } from "../sharing/ui/BlockedScreen";
import { ShareRoutineScreen } from "../sharing/ui/ShareRoutineScreen";
import type { SubscribeToList, SubscribeToNewest } from "../shared/application/liveList";
import type { UnmadeEdits } from "../shared/application/unmadeEdits";
import type { StoreFailureKind } from "../shared/domain/storeFailure";
import { downloadInBrowser, type DownloadFile } from "../shared/ui/downloadFile";
import { LazyLoadBoundary, retryableLazy } from "../shared/ui/LazyLoadBoundary";
import { reportStoreFailure, storeFailureMessage, whyUnmade } from "../shared/ui/storeFailure";
import { TapShield } from "../shared/ui/TapShield";
import { useLiveList } from "../shared/ui/useLiveList";
import { mayBeOlder, useNewestList } from "../shared/ui/useNewestList";
import type {
  Announcer,
  Clock,
  CuePlayer,
  GymModeStore,
  ScreenAwake,
  SoundSettingsStore,
  TimerInProgressStore,
  VoicePlayer,
} from "../timer/application/ports";
import { keepTimer, type TimerKeeper } from "../timer/application/keepTimer";
import { createTimerController, type TimerController } from "../timer/application/timerController";
import { finishKept, sessionToResume, type KeptTimer } from "../timer/domain/keptTimer";
import { createSession, type Session } from "../timer/domain/session";
import { parseGymMode } from "../timer/domain/gymMode";
import { parseSoundSettings } from "../timer/domain/soundSettings";
import { ResumeTimerOffer } from "../timer/ui/ResumeTimerOffer";
import { TimerScreen } from "../timer/ui/TimerScreen";
import { spokenPhrase } from "../timer/ui/spokenPhrase";
import { useKeptTimers } from "../timer/ui/useKeptTimers";
import type { RoutineSessionDraft } from "../history/domain/routineSession";
import type { TrainingInProgressStore } from "../training/application/ports";
import { restTimeline, startTraining, type Training } from "../training/domain/training";
import { ResumeTrainingOffer } from "../training/ui/ResumeTrainingOffer";
import { TrainingScreen } from "../training/ui/TrainingScreen";
import type { WorkoutLibrary } from "../workouts/application/ports";
import type { SavedWorkout } from "../workouts/domain/savedWorkout";
import { buildTimeline, type Timeline } from "../workouts/domain/timeline";
import {
  MODES,
  defaultConfig,
  sameConfig,
  sanitizeConfig,
  type WorkoutConfig,
  type WorkoutMode,
} from "../workouts/domain/workout";
import { InstallBanner } from "../install/ui/InstallBanner";
import { EditingNotice, SaveWorkoutForm, SavedWorkouts } from "../workouts/ui/SavedWorkouts";
import { WorkoutSetup } from "../workouts/ui/WorkoutSetup";
import { useHoldUpdates } from "../update/ui/UpdateProvider";
import styles from "./App.module.css";
import { TabBar, type Tab } from "./TabBar";
import { focusHeadingIfLost, focusIsLost, useHeadingFocus } from "../shared/ui/useHeadingFocus";

export interface TimerDependencies {
  clock: Clock;
  cues: CuePlayer;
  voice: VoicePlayer;
  soundStore: SoundSettingsStore;
  /** Remembers the gym mode on this device (gym-mode S7); without it, only for this visit. */
  gymModeStore?: GymModeStore;
  /** Where the plate calculator keeps the bar and plates on this device; without it, none is offered. */
  plateStore?: PlateSettingsStore;
  /** Where the body log keeps kg/cm or lb/in on this device (D3); without it, metric. */
  bodyUnitsStore?: BodyUnitsStore;
  screenAwake: ScreenAwake;
}

interface ActiveWorkout {
  mode: WorkoutMode;
  timeline: Timeline;
  controller: TimerController;
  /** Keeps it on the device while it goes on; none where nothing is kept. */
  keeper: TimerKeeper | undefined;
}

const initialConfigs = () =>
  Object.fromEntries(MODES.map(({ id }) => [id, defaultConfig(id)])) as Record<
    WorkoutMode,
    WorkoutConfig
  >;

interface AppProps {
  timer: TimerDependencies;
  workouts: WorkoutLibrary;
  history: HistoryLog;
  /** Body weight and measurements (T2, S8); without it, Profile offers no body log. */
  body?: BodyLog;
  /** The muscles the user set for their exercises (muscle-map D8, D9); without it, none can be set. */
  muscleCorrections?: MuscleCorrections;
  /** The weight step of each exercise (next-weight D4, D7); without it, only the default one. */
  weightSteps?: WeightSteps;
  /** Without it, Profile offers no Routines section. */
  routines?: RoutineLibrary;
  /** Without it, Profile offers no switch to be found by email. */
  directory?: DirectoryListing;
  /** Without it, Profile offers no Contacts section. */
  contactStore?: ContactStore;
  /** The signed-in account's email; without it (or contacts and the directory), no contact QR. */
  ownEmail?: string;
  /**
   * When the signed-in account was created, in milliseconds (feature-help D7); What's new shows
   * only what shipped after it, and nothing while it is unknown or missing. A new account is shown
   * the welcome tour instead (welcome-tour D3).
   */
  accountCreatedAt?: number | null;
  /**
   * The email of a contact QR opened before the app started; without it (or contacts), the app
   * opens on the Timer.
   */
  pendingAdd?: PendingAdd;
  /** Sends copies of routines to contacts; without it (or contacts), no routine offers Share. */
  sharing?: RoutineSharing;
  /**
   * Moves routines contacts sent into the user's routines while the app can be used; without it,
   * nothing is received.
   */
  receiving?: InboxReceiving;
  /**
   * Which received routines were seen on this device (T27); without it, none is marked new.
   */
  seenRoutines?: SeenRoutines;
  /**
   * The training in progress, kept on this device so a reload can offer it back (T11, S13);
   * without it, nothing is kept.
   */
  trainingInProgress?: TrainingInProgressStore;
  /**
   * The timers in progress, kept on this device so a reload can offer them back (gym-mode S4, D1);
   * without it, nothing is kept.
   */
  timerInProgress?: TimerInProgressStore;
  /**
   * Who the user blocked from sending them routines (T27); without it, nobody can be blocked and
   * Contacts offers no blocked list.
   */
  blocked?: BlockedSenders;
  deleteAccount: () => Promise<void>;
  deletionConfirmedByRedirect: () => Promise<boolean>;
  account?: ReactNode;
  /**
   * Pending changes are being sent before signing out. A change made now could miss the send
   * and be erased with the session, so nothing can be used until it ends.
   */
  signingOut?: boolean;
  /**
   * Another tab of the account is signing out or deleting it, so nothing here can be used until
   * it ends; or it did so while a change made here waited, so that change was not saved.
   */
  otherTabs?: OtherTabsStatus;
  /** Saves an exported history (D6); the browser's own download when missing. */
  download?: DownloadFile;
}

/**
 * Settings, How to use, What's new, Privacy, Export my data, the plate calculator, My body, the two QR codes, Contacts, with the blocked list, and Routines, with its view
 * and editor, and My exercises, open from Profile, so its tab stays marked while they are shown. So does adding the
 * person a contact QR stands for.
 */
type Screen =
  | Tab
  | "settings"
  | "guide"
  | "news"
  | "privacy"
  | "export"
  | "plates"
  | "body"
  | "shareApp"
  | "shareContact"
  | "addContact"
  | "contacts"
  | "blocked"
  | "routines"
  | "routineView"
  | "routineEditor"
  | "routineShare"
  | "exercises";

const tabOf = (screen: Screen): Tab =>
  screen === "settings" ||
  screen === "guide" ||
  screen === "news" ||
  screen === "privacy" ||
  screen === "export" ||
  screen === "plates" ||
  screen === "body" ||
  screen === "shareApp" ||
  screen === "shareContact" ||
  screen === "addContact" ||
  screen === "contacts" ||
  screen === "blocked" ||
  screen === "routines" ||
  screen === "routineView" ||
  screen === "routineEditor" ||
  screen === "routineShare" ||
  screen === "exercises"
    ? "profile"
    : screen;

/**
 * The QR screens, and the code that draws QR codes, load only when one is opened (S10): few open
 * them, and they need not weigh on every start. One that fails to load can be tried again.
 */
const shareAppScreen = retryableLazy(() =>
  import("../share/ui/ShareAppScreen").then(({ ShareAppScreen }) => ShareAppScreen),
);
const shareContactScreen = retryableLazy(() =>
  import("../share/ui/ShareContactScreen").then(({ ShareContactScreen }) => ShareContactScreen),
);

/** Stands in for a missing routine library: it never answers, and nothing reads it. */
const noRoutines: SubscribeToNewest<Routine> = () => () => undefined;
/** Stands in for a missing contact list the same way. */
const noContacts: SubscribeToList<Contact> = () => () => undefined;
/** Stands in for a missing blocked list the same way. */
const noBlocked: SubscribeToList<BlockedSender> = () => () => undefined;

/** Where what failed with a saved workout or a routine is said. */
const WORKOUT_SCREENS: readonly Screen[] = ["timer", "saved"];
const ROUTINE_ERROR_SCREENS: readonly Screen[] = ["routines", "routineView"];

/** The screens that show the user's muscle corrections (muscle-map D9, D13). */
const MUSCLE_SCREENS: readonly Screen[] = ["history", "exercises", "routineEditor"];

/** Where a contact or a routine is being added or sent, which the welcome tour waits for (D5). */
const ADDING_SCREENS: readonly Screen[] = ["addContact", "routineEditor", "routineShare"];

/** The screens of the Routines section, where routines marked new stay marked (T27). */
const ROUTINE_SCREENS: readonly Screen[] = [
  "routines",
  "routineView",
  "routineEditor",
  "routineShare",
];

export function App({
  timer,
  workouts,
  history,
  body,
  muscleCorrections,
  weightSteps,
  routines,
  directory,
  contactStore,
  ownEmail,
  accountCreatedAt = null,
  pendingAdd,
  sharing,
  receiving,
  seenRoutines,
  trainingInProgress,
  timerInProgress,
  blocked: blockedSenders,
  deleteAccount,
  deletionConfirmedByRedirect,
  account,
  signingOut = false,
  otherTabs = "idle",
  download = downloadInBrowser,
}: AppProps) {
  const { t, language } = useI18n();
  const [sound, setSound] = useState(() => parseSoundSettings(timer.soundStore.get()));
  const [gymModeOn, setGymModeOn] = useState(() => parseGymMode(timer.gymModeStore?.get() ?? null));
  const gymMode = {
    on: gymModeOn,
    onChange: (on: boolean) => {
      setGymModeOn(on);
      timer.gymModeStore?.set(on);
    },
  };
  const [configs, setConfigs] = useState(initialConfigs);
  const [selectedMode, setSelectedMode] = useState<WorkoutMode>("tabata");
  const [active, setActive] = useState<ActiveWorkout | null>(null);
  /** The routine being trained (T2), shown full screen like a running workout. */
  const [training, setTraining] = useState<Training | null>(null);
  /**
   * A training kept on the device from before the app started (T11, S13), offered back until it
   * is resumed, discarded or replaced by a new one.
   */
  const [resumable, setResumable] = useState(() => trainingInProgress?.load() ?? null);
  /** The rest of the training resumed, going on where it should be (gym-mode D5). */
  const [resumedRest, setResumedRest] = useState<TimerController | null>(null);
  /** The timers kept on the device that no page runs (gym-mode S4, D11), offered back one by one. */
  const keptTimers = useKeptTimers(timerInProgress);
  // The offer goes with the button that answered it, whose focus goes to the next one, which comes
  // before the screen's heading, or to that heading.
  const [timersAnswered, setTimersAnswered] = useState(0);
  const timerOffer = useRef<HTMLElement>(null);
  useEffect(() => {
    if (timersAnswered === 0 || !focusIsLost()) return;
    if (timerOffer.current) timerOffer.current.focus();
    else focusHeadingIfLost();
  }, [timersAnswered]);
  // Read without forgetting it, so a second render (StrictMode) still finds it; forgotten below.
  const [addEmail, setAddEmail] = useState(() => pendingAdd?.read() ?? null);
  const [screen, setScreen] = useState<Screen>(() =>
    addEmail !== null && contactStore ? "addContact" : "timer",
  );
  // Offered once: a reload after this opens on the Timer.
  useEffect(() => {
    pendingAdd?.clear();
  }, [pendingAdd]);
  const [saveFailure, setSaveFailure] = useState<{
    what: "workout" | "session";
    kind: StoreFailureKind;
  } | null>(null);
  // The newest 20 of each, and 20 more with each Show more (T38). How many are shown is kept while
  // the app is open, so a workout or routine shown only after Show more can be opened and edited.
  const library = useNewestList(workouts.subscribe, "Loading saved workouts");
  const routineList = useNewestList(routines?.subscribe ?? noRoutines, "Loading routines");
  // Read here, so Profile can count them; unknown while loading or after a failed read.
  const liveContacts = useLiveList(contactStore?.subscribe ?? noContacts, "Loading contacts");
  const contactCount =
    liveContacts.failed || liveContacts.items === null ? null : liveContacts.items.length;
  const contactSaveFailures = useContactSaveFailures();
  // Read here, so a received routine's view knows whether its sender is blocked.
  const liveBlocked = useLiveList(
    blockedSenders?.subscribe ?? noBlocked,
    "Loading blocked senders",
  );
  /** The sender whose block was refused, shown only on their routines (a refusal may come late). */
  const [blockFailedFor, setBlockFailedFor] = useState<string | null>(null);
  const [unblockFailed, setUnblockFailed] = useState(false);
  // Received routines not seen yet are counted on Profile and marked in the list (T27, S7).
  const newRoutines = useNewRoutines(seenRoutines, routineList.failed ? null : routineList.items, {
    listShown: screen === "routines",
    inSection: ROUTINE_SCREENS.includes(screen),
    complete: !routineList.hasMore,
  });
  // Refusals shown on Contacts are let go once it is left; one arriving later waits for it.
  const shownScreen = useRef<Screen>(screen);
  const { clear: clearContactSaveFailures } = contactSaveFailures;
  useEffect(() => {
    if (shownScreen.current === "contacts" && screen !== "contacts") clearContactSaveFailures();
    shownScreen.current = screen;
  }, [screen, clearContactSaveFailures]);
  /** The routine open in the editor, or null for a new one. */
  const [editedRoutine, setEditedRoutine] = useState<Routine | null>(null);
  /** What a new routine starts from: a copy of another one (T6, S8), or nothing. */
  const [routineTemplate, setRoutineTemplate] = useState<RoutineTemplate | null>(null);
  // The names of the exercises in the routines already listed (T5, S7), suggested in the editor.
  const exerciseNames = useMemo(
    () => exerciseNameSuggestions(routineList.items ?? [], language),
    [routineList.items, language],
  );
  /**
   * The routine being sent to contacts, as it was when Share was pressed: its copy is built from
   * this, and the screen stays to show the results even if the routine changes meanwhile.
   */
  const [sharedRoutine, setSharedRoutine] = useState<Routine | null>(null);
  /** The routine open to read, which the editor goes back to; null when opened from the list. */
  const [viewedRoutineId, setViewedRoutineId] = useState<string | null>(null);
  // Read from the live list, so an edit shows when coming back from the editor.
  const listedViewedRoutine =
    viewedRoutineId === null
      ? null
      : (routineList.items?.find(({ id }) => id === viewedRoutineId) ?? null);
  // Its last version listed, still shown when newer routines push it past those shown (T38).
  const [lastListedViewed, setLastListedViewed] = useState<Routine | null>(null);
  useEffect(() => {
    if (listedViewedRoutine) setLastListedViewed(listedViewedRoutine);
  }, [listedViewedRoutine]);
  const viewedRoutine =
    listedViewedRoutine ??
    (lastListedViewed !== null &&
    lastListedViewed.id === viewedRoutineId &&
    mayBeOlder(routineList, lastListedViewed)
      ? lastListedViewed
      : null);
  // Deleted meanwhile, here or on another device: there is nothing left to show.
  const viewedRoutineGone =
    screen === "routineView" && routineList.items !== null && viewedRoutine === null;
  useEffect(() => {
    if (!viewedRoutineGone) return;
    setViewedRoutineId(null);
    setScreen("routines");
  }, [viewedRoutineGone]);
  const [routineFailure, setRoutineFailure] = useState<{
    what: "save" | "delete";
    kind: StoreFailureKind;
  } | null>(null);
  const [editing, setEditing] = useState<SavedWorkout | null>(null);
  // Deleted meanwhile, here or on another device: there is nothing left to save changes to. One
  // that newer saves pushed past those shown is still there (T38).
  const editingWorkout =
    editing &&
    (library.items === null ||
      library.items.some(({ id }) => id === editing.id) ||
      mayBeOlder(library, editing))
      ? editing
      : null;
  // A refused save puts its name back in the form; the version remounts the form to show it.
  const [recoveredName, setRecoveredName] = useState<string | null>(null);
  const [formVersion, setFormVersion] = useState(0);
  // Read when a refusal arrives, possibly long after the save if it was queued offline.
  const timerNow = useRef<{ editing: SavedWorkout | null; settings: WorkoutConfig | null }>({
    editing,
    settings: null,
  });
  useEffect(() => {
    timerNow.current = {
      editing,
      settings: sanitizeConfig(selectedMode, configs[selectedMode]),
    };
  }, [editing, selectedMode, configs]);
  const deletion = useAccountDeletion({
    onDelete: deleteAccount,
    confirmedByRedirect: deletionConfirmedByRedirect,
    // A deletion resumed after a redirect reports its progress and failures on Profile.
    onResume: () => {
      setScreen("profile");
    },
  });

  // A change stored after the account's data is erased and before the account is removed would
  // stay on the server for ever, so nothing can be used until the deletion ends.
  const blocked = signingOut || deletion.deleting || otherTabs !== "idle";
  // Read here once (muscle-map D9), so the map repaints at once wherever it is shown.
  const exerciseCorrections = useExerciseCorrections(muscleCorrections, {
    shown: MUSCLE_SCREENS.includes(screen) && screen,
    blocked,
  });
  // Read here once too (next-weight D8), for training and My exercises (D11) to be given.
  const exerciseSteps = useWeightSteps(weightSteps, {
    shown: training !== null ? "training" : screen === "exercises" && screen,
    blocked,
  });
  /** A workout or a training is running, or the account's session is ending. */
  const busy = active !== null || training !== null || blocked;
  const tour = useWelcomeTour({
    accountCreatedAt,
    clock: timer.clock,
    waits: busy || resumable !== null || keptTimers.waits || ADDING_SCREENS.includes(screen),
  });
  /** The screen shown now; null under a running workout or a training. */
  const screenShown = useRef<Screen | null>(screen);
  useEffect(() => {
    screenShown.current = active === null && training === null ? screen : null;
  }, [screen, active, training]);
  // The screen stays on for the whole of a training, also between sets (gym-mode S9).
  const { screenAwake } = timer;
  const isTraining = training !== null;
  useEffect(() => {
    if (!isTraining) return undefined;
    screenAwake.acquire();
    return () => {
      screenAwake.release();
    };
  }, [isTraining, screenAwake]);
  // A new version of the app reloads the page, which would stop a running workout, or cut a
  // sign-out or a deletion short between its steps.
  useHoldUpdates(busy);
  // A running workout and a training take the whole display, as screens of their own.
  useHeadingFocus(active ? "workout" : training ? "training" : screen);
  // Received routines are saved by themselves (S7), but not while the account's session is ending:
  // a routine written then could be erased with it or outlive a deleted account. A copy not yet
  // received stays in the inbox until the next start. One that cannot be opened is shown in
  // Routines by its sender, to delete it or block them (T29 W5).
  const [unopened, setUnopened] = useState<readonly UnopenedCopy[]>([]);
  useEffect(() => {
    if (!receiving || blocked) return undefined;
    const stop = receiving.start(setUnopened);
    return () => {
      stop();
      setUnopened([]);
    };
  }, [receiving, blocked]);

  /**
   * An edit was refused, maybe long after it was made. Said by `tell` when one of its screens is
   * shown; otherwise it is kept on the device, so it is told on them even if the app is closed
   * first (durable-edits S4).
   */
  const reportUnmadeEdit = (
    { id, name }: { id: string; name: string },
    kind: StoreFailureKind,
    edits: UnmadeEdits | undefined,
    screens: readonly Screen[],
    tell: () => void,
  ) => {
    const { current } = screenShown;
    if (edits && (current === null || !screens.includes(current))) {
      edits.keep({ id, name, why: whyUnmade(kind) });
    } else tell();
  };

  /** Returns the handler for one operation, so the developer's log names what failed. */
  const reportWorkoutFailure = (operation: string) => (error: unknown) => {
    setSaveFailure({ what: "workout", kind: reportStoreFailure(operation, error) });
  };

  /**
   * Puts a refused edit back on the Timer, unless the Timer has moved on since the save:
   * another edit started, or its settings changed. The refusal message shows either way.
   */
  const restoreRefusedEdit = (workout: SavedWorkout, name: string, config: WorkoutConfig) => {
    const now = timerNow.current;
    if (now.editing !== null || now.settings === null || !sameConfig(now.settings, config)) return;
    setConfigs((current) => ({ ...current, [config.mode]: config }));
    setSelectedMode(config.mode);
    setEditing(workout);
    setRecoveredName(name);
    setFormVersion((version) => version + 1);
  };

  /** Opens the Timer on a saved workout's settings, to run them or to edit that workout. */
  const showOnTimer = (workout: SavedWorkout, { asEdit }: { asEdit: boolean }) => {
    const { config } = workout;
    setConfigs((current) => ({ ...current, [config.mode]: config }));
    setSelectedMode(config.mode);
    setEditing(asEdit ? workout : null);
    setRecoveredName(null);
    setScreen("timer");
  };

  /** The selected settings with the round names trimmed, as they are run and stored. */
  const currentConfig = () => sanitizeConfig(selectedMode, configs[selectedMode]);

  /** The voice of a timer, in the app's language. */
  const announcer = (): Announcer => ({
    unlock: (volume) => {
      timer.voice.unlock(volume);
    },
    canSpeak: () => timer.voice.canSpeak(language),
    say: (announcement) => {
      timer.voice.say(spokenPhrase(t, announcement), language);
    },
  });

  const reportSessionFailure = (error: unknown) => {
    setSaveFailure({
      what: "session",
      kind: reportStoreFailure("Saving a finished session", error),
    });
  };

  /** Runs a timer: a new one, or the one kept on the device from where it should be. */
  const runTimer = (config: WorkoutConfig, resumed?: KeptTimer) => {
    const timeline = buildTimeline(config);
    const controller = createTimerController({
      timeline,
      clock: timer.clock,
      cues: timer.cues,
      screenAwake: timer.screenAwake,
      voice: announcer(),
      sound,
      initial: resumed?.session,
    });
    const keeper =
      timerInProgress &&
      keepTimer({ controller, config, store: timerInProgress, clock: timer.clock, resumed });
    recordFinishedSessions({
      controller,
      config,
      log: history,
      clock: timer.clock,
      onFailure: reportSessionFailure,
      onFinish: keeper?.finish,
    });
    // Started inside the click handler because browsers only unlock audio during a user gesture.
    if (resumed) controller.goOn();
    else controller.start();
    setActive({ mode: config.mode, timeline, controller, keeper });
  };

  const handleExit = () => {
    active?.controller.dispose();
    active?.keeper?.leave();
    setActive(null);
    // Those still to be answered are offered again (D11).
    keptTimers.read();
  };

  // The session may end under a running timer, as when the account is disabled: it no longer keeps
  // the screen on (S9), and is offered on signing in again (S4).
  const activeNow = useRef(active);
  useEffect(() => {
    activeNow.current = active;
  }, [active]);
  useEffect(
    () => () => {
      activeNow.current?.controller.dispose();
      activeNow.current?.keeper?.letGo();
    },
    [],
  );

  /** Puts a timer kept on the device that finished in the history, then forgets it (gym-mode D3). */
  const recordKept = (kept: KeptTimer, finishedAt: number) => {
    if (!timerInProgress) return;
    // As if it ran here meanwhile, so no other tab records it too (D6).
    const letGo = timerInProgress.hold(kept.id);
    recordKeptTimer(history, kept, finishedAt, () => {
      timerInProgress.erase(kept.id);
      letGo();
    }).catch((error: unknown) => {
      letGo();
      reportSessionFailure(error);
    });
  };
  const { cutShort, recorded: recordedKept } = keptTimers;
  const recordKeptNow = useRef(recordKept);
  useEffect(() => {
    recordKeptNow.current = recordKept;
  });
  useEffect(() => {
    // They finished, or were answered to be saved, and the app closed before the history had them:
    // they are not asked about again.
    if (cutShort.length === 0 || blocked) return;
    cutShort.forEach((kept) => {
      if (kept.finishedAt !== undefined) recordKeptNow.current(kept, kept.finishedAt);
    });
    recordedKept(cutShort);
  }, [cutShort, blocked, recordedKept]);

  /** Answers the offer of a kept timer, unless another tab did or resumed it meanwhile (D6). */
  const answerKeptTimer = (offered: KeptTimer, answer: () => void) => {
    if (keptTimers.isStill(offered)) answer();
    keptTimers.read();
  };
  const saveKeptTimer = (offered: KeptTimer) => {
    const finished = finishKept(offered);
    if (finished.finishedAt === undefined) return;
    // Kept as answered first: closed before the history has it, the next start only records it.
    timerInProgress?.save(finished);
    recordKept(finished, finished.finishedAt);
    setTimersAnswered((times) => times + 1);
    setScreen("history");
  };
  const discardKeptTimer = ({ id }: KeptTimer) => {
    timerInProgress?.erase(id);
    setTimersAnswered((times) => times + 1);
  };

  /** The rest after a set (S3): the timer's own countdown, sounds and vibration. */
  const createRest = (seconds: number, initial?: Session) =>
    createTimerController({
      timeline: restTimeline(seconds),
      clock: timer.clock,
      cues: timer.cues,
      screenAwake: timer.screenAwake,
      voice: announcer(),
      sound,
      // Back to work when it ends, never "Workout complete" (T10, JD-A-003).
      ending: "restOver",
      initial,
    });

  /** Keeps the rest on the device while it goes on (gym-mode D5). */
  const keepRest = ({ routineId, startedAt }: Training, seconds: number, restStartedAt: number) => {
    trainingInProgress?.saveRest({
      routineId,
      trainingStartedAt: startedAt,
      seconds,
      startedAt: restStartedAt,
    });
  };

  const startRest = (seconds: number) => {
    const controller = createRest(seconds);
    if (training) keepRest(training, seconds, timer.clock.now());
    // Started inside the click handler because browsers only unlock audio during a user gesture.
    controller.start();
    return controller;
  };

  /** Resumes a training kept on the device, with its rest where it should be (gym-mode D5). */
  const resumeTraining = (kept: Training) => {
    const rest = trainingInProgress?.loadRest(kept) ?? null;
    const now = timer.clock.now();
    let controller: TimerController | null = null;
    if (rest !== null && rest.startedAt + rest.seconds * 1_000 > now) {
      // A clock set backwards since does not make it longer (D4).
      const startedAt = Math.min(rest.startedAt, now);
      if (startedAt !== rest.startedAt) keepRest(kept, rest.seconds, startedAt);
      controller = createRest(rest.seconds, {
        ...createSession(),
        status: "running",
        anchorAt: startedAt,
      });
      // From the tap, which sound needs.
      controller.goOn();
    } else trainingInProgress?.eraseRest();
    setResumedRest(controller);
    setResumable(null);
    setTraining(kept);
  };

  /** Starts training a routine (T2), kept on the device as it goes (T11, S13). */
  const startTrainingOf = (routine: Routine) => {
    const started = startTraining(routine, timer.clock.now());
    // A new training replaces one kept from before; one without exercises has nothing to keep.
    setResumable(null);
    if (started.exercises.length > 0) trainingInProgress?.save(started);
    else trainingInProgress?.erase();
    trainingInProgress?.eraseRest();
    setResumedRest(null);
    setTraining(started);
  };

  /** Leaves the training, which is then no longer kept. */
  const leaveTraining = () => {
    trainingInProgress?.erase();
    setTraining(null);
  };

  /** Keeps a trained session (S4) and shows it in History; one with no set done keeps nothing. */
  const finishTrainingSession = (draft: RoutineSessionDraft | null) => {
    leaveTraining();
    if (draft === null) return;
    // Not awaited: the server never answers offline, and the write is already queued.
    history.add(draft).catch((error: unknown) => {
      setSaveFailure({
        what: "session",
        kind: reportStoreFailure("Saving a finished routine session", error),
      });
    });
    setScreen("history");
  };

  // Outside the blocked part, so it stays visible and announced.
  const overlay = blocked && (
    <div className={styles.signingOut}>
      {signingOut ||
      deletion.deleting ||
      otherTabs === "signingOut" ||
      otherTabs === "deletingAccount" ? (
        <p className={styles.signingOutStatus} role="status">
          {signingOut
            ? t.signingOut
            : deletion.deleting
              ? t.deletingAccount
              : otherTabs === "deletingAccount"
                ? t.deletingAccountElsewhere
                : t.signingOutElsewhere}
        </p>
      ) : (
        <p className={styles.signingOutStatus} role="alert">
          {otherTabs === "lostChangeAccountDeleted"
            ? t.lostChangeAccountDeletedElsewhere
            : t.lostChangeSignedOutElsewhere}
        </p>
      )}
    </div>
  );

  if (active) {
    return (
      <>
        <div className={styles.timer} inert={blocked}>
          <TimerScreen
            mode={active.mode}
            timeline={active.timeline}
            controller={active.controller}
            gymMode={gymMode}
            onExit={handleExit}
          />
        </div>
        {overlay}
      </>
    );
  }

  if (training) {
    return (
      <>
        <div className={styles.timer} inert={blocked}>
          <TrainingScreen
            training={training}
            onChange={(next) => {
              trainingInProgress?.save(next);
            }}
            now={() => timer.clock.now()}
            history={history.subscribe}
            startRest={startRest}
            resumedRest={resumedRest}
            gymMode={gymMode}
            onRestGone={() => {
              trainingInProgress?.eraseRest();
            }}
            onFinish={finishTrainingSession}
            onExit={leaveTraining}
            plateStore={timer.plateStore}
            weightSteps={exerciseSteps}
          />
        </div>
        {overlay}
      </>
    );
  }

  const errors = [
    ...(saveFailure
      ? [
          storeFailureMessage(
            t,
            saveFailure.kind,
            saveFailure.what === "workout" ? t.saveFailed : t.sessionSaveFailed,
          ),
        ]
      : []),
    ...(library.failed
      ? [storeFailureMessage(t, library.failure ?? "unknown", t.loadWorkoutsFailed)]
      : []),
  ];

  const openProfile = () => {
    setScreen("profile");
  };

  const routineErrors = [
    ...(routineFailure
      ? [
          // The shared message names a workout, so a routine says it in its own words.
          routineFailure.kind === "notFound"
            ? t.routineNotFound
            : storeFailureMessage(
                t,
                routineFailure.kind,
                routineFailure.what === "save" ? t.saveFailed : t.deleteRoutineFailed,
              ),
        ]
      : []),
    ...(routineList.failed
      ? [storeFailureMessage(t, routineList.failure ?? "unknown", t.loadRoutinesFailed)]
      : []),
  ];

  /** Returns the handler for one operation, so the developer's log names what failed. */
  const reportRoutineFailure = (what: "save" | "delete", operation: string) => (error: unknown) => {
    setRoutineFailure({ what, kind: reportStoreFailure(operation, error) });
  };

  const openRoutineEditor = (routine: Routine | null, template: RoutineTemplate | null = null) => {
    setEditedRoutine(routine);
    setRoutineTemplate(routine === null ? template : null);
    setScreen("routineEditor");
  };

  const openRoutineList = () => {
    setViewedRoutineId(null);
    setScreen("routines");
  };

  /** Where the editor goes back to: the routine it was opened from, or the list. */
  const closeRoutineEditor = () => {
    setEditedRoutine(null);
    setRoutineTemplate(null);
    setScreen(viewedRoutineId === null ? "routines" : "routineView");
  };

  const blockSender = (sender: BlockedSender) => {
    setBlockFailedFor(null);
    // Not awaited: the server never answers offline, and the block already counts here.
    blockedSenders?.block(blockedSenderOf(sender)).catch((error: unknown) => {
      reportStoreFailure("Blocking a sender", error);
      setBlockFailedFor(sender.uid);
    });
  };

  const unblockSender = ({ uid }: BlockedSender) => {
    setUnblockFailed(false);
    // Not awaited, as above.
    blockedSenders?.unblock(uid).catch((error: unknown) => {
      reportStoreFailure("Unblocking a sender", error);
      setUnblockFailed(true);
    });
  };

  const createFirstRoutine = () => {
    tour.close();
    setViewedRoutineId(null);
    openRoutineEditor(null);
  };
  // Known to have none, to call it the first to someone who asked for the tour; else, not known to
  // have any: a new account's list may still be loading, or not load at all.
  const offersFirstRoutine =
    routines !== undefined &&
    (routineList.items === null ? !tour.fromProfile : routineList.items.length === 0);

  const removeRoutine = ({ id }: Routine) => {
    setRoutineFailure(null);
    // Not awaited: the server never answers offline, and the write is already queued.
    routines?.remove(id).catch(reportRoutineFailure("delete", "Deleting a routine"));
  };

  /**
   * A QR screen, with Loading… while its code is fetched the first time it is opened, and Try
   * again and Back if that fails, so a failed load leaves the rest of the app usable (S10).
   */
  const withQrLoading = (retry: () => void, qrScreen: () => ReactNode) => (
    <LazyLoadBoundary onRetry={retry} onBack={openProfile}>
      {() => (
        <Suspense
          fallback={
            <main className={screenStyles.page} aria-busy="true">
              <p className={screenStyles.body}>{t.loading}</p>
            </main>
          }
        >
          {qrScreen()}
        </Suspense>
      )}
    </LazyLoadBoundary>
  );

  const content = (() => {
    switch (screen) {
      case "saved":
        return (
          <SavedWorkouts
            workouts={library.failed ? (library.items ?? []) : library.items}
            errors={errors}
            unmadeEdits={workouts.unmadeEdits}
            onLoad={(workout) => {
              showOnTimer(workout, { asEdit: false });
            }}
            onEdit={(workout) => {
              showOnTimer(workout, { asEdit: true });
            }}
            onRemove={({ id }) => {
              setSaveFailure(null);
              workouts.remove(id).catch(reportWorkoutFailure("Deleting a saved workout"));
            }}
            onShowMore={library.hasMore ? library.showMore : undefined}
          />
        );
      case "history":
        return (
          <HistoryScreen
            log={history}
            corrections={exerciseCorrections}
            now={() => timer.clock.now()}
            saveFailure={saveFailure?.what === "session" ? saveFailure.kind : null}
          />
        );
      case "profile":
        return (
          <ProfileScreen
            account={account}
            deletion={deletion}
            onOpenSettings={() => {
              setScreen("settings");
            }}
            onOpenGuide={() => {
              setScreen("guide");
            }}
            onOpenTour={tour.open}
            onOpenNews={() => {
              setScreen("news");
            }}
            onOpenPrivacy={() => {
              setScreen("privacy");
            }}
            onOpenExport={() => {
              setScreen("export");
            }}
            onOpenPlates={
              timer.plateStore &&
              (() => {
                setScreen("plates");
              })
            }
            onOpenBody={
              body &&
              (() => {
                setScreen("body");
              })
            }
            onOpenShareApp={() => {
              setScreen("shareApp");
            }}
            onOpenShareContact={
              contactStore && directory && ownEmail
                ? () => {
                    setScreen("shareContact");
                  }
                : undefined
            }
            onOpenRoutines={
              routines &&
              (() => {
                setScreen("routines");
              })
            }
            newRoutineCount={newRoutines.count}
            onOpenExercises={
              routines &&
              exerciseCorrections &&
              (() => {
                setScreen("exercises");
              })
            }
            onOpenContacts={
              contactStore &&
              (() => {
                // The listener stops for good after an error, so opening Contacts reads again.
                if (liveContacts.failed) liveContacts.retry();
                setScreen("contacts");
              })
            }
            contactCount={contactCount}
            findByEmail={directory && <FindByEmailSwitch listing={directory} />}
          />
        );
      case "shareApp":
        return withQrLoading(shareAppScreen.retry, () => {
          const ShareAppScreen = shareAppScreen.current();
          return <ShareAppScreen address={appAddress()} onBack={openProfile} />;
        });
      case "shareContact":
        return (
          directory &&
          ownEmail &&
          withQrLoading(shareContactScreen.retry, () => {
            const ShareContactScreen = shareContactScreen.current();
            return <ShareContactScreen email={ownEmail} listing={directory} onBack={openProfile} />;
          })
        );
      case "addContact":
        return (
          contactStore &&
          addEmail !== null && (
            <AddContactScreen
              email={addEmail}
              contactStore={contactStore}
              onAdded={(added) => {
                contactSaveFailures.track(added);
                setAddEmail(null);
                // The listener stops for good after an error, so opening Contacts reads again.
                if (liveContacts.failed) liveContacts.retry();
                setScreen("contacts");
              }}
              onCancel={() => {
                setAddEmail(null);
                setScreen("timer");
              }}
            />
          )
        );
      case "contacts":
        return (
          contactStore && (
            <ContactsScreen
              contactStore={contactStore}
              liveContacts={liveContacts}
              saveFailures={contactSaveFailures}
              findByEmail={
                directory && (
                  <FindByEmailSwitch listing={directory} note={t.findByEmailContactsHint} />
                )
              }
              onOpenBlocked={
                blockedSenders &&
                (() => {
                  // The listener stops for good after an error, so opening the list reads again.
                  if (liveBlocked.failed) liveBlocked.retry();
                  setUnblockFailed(false);
                  setScreen("blocked");
                })
              }
              onBack={openProfile}
            />
          )
        );
      case "blocked":
        return (
          blockedSenders && (
            <BlockedScreen
              liveBlocked={liveBlocked}
              errors={unblockFailed ? [t.unblockFailed] : []}
              onUnblock={unblockSender}
              onBack={() => {
                setScreen("contacts");
              }}
            />
          )
        );
      case "routines":
        return (
          routines && (
            <RoutinesScreen
              routines={routineList.failed ? (routineList.items ?? []) : routineList.items}
              errors={
                blockFailedFor !== null &&
                unopened.some(({ sender }) => sender.uid === blockFailedFor)
                  ? [...routineErrors, t.blockFailed]
                  : routineErrors
              }
              unmadeEdits={routines.unmadeEdits}
              newIds={newRoutines.marked}
              unopened={unopened}
              onDeleteUnopened={
                receiving &&
                ((copyId) => {
                  setRoutineFailure(null);
                  // Not awaited: the server never answers offline; it is no longer shown meanwhile.
                  receiving
                    .discard(copyId)
                    .catch(
                      reportRoutineFailure("delete", "Deleting a routine that cannot be opened"),
                    );
                })
              }
              onBlock={blockedSenders && blockSender}
              onBack={openProfile}
              onNew={() => {
                setViewedRoutineId(null);
                openRoutineEditor(null);
              }}
              onOpen={({ id }) => {
                setViewedRoutineId(id);
                setScreen("routineView");
              }}
              onEdit={(routine) => {
                setViewedRoutineId(null);
                openRoutineEditor(routine);
              }}
              onRemove={removeRoutine}
              onShowMore={routineList.hasMore ? routineList.showMore : undefined}
            />
          )
        );
      case "routineView":
        return (
          routines &&
          viewedRoutine && (
            <RoutineView
              key={viewedRoutine.id}
              routine={viewedRoutine}
              errors={
                blockFailedFor !== null && viewedRoutine.receivedFrom?.uid === blockFailedFor
                  ? [...routineErrors, t.blockFailed]
                  : routineErrors
              }
              onBack={() => {
                // Seen here, so leaving dismisses it; one for another sender waits for theirs.
                if (viewedRoutine.receivedFrom?.uid === blockFailedFor) setBlockFailedFor(null);
                openRoutineList();
              }}
              onEdit={(routine) => {
                openRoutineEditor(routine);
              }}
              onDuplicate={(routine) => {
                openRoutineEditor(null, duplicateRoutine(routine, t.copySuffix));
              }}
              onTrain={startTrainingOf}
              onRemove={(routine) => {
                removeRoutine(routine);
                openRoutineList();
              }}
              onShare={
                sharing &&
                contactStore &&
                ((routine) => {
                  // The listener stops for good after an error, so picking contacts reads again.
                  if (liveContacts.failed) liveContacts.retry();
                  setSharedRoutine(routine);
                  setScreen("routineShare");
                })
              }
              onBlock={blockedSenders && blockSender}
              senderBlocked={
                viewedRoutine.receivedFrom !== undefined &&
                isBlocked(liveBlocked.items, viewedRoutine.receivedFrom.uid)
              }
            />
          )
        );
      case "routineShare":
        return (
          sharing &&
          sharedRoutine && (
            <ShareRoutineScreen
              key={sharedRoutine.id}
              routine={sharedRoutine}
              liveContacts={liveContacts}
              sharing={sharing}
              onBack={() => {
                setSharedRoutine(null);
                setScreen("routineView");
              }}
              onOpenContacts={() => {
                setSharedRoutine(null);
                setScreen("contacts");
              }}
            />
          )
        );
      case "routineEditor":
        return (
          routines && (
            <RoutineEditor
              key={editedRoutine?.id ?? (routineTemplate === null ? "new" : "copy")}
              routine={editedRoutine}
              template={routineTemplate ?? undefined}
              exerciseNames={exerciseNames}
              corrections={exerciseCorrections}
              onSave={(draft) => {
                setRoutineFailure(null);
                // Not awaited: the server never answers offline, and the write is already queued.
                if (editedRoutine) {
                  const edited = editedRoutine;
                  routines.update({ ...draft, id: edited.id }).catch((error: unknown) => {
                    const kind = reportStoreFailure("Updating a routine", error);
                    const tell = () => {
                      setRoutineFailure({ what: "save", kind });
                    };
                    reportUnmadeEdit(
                      edited,
                      kind,
                      routines.unmadeEdits,
                      ROUTINE_ERROR_SCREENS,
                      tell,
                    );
                  });
                } else {
                  routines.save(draft).catch(reportRoutineFailure("save", "Saving a routine"));
                }
                // A saved copy shows in the list next to the routine it was copied from.
                if (routineTemplate !== null) {
                  setEditedRoutine(null);
                  setRoutineTemplate(null);
                  openRoutineList();
                  return;
                }
                closeRoutineEditor();
              }}
              onCancel={closeRoutineEditor}
            />
          )
        );
      case "exercises":
        return (
          routines &&
          exerciseCorrections && (
            <MyExercisesScreen
              log={history}
              routines={routines.subscribe}
              corrections={exerciseCorrections}
              steps={exerciseSteps}
              onBack={openProfile}
            />
          )
        );
      case "settings":
        return (
          <SettingsScreen
            sound={sound}
            voiceAvailable={timer.voice.canSpeak(language)}
            onChangeSound={(next) => {
              setSound(next);
              timer.soundStore.set(next);
            }}
            onBack={openProfile}
          />
        );
      case "guide":
        return <GuideScreen onBack={openProfile} />;
      case "news":
        return <NewsScreen onBack={openProfile} />;
      case "privacy":
        return <PrivacyScreen onBack={openProfile} />;
      case "export":
        return (
          <ExportScreen
            log={history}
            body={body}
            bodyUnits={timer.bodyUnitsStore}
            download={download}
            now={() => timer.clock.now()}
            onBack={openProfile}
          />
        );
      case "plates":
        return (
          timer.plateStore && (
            <PlateCalculatorScreen store={timer.plateStore} onBack={openProfile} />
          )
        );
      case "body":
        return (
          body && (
            <BodyScreen
              log={body}
              unitsStore={timer.bodyUnitsStore}
              now={() => timer.clock.now()}
              onBack={openProfile}
            />
          )
        );
      case "timer":
        return (
          <WorkoutSetup
            config={configs[selectedMode]}
            onSelectMode={setSelectedMode}
            onChange={(config) => {
              setConfigs((current) => ({ ...current, [config.mode]: config }));
            }}
            onStart={() => {
              runTimer(currentConfig());
            }}
            saveForm={
              <SaveWorkoutForm
                key={`${editingWorkout?.id ?? "new"}:${formVersion}`}
                errors={errors}
                unmadeEdits={workouts.unmadeEdits}
                editing={editingWorkout}
                initialName={recoveredName}
                onSave={(name) => {
                  setSaveFailure(null);
                  setRecoveredName(null);
                  // Not awaited: the server never answers offline, and the write is already queued.
                  if (editingWorkout) {
                    const edited = editingWorkout;
                    const config = currentConfig();
                    workouts.update({ ...edited, name, config }).catch((error: unknown) => {
                      const kind = reportStoreFailure("Updating a saved workout", error);
                      const tell = () => {
                        setSaveFailure({ what: "workout", kind });
                      };
                      reportUnmadeEdit(edited, kind, workouts.unmadeEdits, WORKOUT_SCREENS, tell);
                      restoreRefusedEdit(edited, name, config);
                    });
                    setEditing(null);
                    return;
                  }
                  workouts
                    .save({ name, config: currentConfig(), createdAt: timer.clock.now() })
                    .catch(reportWorkoutFailure("Saving a workout"));
                }}
              />
            }
            notice={
              <>
                <InstallBanner />
                {editingWorkout && (
                  <EditingNotice
                    workout={editingWorkout}
                    onCancel={() => {
                      setEditing(null);
                      setRecoveredName(null);
                    }}
                  />
                )}
              </>
            }
          />
        );
    }
  })();

  return (
    <>
      <div className={styles.withTabs} inert={blocked}>
        {keptTimers.offered && (
          <ResumeTimerOffer
            // One not answered never leaves anything, such as its dialog, to the next.
            key={keptTimers.offered.id}
            ref={timerOffer}
            timer={keptTimers.offered}
            clock={timer.clock}
            onResume={(offered) => {
              answerKeptTimer(offered, () => {
                const session = sessionToResume(offered.session, timer.clock.now());
                runTimer(offered.config, { ...offered, session });
              });
            }}
            onSave={(offered) => {
              answerKeptTimer(offered, () => {
                saveKeptTimer(offered);
              });
            }}
            onDiscard={(offered) => {
              answerKeptTimer(offered, () => {
                discardKeptTimer(offered);
              });
            }}
          />
        )}
        {/* The next offer comes up right where the last one was tapped. */}
        {timersAnswered > 0 && <TapShield key={`answered-${timersAnswered}`} />}
        {resumable && (
          <ResumeTrainingOffer
            training={resumable}
            onResume={() => {
              resumeTraining(resumable);
            }}
            onDiscard={() => {
              trainingInProgress?.erase();
              setResumable(null);
            }}
          />
        )}
        {content}
        {/*
          What's new, once per update (feature-help D4): never over a running workout or training,
          which leave the tabs, nor while a kept timer or training is offered back or the session ends; nor
          in the start that shows the welcome tour, which goes first (welcome-tour D5).
        */}
        <WhatsNew
          paused={busy || resumable !== null || keptTimers.waits || tour.holdsNews}
          accountCreatedAt={accountCreatedAt}
        />
        {tour.shown && (
          <WelcomeTour
            paused={busy}
            onClose={tour.close}
            onCreateRoutine={offersFirstRoutine ? createFirstRoutine : undefined}
          />
        )}
        <TabBar
          current={tabOf(screen)}
          onSelect={(tab) => {
            // A kept name is an unsaved draft, and drafts do not outlive the Timer.
            if (tab !== "timer") setRecoveredName(null);
            setScreen(tab);
          }}
        />
      </div>
      {overlay}
    </>
  );
}
