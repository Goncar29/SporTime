# Firestore rules

How the security rules protect each account's data. The rules are in [`firestore/firestore.rules`](../firestore/firestore.rules); `vp run test:rules` tests them on the emulator.

> **Deploy the rules before the app that needs them.** Older rules refuse what they do not know: a new kind of document, a new field, and the deletion of an account that has to read a new collection.

## Overview

Each user can only read and write their own workouts, history, routines, body log, muscle corrections, weight steps and contacts, and every document's shape is validated.

## History sessions

History sessions never change, except that the owner may replace a routine session with its edited version, which must stay a routine session and carry a new `editedAt` (at or after `finishedAt`); timer sessions stay immutable.

## Supersets and circuits

A routine and a shared copy may also hold `groups`, one string of `stage:first-last:rounds:rest` per superset or circuit joined by `;` (stage 0 to 9, exercises 0 to 14, 1 to 20 rounds, 0 to 3600 s of rest, at most 70), checked by a strict pattern; exercise lines keep their format, so an older app still reads every exercise.

## Directory and contacts

- One exception to that is the opt-in directory: a signed-in user can read a single entry (uid, Google name and photo) by its exact email, never list them, and only the owner of that verified email can write or remove it.
- Contacts keep a copy of that entry; deleting the account removes the user's contacts and their own directory entry.

## Sending a routine

- A user may also write a copy of a routine into a contact's inbox (`users/{recipient}/inbox/{copyId}`): only to someone in their contacts who can still be found by email (the directory entry under the email that contact holds still names the recipient, so turning the switch off or deleting the account stops new copies), with their Google name, photo and verified email taken from their sign-in, checked more strictly than one's own routines, and never changed once sent.
- The app checks a copy the same way before sending it, and sends it in a one-attempt transaction, so it is never queued offline nor resent after a lost answer.

## Receiving a routine

- The recipient's app turns each copy into one of their routines under the copy's id (so receiving it twice writes one routine), keeping the sender's uid, name, email and Google photo (when there is one) as `receivedFrom` (the uid is the one the inbox rules bound to the copy's writer), which the routine rules check too.
- It writes the routine in one server transaction that creates it only if no routine with that id exists, so nothing is ever held on the device to be sent later: offline nothing is written, and an edit made on another device is never overwritten.
- It deletes the copy only once the server holds the routine.
- A copy it cannot open is shown to the user by its sender (to delete it or block them), or deleted when it names no sender.
- Deleting a received routine also deletes its copy if one is still in the inbox, in the same write, so it does not come back.
- Deleting the account also erases the inbox.

## Blocked people

- Each user also keeps who they blocked (`users/{uid}/blocked/{sender uid}`: exactly the name and email shown when blocking, owner only, kept through the outbox like contacts); the inbox refuses every copy from a sender the recipient blocked, which the sender sees as an ordinary refusal, and the app deletes, instead of receiving, a copy such a sender left before the block.
- Deleting the account erases the blocked list too.

## Muscle corrections

The muscles a user set for an exercise are kept at `users/{uid}/exerciseMuscles/{exercise key}` (owner only, through the outbox like the body log): exactly `primary` and `secondary`, lists of the 16 known muscle groups with at least one in total and none repeated or in both, and `updatedAt`, the server's time; deleting the account erases them, and an export does not include them.

## Weight steps

The weight step a user chooses for an exercise, instead of 2.5 kg or 5 lb, is kept the same way at `users/{uid}/weightSteps/{exercise key}`: exactly `step` (above 0, at most 100, at most one decimal), `unit` (`kg` or `lb`) and `updatedAt`; going back to the default deletes it, and so does deleting the account.

## Seen routines

Which received routines were already seen is kept in this browser only and erased on sign-out.
