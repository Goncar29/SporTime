import { useMemo, type ReactNode } from "react";
import type { OtherTabsActivity } from "../account/application/ports";
import type { SignOutOptions, SignOutResult } from "../account/application/signOut";
import { useOtherTabs } from "../account/ui/useOtherTabs";
import { useSignOut, type AccountSignOut } from "../account/ui/useSignOut";
import { AuthFailure, type User } from "../auth/domain/user";
import { useAuth } from "../auth/ui/AuthGate";
import type { BodyLog } from "../body/application/ports";
import type { ContactStore } from "../contacts/application/ports";
import type { DirectoryListing } from "../directory/application/ports";
import type { HistoryLog, MuscleCorrections, WeightSteps } from "../history/application/ports";
import type { RoutineLibrary, SeenRoutines } from "../routines/application/ports";
import type { PendingAdd } from "../share/application/ports";
import type { BlockedSenders, InboxReceiving, RoutineSharing } from "../sharing/application/ports";
import type { TimerInProgressStore } from "../timer/application/ports";
import type { TrainingInProgressStore } from "../training/application/ports";
import type { WorkoutLibrary } from "../workouts/application/ports";
import { App, type TimerDependencies } from "./App";

export interface UserStores {
  workouts: WorkoutLibrary;
  history: HistoryLog;
  /**
   * Body weight and measurements, one entry per day (T2, S8); erased with the account. None where
   * the body log is not offered.
   */
  body?: BodyLog;
  /**
   * The muscles the user set for their exercises (muscle-map D8, D9); erased with the account, and
   * from this device on sign-out. None where they cannot be set.
   */
  muscleCorrections?: MuscleCorrections;
  /**
   * The weight step the user chose for each exercise (next-weight D7, D9); erased with the
   * account, and from this device on sign-out. None where they cannot be chosen.
   */
  weightSteps?: WeightSteps;
  routines: RoutineLibrary;
  /** Who the user keeps as contacts; erased with the account and from this device on sign-out. */
  contacts: ContactStore;
  /**
   * Whether the signed-in user can be found by email, which needs their Google profile; none
   * where the directory is not offered.
   */
  directoryFor?: (user: User) => DirectoryListing;
  /**
   * Sends copies of routines to contacts as the signed-in user; none where sharing is not
   * offered. Never queued: it needs a connection.
   */
  sharingFor?: (user: User) => RoutineSharing;
  /**
   * Moves the routines contacts sent from the inbox into `routines`; none where receiving is
   * not offered.
   */
  receiving?: InboxReceiving;
  /**
   * Which received routines were seen on this device, erased with it on sign-out; none where
   * nothing is marked new.
   */
  seenRoutines?: SeenRoutines;
  /**
   * The training in progress, kept on this device and erased with it on sign-out (T11, S13);
   * none where a training is not kept.
   */
  trainingInProgress?: TrainingInProgressStore;
  /**
   * The timers in progress, kept on this device and erased with it on sign-out (gym-mode D1); none
   * where a timer is not kept.
   */
  timerInProgress?: TimerInProgressStore;
  /**
   * Who the user blocked from sending them routines; erased with the account, and from this
   * device on sign-out. None where blocking is not offered.
   */
  blocked?: BlockedSenders;
  deleteAccount: () => Promise<void>;
  deletionConfirmedByRedirect: () => Promise<boolean>;
  /** Sends what is pending, then signs out and erases this device's copy of the account. */
  signOut: (options?: SignOutOptions) => Promise<SignOutResult>;
  /** What the account's other open tabs are doing; none where tabs cannot be told apart. */
  otherTabs?: OtherTabsActivity;
}

interface SignedInAppProps {
  timer: TimerDependencies;
  storesFor: (userId: string) => UserStores;
  /** Who is signed in, with the sign-out button driven by `signOut`. */
  account?: (signOut: AccountSignOut) => ReactNode;
  reload?: () => void;
  /** A contact QR opened before signing in, offered once the app shows. */
  pendingAdd?: PendingAdd;
}

const reloadPage = () => {
  location.reload();
};

export function SignedInApp({
  timer,
  storesFor,
  account,
  reload = reloadPage,
  pendingAdd,
}: SignedInAppProps) {
  const { user, reportFailure } = useAuth();
  const stores = useMemo(() => storesFor(user.id), [storesFor, user.id]);
  const { id, name, email, photoUrl } = user;
  const directory = useMemo(
    () => stores.directoryFor?.({ id, name, email, photoUrl }),
    [stores, id, name, email, photoUrl],
  );
  const sharing = useMemo(
    () => stores.sharingFor?.({ id, name, email, photoUrl }),
    [stores, id, name, email, photoUrl],
  );
  const signOut = useSignOut({ signOut: (options) => stores.signOut(options), reload });
  const otherTabs = useOtherTabs(stores.otherTabs);
  const deleteAccount = () =>
    stores.deleteAccount().then(
      // Its other tabs were told the account is gone, and so was this page, which would refuse
      // every later change, even of another account signed in here: start afresh.
      reload,
      (error: unknown) => {
        if (error instanceof AuthFailure && error.kind === "sessionEnded") {
          reportFailure(error.kind);
        }
        throw error;
      },
    );
  // The key drops everything held in memory when the account changes.
  return (
    <App
      key={user.id}
      timer={timer}
      account={account?.(signOut)}
      signingOut={signOut.signingOut}
      otherTabs={otherTabs}
      workouts={stores.workouts}
      history={stores.history}
      body={stores.body}
      muscleCorrections={stores.muscleCorrections}
      weightSteps={stores.weightSteps}
      routines={stores.routines}
      directory={directory}
      contactStore={stores.contacts}
      ownEmail={email}
      accountCreatedAt={user.createdAt ?? null}
      pendingAdd={pendingAdd}
      sharing={sharing}
      receiving={stores.receiving}
      seenRoutines={stores.seenRoutines}
      trainingInProgress={stores.trainingInProgress}
      timerInProgress={stores.timerInProgress}
      blocked={stores.blocked}
      deleteAccount={deleteAccount}
      deletionConfirmedByRedirect={stores.deletionConfirmedByRedirect}
    />
  );
}
