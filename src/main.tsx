import "@fontsource/barlow-condensed/latin-600.css";
import "@fontsource/barlow-condensed/latin-800.css";
import "@fontsource/barlow-condensed/latin-800-italic.css";
import "./app/global.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import {
  createSignOutSignal,
  createSigningOutSignal,
} from "./account/infrastructure/signOutSignal";
import type { UserStores } from "./app/SignedInApp";
import { markedForClearing } from "./shared/firebase/clearOnStart";
import { StoresLoader, createStoresLoad } from "./app/StoresLoader";
import type { AuthGateway } from "./auth/application/ports";
import type { BodyEntry } from "./body/domain/bodyEntry";
import { localStorageBodyUnitsStore } from "./body/infrastructure/localStorageBodyUnitsStore";
import { AuthGate } from "./auth/ui/AuthGate";
import {
  holdWhileEndingElsewhere,
  type EndingElsewhere,
} from "./auth/application/heldSessionGateway";
import type { AddUnder } from "./history/application/ports";
import type { HistoryDraft } from "./history/domain/historyEntry";
import type { MuscleCorrection } from "./history/domain/muscles/corrections";
import type { WeightStep } from "./history/domain/weightStep";
import { localStorageLanguageStore } from "./i18n/infrastructure/localStorageLanguageStore";
import { I18nProvider } from "./i18n/ui/I18nProvider";
import {
  createBrowserInstall,
  localStorageInstallDismissals,
} from "./install/infrastructure/browserInstall";
import { InstallProvider } from "./install/ui/InstallProvider";
import type { RoutineDraft } from "./routines/domain/routine";
import { capturePendingAdd, sessionPendingAdd } from "./share/infrastructure/pendingAdd";
import type { BlockedSender } from "./sharing/domain/blockedSender";
import { startBrowserUpdates } from "./update/infrastructure/browserUpdates";
import { UpdateProvider } from "./update/ui/UpdateProvider";
import type { SavedWorkoutDraft } from "./workouts/domain/savedWorkout";
import { localStorageSoundSettingsStore } from "./timer/infrastructure/localStorageSoundSettingsStore";
import { localStorageGymModeStore } from "./timer/infrastructure/localStorageGymModeStore";
import { localStoragePlateSettingsStore } from "./plates/infrastructure/localStoragePlateSettingsStore";
import {
  createSystemVoice,
  createWakeLockScreenAwake,
  createWebAudioCuePlayer,
  systemClock,
} from "./timer/infrastructure/browserTimerAdapters";

const root = document.getElementById("root");
if (!root) throw new Error("Root element not found");

// First, before signing in can leave the page: a contact QR's link waits for the app in this tab.
capturePendingAdd();
const pendingAdd = sessionPendingAdd();

// Before any await below: the browser may offer the install while the rest still loads.
const install = createBrowserInstall();
// Also before any await: a broken start-up must still be able to receive the fixed version.
const updates = startBrowserUpdates();

const timer = {
  clock: systemClock,
  cues: createWebAudioCuePlayer(),
  voice: createSystemVoice(),
  soundStore: localStorageSoundSettingsStore,
  gymModeStore: localStorageGymModeStore,
  plateStore: localStoragePlateSettingsStore,
  bodyUnitsStore: localStorageBodyUnitsStore,
  screenAwake: createWakeLockScreenAwake(),
};

// Decided at build time, so the fake gateway is never shipped in a production build.
async function createAuthGateway(): Promise<AuthGateway> {
  if (import.meta.env.MODE === "e2e") {
    const { createFakeAuthGateway } = await import("./auth/infrastructure/fakeAuthGateway");
    return createFakeAuthGateway();
  }
  const [
    { createFirebaseAuthGateway, firebaseRedirectPending },
    { withCachedSession },
    { localStorageSessionStore },
  ] = await Promise.all([
    import("./auth/infrastructure/firebaseAuthGateway"),
    import("./auth/application/cachedSessionGateway"),
    import("./auth/infrastructure/localStorageSessionStore"),
  ]);
  return withCachedSession(
    createFirebaseAuthGateway(),
    localStorageSessionStore,
    firebaseRedirectPending,
  );
}

const reloadPage = () => {
  location.reload();
};

// Another tab's sign-out stops this tab's Firestore and erases its outbox, so start afresh.
const signOutSignal = createSignOutSignal();
const signingOutSignal = createSigningOutSignal();
// Once an account's stores exist, they decide, since a change waiting there must be explained first.
let reloadsOnSignOutElsewhere = true;
signOutSignal.subscribe(() => {
  if (reloadsOnSignOutElsewhere) reloadPage();
});

// What the signed-in account's other tabs are doing, once its stores exist: while one ends the
// session, this tab keeps its screen until it explains a lost change and reloads.
let otherTabsHere: { get: () => string; subscribe: (listener: () => void) => () => void } | null =
  null;
const endingListeners = new Set<() => void>();
const endingElsewhere: EndingElsewhere = {
  active: () => otherTabsHere !== null && otherTabsHere.get() !== "idle",
  subscribe(listener) {
    endingListeners.add(listener);
    return () => {
      endingListeners.delete(listener);
    };
  },
};
const notifyEnding = () => {
  endingListeners.forEach((listener) => {
    listener();
  });
};

// Decided at build time, so the fake stores are never shipped in a production build.
async function createStoresFactory(
  authGateway: AuthGateway,
): Promise<(userId: string) => UserStores> {
  const { signOut } = await import("./account/application/signOut");
  // Told right after the provider signs out, before erasing, which other tabs must not hold up.
  const auth = {
    async signOut() {
      await authGateway.signOut();
      signOutSignal.announce();
    },
  };
  if (import.meta.env.MODE === "e2e") {
    const [
      { createFakeWorkoutLibrary },
      { createFakeHistoryLog },
      { createFakeBodyLog },
      { createFakeMuscleCorrections },
      { createFakeWeightSteps },
      { createFakeRoutineLibrary },
      { createFakeDirectoryListing },
      { createFakeContactStore },
      { createFakeRoutineSharing },
      { createFakeInboxReader },
      { createInboxReceiver },
      { createFakeBlockedSenders },
      { createLocalStorageSeenRoutines: seenRoutinesFor },
      { createFakeLocalAccountData },
      { createLocalStorageTrainingInProgress: trainingInProgressFor },
      { createLocalStorageTimerInProgress: timerInProgressFor },
      { browserLocks: locksHere },
    ] = await Promise.all([
      import("./workouts/infrastructure/fakeWorkoutLibrary"),
      import("./history/infrastructure/fakeHistoryLog"),
      import("./body/infrastructure/fakeBodyLog"),
      import("./history/infrastructure/fakeMuscleCorrections"),
      import("./history/infrastructure/fakeWeightSteps"),
      import("./routines/infrastructure/fakeRoutineLibrary"),
      import("./directory/infrastructure/fakeDirectoryListing"),
      import("./contacts/infrastructure/fakeContactStore"),
      import("./sharing/infrastructure/fakeRoutineSharing"),
      import("./sharing/infrastructure/fakeInboxReader"),
      import("./sharing/application/receiveInbox"),
      import("./sharing/infrastructure/fakeBlockedSenders"),
      import("./routines/infrastructure/localStorageSeenRoutines"),
      import("./account/infrastructure/fakeLocalAccountData"),
      import("./training/infrastructure/localStorageTrainingInProgress"),
      import("./timer/infrastructure/localStorageTimerInProgress"),
      import("./account/infrastructure/accountLock"),
    ]);
    return (userId) => {
      // No Firestore here, yet sign-out erases the seen marks and held blocks like production.
      const local = createFakeLocalAccountData(userId);
      const routines = createFakeRoutineLibrary(userId);
      const blocked = createFakeBlockedSenders(userId);
      return {
        workouts: createFakeWorkoutLibrary(userId),
        history: createFakeHistoryLog(userId),
        body: createFakeBodyLog(userId),
        muscleCorrections: createFakeMuscleCorrections(userId),
        weightSteps: createFakeWeightSteps(userId),
        routines,
        contacts: createFakeContactStore(userId),
        directoryFor: createFakeDirectoryListing,
        sharingFor: createFakeRoutineSharing,
        receiving: createInboxReceiver({
          inbox: createFakeInboxReader(userId),
          routines,
          blocked,
        }),
        seenRoutines: seenRoutinesFor(userId),
        trainingInProgress: trainingInProgressFor(userId, {
          ended: signOutSignal.signedOutSinceLoad,
        }),
        timerInProgress: timerInProgressFor(userId, {
          locks: locksHere(),
          ended: signOutSignal.signedOutSinceLoad,
        }),
        blocked,
        deleteAccount: () => authGateway.signOut(),
        deletionConfirmedByRedirect: () => Promise.resolve(false),
        signOut: (options) => signOut({ auth, local }, options),
      };
    };
  }
  const [
    {
      accountReady,
      clearLocalCache,
      firestore,
      markForClearing,
      serverHasWrites,
      signedInEmail,
      unmarkForClearing,
    },
    { createLocalStorageWorkoutOutbox },
    { createFirestoreWorkoutLibrary },
    { createFirestoreHistoryLog },
    { createLocalStorageHistoryOutboxes },
    { createLocalStorageBodyOutbox },
    { createFirestoreBodyLog },
    { createLocalStorageMuscleCorrectionOutbox },
    { createFirestoreMuscleCorrections },
    { createLocalStorageWeightStepOutbox },
    { createFirestoreWeightSteps },
    { createLocalStorageRoutineOutbox },
    { createFirestoreRoutineLibrary },
    { createFirestoreDirectoryListing },
    { createLocalStorageContactOutbox },
    { createFirestoreContactStore },
    { createRoutineSharing },
    { createFirestoreInbox },
    { createFirestoreInboxReader },
    { createInboxReceiver },
    { createFirebaseSenderIdentity },
    { createLocalStorageBlockedOutbox },
    { createFirestoreBlockedSenders },
    { createLocalStorageSeenRoutines },
    { createLocalStorageTrainingInProgress },
    { createLocalStorageTimerInProgress },
    { deleteAccount },
    { createFirebaseAccountIdentity },
    { createFirestoreAccountData },
    { createLocalAccountData },
    { browserLocks, createAccountLock },
    { createOtherTabs },
  ] = await Promise.all([
    import("./shared/firebase/firestore"),
    import("./workouts/infrastructure/workoutOutboxStores"),
    import("./workouts/infrastructure/firestoreWorkoutLibrary"),
    import("./history/infrastructure/firestoreHistoryLog"),
    import("./history/infrastructure/historyOutboxStores"),
    import("./body/infrastructure/bodyOutboxStores"),
    import("./body/infrastructure/firestoreBodyLog"),
    import("./history/infrastructure/muscleCorrectionOutboxStores"),
    import("./history/infrastructure/firestoreMuscleCorrections"),
    import("./history/infrastructure/weightStepOutboxStores"),
    import("./history/infrastructure/firestoreWeightSteps"),
    import("./routines/infrastructure/routineOutboxStores"),
    import("./routines/infrastructure/firestoreRoutineLibrary"),
    import("./directory/infrastructure/firestoreDirectoryListing"),
    import("./contacts/infrastructure/contactOutboxStores"),
    import("./contacts/infrastructure/firestoreContactStore"),
    import("./sharing/application/shareRoutine"),
    import("./sharing/infrastructure/firestoreInbox"),
    import("./sharing/infrastructure/firestoreInboxReader"),
    import("./sharing/application/receiveInbox"),
    import("./sharing/infrastructure/firebaseSenderIdentity"),
    import("./sharing/infrastructure/blockedOutboxStores"),
    import("./sharing/infrastructure/firestoreBlockedSenders"),
    import("./routines/infrastructure/localStorageSeenRoutines"),
    import("./training/infrastructure/localStorageTrainingInProgress"),
    import("./timer/infrastructure/localStorageTimerInProgress"),
    import("./account/application/deleteAccount"),
    import("./account/infrastructure/firebaseAccountIdentity"),
    import("./account/infrastructure/firestoreAccountData"),
    import("./account/infrastructure/localAccountData"),
    import("./account/infrastructure/accountLock"),
    import("./account/infrastructure/otherTabs"),
  ]);
  // One set per account: two outboxes over the same storage would send the same write twice.
  const stores = new Map<string, UserStores>();
  return (userId) => {
    const existing = stores.get(userId);
    if (existing) return existing;
    const whenReady = () => accountReady(userId);
    // Each list with its removals, and its edits and those not made, under keys of their own, which
    // an older version never reads, so it cannot drop them, nor erase them: they end with the
    // session they were made in (silent-data-loss D3, durable-removals D2, durable-edits D2).
    const sessionEnds = {
      ...signOutSignal,
      beingDeleted: () => otherTabsHere?.get() === "deletingAccount",
    };
    const workoutOutbox = createLocalStorageWorkoutOutbox(userId, sessionEnds);
    const routineOutbox = createLocalStorageRoutineOutbox(userId, sessionEnds);
    // Timer sessions under the old key, routine sessions under their own, which a tab still on an
    // older version never reads, so it cannot drop them (T12, S14).
    const historyOutboxes = createLocalStorageHistoryOutboxes(userId, sessionEnds);
    // Contacts, blocks and body log days (T2, S8). The refused days sit next to theirs (T5d), and
    // nothing writes them any more once another tab ended the session (S2.4). An older version does
    // not erase the marks of the days handed over either, which end like the removals (T2c).
    const contactOutbox = createLocalStorageContactOutbox(userId, sessionEnds);
    const blockedOutbox = createLocalStorageBlockedOutbox(userId, sessionEnds);
    const bodyOutbox = createLocalStorageBodyOutbox(userId, sessionEnds);
    // Muscle corrections (muscle-map D8), each under its exercise's key, and the refused ones,
    // which nothing writes any more once another tab ended the account's session (D12 d).
    const muscleCorrectionOutbox = createLocalStorageMuscleCorrectionOutbox(
      userId,
      signOutSignal.signedOutSinceLoad,
    );
    // The weight step of each exercise, held and refused the same way (next-weight D8).
    const weightStepOutbox = createLocalStorageWeightStepOutbox(
      userId,
      signOutSignal.signedOutSinceLoad,
    );
    const discardPendingWrites = () => {
      workoutOutbox.discard();
      historyOutboxes.discard();
      bodyOutbox.discard();
      muscleCorrectionOutbox.discard();
      weightStepOutbox.discard();
      routineOutbox.discard();
      contactOutbox.discard();
      blockedOutbox.discard();
    };
    // Which received routines were seen: on this device only, erased with its other data.
    const seenRoutines = createLocalStorageSeenRoutines(userId);
    // The training in progress (T11, S13): on this device only, erased with its other data.
    // Nothing writes it any more once another tab ended the account's session (gym-mode D12).
    const trainingInProgress = createLocalStorageTrainingInProgress(userId, {
      ended: signOutSignal.signedOutSinceLoad,
    });
    // The timers in progress (gym-mode D1), the same way; a lock tells the account's other tabs
    // which ones run here (D6).
    const timerInProgress = createLocalStorageTimerInProgress(userId, {
      locks: browserLocks(),
      ended: signOutSignal.signedOutSinceLoad,
    });
    /** What only this device keeps, erased on sign-out and with the account. */
    const eraseOnDevice = () => {
      seenRoutines.erase();
      trainingInProgress.erase();
      timerInProgress.eraseAll();
    };
    const identity = createFirebaseAccountIdentity(userId);
    // Changes wait while another tab signs out, and are refused once it did (or none without Web Locks).
    const otherTabs = createOtherTabs({
      lock: createAccountLock(userId, browserLocks()),
      signedOut: signOutSignal,
      signingOut: signingOutSignal,
      reload: reloadPage,
    });
    reloadsOnSignOutElsewhere = false;
    otherTabsHere = otherTabs;
    otherTabs.subscribe(notifyEnding);
    // Each change is followed until the server answers: a sign-out elsewhere that drops one
    // must say so here.
    const workoutLibrary = createFirestoreWorkoutLibrary(firestore(), userId, {
      store: workoutOutbox.store,
      removals: workoutOutbox.removals,
      edits: workoutOutbox.edits,
      unmade: workoutOutbox.unmade,
      onSaveElsewhere: workoutOutbox.onSaveElsewhere,
      whenReady,
      guard: otherTabs.guard,
    });
    const workouts = {
      ...workoutLibrary,
      save: (draft: SavedWorkoutDraft) => otherTabs.confirming(workoutLibrary.save(draft)),
      update: (workout: Parameters<typeof workoutLibrary.update>[0]) =>
        otherTabs.confirming(workoutLibrary.update(workout)),
      remove: (id: string) => otherTabs.confirming(workoutLibrary.remove(id)),
    };
    // One held-writes count for both outboxes, so a sign-out waits for either kind.
    const historyLog = createFirestoreHistoryLog(firestore(), userId, {
      store: historyOutboxes.store,
      routineStore: historyOutboxes.routineStore,
      removals: historyOutboxes.removals,
      edits: historyOutboxes.edits,
      unmade: historyOutboxes.unmade,
      onSaveElsewhere: historyOutboxes.onSaveElsewhere,
      whenReady,
      guard: otherTabs.guard,
    });
    const history = {
      ...historyLog,
      add: (draft: HistoryDraft, under?: AddUnder) =>
        otherTabs.confirming(historyLog.add(draft, under)),
      update: (session: Parameters<typeof historyLog.update>[0]) =>
        otherTabs.confirming(historyLog.update(session)),
      remove: (id: string) => otherTabs.confirming(historyLog.remove(id)),
    };
    const bodyLog = createFirestoreBodyLog(firestore(), userId, {
      store: bodyOutbox.store,
      removals: bodyOutbox.removals,
      handed: bodyOutbox.handed,
      refused: bodyOutbox.refused,
      whenReady,
      guard: otherTabs.guard,
    });
    const body = {
      ...bodyLog,
      save: (entry: BodyEntry) => otherTabs.confirming(bodyLog.save(entry)),
      remove: (date: string) => otherTabs.confirming(bodyLog.remove(date)),
    };
    const correctionStore = createFirestoreMuscleCorrections(firestore(), userId, {
      store: muscleCorrectionOutbox.store,
      refused: muscleCorrectionOutbox.refused,
      whenReady,
      guard: otherTabs.guard,
    });
    const muscleCorrections = {
      ...correctionStore,
      save: (correction: MuscleCorrection) =>
        otherTabs.confirming(correctionStore.save(correction)),
      remove: (exercise: string) => otherTabs.confirming(correctionStore.remove(exercise)),
    };
    const stepStore = createFirestoreWeightSteps(firestore(), userId, {
      store: weightStepOutbox.store,
      refused: weightStepOutbox.refused,
      whenReady,
      guard: otherTabs.guard,
    });
    const weightSteps = {
      ...stepStore,
      save: (step: WeightStep) => otherTabs.confirming(stepStore.save(step)),
      remove: (exercise: string) => otherTabs.confirming(stepStore.remove(exercise)),
    };
    const routineLibrary = createFirestoreRoutineLibrary(firestore(), userId, {
      store: routineOutbox.store,
      removals: routineOutbox.removals,
      edits: routineOutbox.edits,
      unmade: routineOutbox.unmade,
      onSaveElsewhere: routineOutbox.onSaveElsewhere,
      whenReady,
      guard: otherTabs.guard,
    });
    const routines = {
      ...routineLibrary,
      save: (draft: RoutineDraft) => otherTabs.confirming(routineLibrary.save(draft)),
      update: (routine: Parameters<typeof routineLibrary.update>[0]) =>
        otherTabs.confirming(routineLibrary.update(routine)),
      remove: (id: string) => otherTabs.confirming(routineLibrary.remove(id)),
    };
    // Not followed by the other-tabs sign-out check: use contactStore below, never this one.
    const unguardedContacts = createFirestoreContactStore(firestore(), userId, {
      store: contactOutbox.store,
      removals: contactOutbox.removals,
      whenReady,
      guard: otherTabs.guard,
    });
    const contactStore = {
      ...unguardedContacts,
      add(email: string) {
        const added = unguardedContacts.add(email);
        // Followed, like every other change, until the server answers the write.
        otherTabs.confirming(added.then(({ saved }) => saved)).catch(() => undefined);
        return added;
      },
      remove: (uid: string) => otherTabs.confirming(unguardedContacts.remove(uid)),
    };
    // Through the outbox like contacts, so neither a block nor an unblock is lost (T27). Not
    // followed by the other-tabs sign-out check: use blocked below, never this one.
    const unguardedBlocked = createFirestoreBlockedSenders(firestore(), userId, {
      store: blockedOutbox.store,
      removals: blockedOutbox.removals,
      whenReady,
      guard: otherTabs.guard,
    });
    const blocked = {
      ...unguardedBlocked,
      block: (sender: BlockedSender) => otherTabs.confirming(unguardedBlocked.block(sender)),
      unblock: (uid: string) => otherTabs.confirming(unguardedBlocked.unblock(uid)),
    };
    // One document, set or deleted, which Firestore's own cache queues offline; no outbox. A
    // sign-out waits for it like any other write, and leaves the entry on the server.
    const directoryFor = (user: Parameters<typeof createFirestoreDirectoryListing>[1]) => {
      const listing = createFirestoreDirectoryListing(firestore(), user, {
        guard: otherTabs.guard,
      });
      return {
        ...listing,
        list: () => otherTabs.confirming(listing.list()),
        unlist: () => otherTabs.confirming(listing.unlist()),
      };
    };
    // A copy goes to the server now or not at all: never through an outbox or Firestore's offline
    // queue, where one the rules refuse could wait for ever (L58). The sender is read from the
    // ID token, which the rules compare the copy with.
    const sharingFor = (user: { id: string }) =>
      createRoutineSharing({
        identity: createFirebaseSenderIdentity(user.id),
        inbox: createFirestoreInbox(firestore()),
        online: () => navigator.onLine,
      });
    // Copies contacts sent move into the routines through the routines' outbox, and leave the inbox
    // only once the server holds them, and not while their removal is held here, which takes the copy
    // with it (durable-removals D5). Held by a sign-out in another tab like any change, but not
    // followed by the lost-change check: one lost that way stays in the inbox, to be received again.
    const receiving = createInboxReceiver({
      inbox: createFirestoreInboxReader(firestore(), userId, { guard: otherTabs.guard }),
      routines: routineLibrary,
      // A copy a blocked sender sent before the block is deleted instead (T27).
      blocked,
    });
    const local = createLocalAccountData({
      outboxes: [
        workouts,
        history,
        body,
        muscleCorrections,
        weightSteps,
        routines,
        contactStore,
        blocked,
      ],
      discardPendingWrites,
      eraseOnDevice,
      serverHasWrites,
      clearCache: clearLocalCache,
      forget: () => {
        stores.delete(userId);
      },
      clearOnNextStart: { mark: markForClearing, unmark: unmarkForClearing },
    });
    // Once the account is gone, its other tabs are told, as after a sign-out: a change waiting
    // there is refused and explained, and the rest go to sign-in.
    const removing = {
      isRecentlyConfirmed: () => identity.isRecentlyConfirmed(),
      confirm: () => identity.confirm(),
      confirmedByRedirect: () => identity.confirmedByRedirect(),
      async remove() {
        await identity.remove();
        signOutSignal.announce("deletion");
        // Again, now that the other tabs write no more: one may have kept a refusal, or the timer it
        // was running, since erasing.
        discardPendingWrites();
        eraseOnDevice();
        // The account is gone, so its copy in Firestore's cache on this device goes too. Noted
        // first, so a page closed meanwhile, or another tab still holding the cache, leaves it to
        // be cleared on the next start; the deletion itself already succeeded either way.
        markForClearing();
        await clearLocalCache().catch((error: unknown) => {
          console.warn(
            "The cache of the deleted account will be cleared on the next start:",
            error,
          );
        });
      },
    };
    const created: UserStores = {
      workouts,
      history,
      body,
      muscleCorrections,
      weightSteps,
      routines,
      contacts: contactStore,
      directoryFor,
      sharingFor,
      receiving,
      seenRoutines,
      trainingInProgress,
      timerInProgress,
      blocked,
      // Holds every change, here and in the other tabs, from erasing until the account is gone.
      deleteAccount: () =>
        deleteAccount({
          identity: removing,
          data: createFirestoreAccountData({
            db: firestore(),
            userId,
            email: () => signedInEmail(userId),
            discardPendingWrites,
            eraseOnDevice,
          }),
          otherTabs,
        }),
      deletionConfirmedByRedirect: () => identity.confirmedByRedirect(),
      // Holds the other tabs' changes from the send until erasing ends.
      signOut: (options) => signOut({ auth, local, otherTabs }, options),
      otherTabs,
    };
    stores.set(userId, created);
    return created;
  };
}

// Decided at build time, so this is never shipped in a production build.
if (import.meta.env.MODE === "emulator") {
  const { connectToEmulators } = await import("./shared/firebase/emulators");
  connectToEmulators();
}

const authGateway = holdWhileEndingElsewhere(await createAuthGateway(), endingElsewhere);

// A sign-out cut short (page closed, or reloaded) left the account's copy on this device: clear
// it now, before anyone signs in, rather than on the next sign-in.
if (import.meta.env.MODE !== "e2e" && markedForClearing()) {
  void import("./shared/firebase/firestore").then(({ firestore }) => firestore());
}

// Loaded once someone is signed in, not before the first paint: the sign-in screen needs neither
// Firestore nor the signed-in app's screens.
const signedIn = createStoresLoad(async () => {
  const [storesFor, { SignedInApp }, { AccountMenu }] = await Promise.all([
    createStoresFactory(authGateway),
    import("./app/SignedInApp"),
    import("./auth/ui/AccountMenu"),
  ]);
  return { storesFor, SignedInApp, AccountMenu };
});

createRoot(root).render(
  <StrictMode>
    <I18nProvider store={localStorageLanguageStore} browserLanguages={navigator.languages}>
      <InstallProvider controller={install} dismissals={localStorageInstallDismissals}>
        <UpdateProvider updater={updates}>
          <AuthGate gateway={authGateway}>
            <StoresLoader load={signedIn}>
              {({ storesFor, SignedInApp, AccountMenu }) => (
                <SignedInApp
                  timer={timer}
                  storesFor={storesFor}
                  pendingAdd={pendingAdd}
                  account={(signOut) => <AccountMenu signOut={signOut} />}
                />
              )}
            </StoresLoader>
          </AuthGate>
        </UpdateProvider>
      </InstallProvider>
    </I18nProvider>
  </StrictMode>,
);
