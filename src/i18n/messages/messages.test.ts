// @vitest-environment node
import { describe, expect, it } from "vite-plus/test";
import { CONTACT_LIMITS } from "../../contacts/domain/contact";
import { MODES } from "../../workouts/domain/workout";
import { MESSAGES } from "./index";

describe.each(["en", "es"] as const)("%s messages", (language) => {
  const messages = MESSAGES[language];

  it("name and describe every workout mode", () => {
    for (const { id } of MODES) {
      expect(messages.modes[id].label).not.toBe("");
      expect(messages.modes[id].description).not.toBe("");
    }
  });

  it("name every setting of every mode", () => {
    for (const mode of MODES) {
      for (const field of mode.fields) {
        expect(messages.fields[field.id]).not.toBe("");
      }
    }
  });
});

it("Spanish is actually translated", () => {
  expect(MESSAGES.es.start).toBe("Iniciar");
  expect(MESSAGES.es.round(1, 8)).toBe("Ronda 1/8");
  expect(MESSAGES.es.phases.setRest).toBe("Descanso entre series");
});

it("Spanish names routines and their stages", () => {
  expect(MESSAGES.es.routines).toBe("Rutinas");
  expect(MESSAGES.es.newRoutine).toBe("Nueva rutina");
  expect(MESSAGES.es.stageNumber(1)).toBe("Etapa 1");
  expect(MESSAGES.es.stageCount(1)).toBe("1 etapa");
  expect(MESSAGES.es.stageCount(3)).toBe("3 etapas");
  expect(MESSAGES.en.stageCount(1)).toBe("1 stage");
  expect(MESSAGES.en.stageCount(0)).toBe("No stages");
});

it("Spanish names the routine view and its table columns", () => {
  expect(MESSAGES.es.noStagesYet).toBe("Sin etapas");
  expect(MESSAGES.es.exerciseColumn).toBe("Ejercicio");
  expect(MESSAGES.es.reps).toBe("Repeticiones");
  expect(MESSAGES.es.restTime).toBe("Pausa");
  expect(MESSAGES.es.weight).toBe("Peso");
});

it("Spanish names an exercise's link and its button", () => {
  expect(MESSAGES.es.exerciseLink).toBe("Enlace");
  expect(MESSAGES.es.viewLinkTo("youtube.com")).toBe("Ver youtube.com");
  expect(MESSAGES.es.viewExerciseLink("youtube.com", "Remo")).toBe("Ver youtube.com (Remo)");
  // The link shows only an icon: no visible text to translate.
  expect("viewLink" in MESSAGES.es).toBe(false);
  expect(MESSAGES.en.viewLinkTo("youtube.com")).toBe("View youtube.com");
  expect(MESSAGES.en.viewExerciseLink("youtube.com", "Row")).toBe("View youtube.com (Row)");
  expect("openLink" in MESSAGES.es).toBe(false);
  expect("openExerciseLink" in MESSAGES.en).toBe(false);
});

it("names the switch to be found by email", () => {
  expect(MESSAGES.es.findByEmail).toBe("Permitir que me encuentren por email");
  expect(MESSAGES.en.findByEmail).toBe("Let people find me by email");
});

describe("contacts messages", () => {
  const refusals = ["invalidEmail", "notListed", "self", "duplicate", "full", "offline"] as const;

  it.each(["en", "es"] as const)("%s explains every refusal", (language) => {
    const messages = MESSAGES[language];
    expect(Object.keys(messages.contactRefusals).sort()).toEqual([...refusals].sort());
    for (const kind of refusals) expect(messages.contactRefusals[kind]).not.toBe("");
    // Who is not listed must turn the switch on, named as Profile names it.
    expect(messages.contactRefusals.notListed).toContain(messages.findByEmail);
    expect(messages.contactRefusals.full).toContain(String(CONTACT_LIMITS.contacts));
    expect(messages.noContacts).toContain(messages.findByEmail);
  });

  it("has the same contact messages in English and Spanish", () => {
    const contactKeys = (language: "en" | "es") =>
      Object.keys(MESSAGES[language])
        .filter((key) => /contact/i.test(key))
        .sort();
    expect(contactKeys("es")).toEqual(contactKeys("en"));
    expect(contactKeys("en").length).toBeGreaterThan(5);
    for (const key of contactKeys("es")) {
      expect(MESSAGES.es[key as keyof typeof MESSAGES.es]).not.toEqual(
        MESSAGES.en[key as keyof typeof MESSAGES.en],
      );
    }
  });

  it("Spanish names contacts and counts them out of the limit", () => {
    const max = CONTACT_LIMITS.contacts;
    expect(MESSAGES.es.contacts).toBe("Contactos");
    expect(MESSAGES.es.contactCount(3, max)).toBe(`3 de ${max} contactos`);
    expect(MESSAGES.en.contactCount(1, max)).toBe(`1 of ${max} contacts`);
    expect(MESSAGES.es.removeContact("Ana")).toBe("Quitar Ana");
    expect(MESSAGES.en.confirmRemoveContact("Ana")).toBe("Remove Ana from your contacts?");
  });

  it("counts contacts on the Profile menu, with a spoken name", () => {
    expect(MESSAGES.es.contactsMenuItem(3)).toBe("Contactos · 3");
    expect(MESSAGES.en.contactsMenuItem(3)).toBe("Contacts · 3");
    expect(MESSAGES.es.contactsMenuLabel(1)).toBe("Contactos, 1 contacto");
    expect(MESSAGES.es.contactsMenuLabel(3)).toBe("Contactos, 3 contactos");
    expect(MESSAGES.en.contactsMenuLabel(1)).toBe("Contacts, 1 contact");
    expect(MESSAGES.en.contactsMenuLabel(0)).toBe("Contacts, 0 contacts");
  });

  it("says on the Contacts screen that the switch lets others add you", () => {
    // And send you routines (T29 W1), pinned with the other post-review texts below.
    expect(MESSAGES.es.findByEmailContactsHint).toMatch(
      /^Actívalo para que otros puedan agregarte como contacto/,
    );
    expect(MESSAGES.en.findByEmailContactsHint).toMatch(
      /^Turn it on so others can add you as a contact/,
    );
  });

  it("names a contact the server refused to save, and whether it is still listed", () => {
    expect(MESSAGES.es.contactNotSaved("Ana", true)).toBe(
      "No pudimos guardar a Ana en el servidor; por ahora sigue en tu lista.",
    );
    expect(MESSAGES.es.contactNotSaved("Ana", false)).toBe(
      "No pudimos guardar a Ana en el servidor, así que no está en tu lista.",
    );
    expect(MESSAGES.en.contactNotSaved("Ana", false)).toBe(
      "We couldn't save Ana on the server, so they are not in your list.",
    );
  });
});

it("explains a link to the local network or an IP address in both languages", () => {
  expect(MESSAGES.en.localLink).toBe("Use a website link, not a local network or IP address.");
  expect(MESSAGES.es.localLink).toBe(
    "Usa el enlace de un sitio web, no una dirección de red local o IP.",
  );
});

describe("sharing a routine (T25, S12)", () => {
  it("asks to confirm, naming the routine and every recipient in a list", () => {
    expect(MESSAGES.es.confirmShare("Piernas", ["Beto", "Ana"])).toBe(
      '¿Enviar "Piernas" a Beto y Ana?',
    );
    expect(MESSAGES.es.confirmShare("Piernas", ["Beto"])).toBe('¿Enviar "Piernas" a Beto?');
    expect(MESSAGES.en.confirmShare("Legs", ["Beto", "Ana", "Carla"])).toBe(
      'Send "Legs" to Beto, Ana, and Carla?',
    );
  });

  it("says sharing needs a connection, in the app's tone", () => {
    expect(MESSAGES.es.shareNeedsConnection).toBe("Necesitas conexión para compartir.");
    expect(MESSAGES.en.shareNeedsConnection).toBe("You need a connection to share.");
    expect(MESSAGES.es.share).toBe("Compartir");
    expect(MESSAGES.es.shareRoutine("Piernas")).toBe("Compartir Piernas");
  });

  it("names what to fix: the routine, a stage or an exercise of a stage", () => {
    expect(MESSAGES.es.shareProblem({ kind: "routineName" })).toMatch(
      /^Revisa el nombre de la rutina/,
    );
    expect(MESSAGES.es.shareProblem({ kind: "stageNotes", stage: 2 })).toMatch(
      /^Revisa los comentarios de la etapa 2/,
    );
    expect(
      MESSAGES.es.shareProblem({
        kind: "exercise",
        field: "link",
        stage: 1,
        exercise: 2,
        exerciseName: "Remo",
      }),
    ).toMatch(/^Revisa el enlace del ejercicio "Remo" de la etapa 1:/);
    expect(
      MESSAGES.en.shareProblem({ kind: "exercise", field: "reps", stage: 3, exercise: 2 }),
    ).toMatch(/^Check the reps of exercise 2 of stage 3:/);
    expect(MESSAGES.en.shareProblem({ kind: "senderName" })).toContain("100");
  });

  it.each(["en", "es"] as const)("%s explains every problem and outcome", (language) => {
    const messages = MESSAGES[language];
    const fields = ["name", "reps", "rest", "weight", "notes", "link", "empty"] as const;
    const texts = [
      messages.shareProblem({ kind: "senderName" }),
      messages.shareProblem({ kind: "senderEmail" }),
      messages.shareProblem({ kind: "routineName" }),
      messages.shareProblem({ kind: "routineNotes" }),
      messages.shareProblem({ kind: "tooManyStages" }),
      messages.shareProblem({ kind: "stageName", stage: 1 }),
      messages.shareProblem({ kind: "stageNotes", stage: 1 }),
      messages.shareProblem({ kind: "emptyStage", stage: 1 }),
      messages.shareProblem({ kind: "tooManyExercises", stage: 1 }),
      ...fields.map((field) =>
        messages.shareProblem({ kind: "exercise", field, stage: 1, exercise: 1 }),
      ),
      ...Object.values(messages.shareOutcomes),
    ];
    expect(new Set(texts).size).toBe(texts.length);
    for (const text of texts) expect(text).not.toBe("");
    expect(Object.keys(messages.shareOutcomes).sort()).toEqual(
      ["failed", "mayHaveArrived", "offline", "refused", "sent"].sort(),
    );
  });

  it("never calls an answer that was lost a failure", () => {
    expect(MESSAGES.es.shareOutcomes.mayHaveArrived).toMatch(/^Puede que haya llegado/);
    expect(MESSAGES.en.shareOutcomes.mayHaveArrived).toMatch(/^It may have arrived/);
  });

  it("has the same sharing messages in English and Spanish", () => {
    const shareKeys = (language: "en" | "es") =>
      Object.keys(MESSAGES[language])
        .filter((key) => /share/i.test(key))
        .sort();
    expect(shareKeys("es")).toEqual(shareKeys("en"));
  });
});

it("names routines received from contacts among the data kept and deleted (T26, S12)", () => {
  expect(MESSAGES.en.receivedFrom("Ana", "ana@example.com")).toBe(
    "Received from Ana (ana@example.com)",
  );
  expect(MESSAGES.en.receivedFrom(null, "ana@example.com")).toBe("Received from ana@example.com");
  expect(MESSAGES.es.receivedFrom("Ana", "ana@example.com")).toBe(
    "Recibida de Ana (ana@example.com)",
  );
  expect(MESSAGES.es.receivedFrom(null, "ana@example.com")).toBe("Recibida de ana@example.com");
  expect(MESSAGES.en.deleteAccountWarning).toContain(
    "your routines, including those contacts sent you,",
  );
  expect(MESSAGES.es.deleteAccountWarning).toContain(
    "tus rutinas, también las que te enviaron tus contactos,",
  );
  const kept = (language: "en" | "es") => MESSAGES[language].privacySections[0]!.body;
  const removed = (language: "en" | "es") => MESSAGES[language].privacySections.at(-1)!.body;
  expect(kept("en")).toContain("Routines a contact sends you are saved among yours");
  expect(kept("es")).toContain("Las rutinas que te envía un contacto se guardan entre las tuyas");
  expect(removed("en")).toContain("your routines, including those contacts sent you,");
  expect(removed("es")).toContain("tus rutinas, también las que te enviaron tus contactos,");
});

it("names the button that shows more of a long list (T38)", () => {
  expect(MESSAGES.en.showMore).toBe("Show more");
  expect(MESSAGES.es.showMore).toBe("Ver más");
});

it("names new received routines on the list and the Profile menu (T27, S7)", () => {
  expect(MESSAGES.en.newRoutineMark).toBe("New");
  expect(MESSAGES.es.newRoutineMark).toBe("Nueva");
  expect(MESSAGES.en.routinesMenuItem(2)).toBe("Routines · 2 new");
  expect(MESSAGES.en.routinesMenuItem(1)).toBe("Routines · 1 new");
  expect(MESSAGES.es.routinesMenuItem(2)).toBe("Rutinas · 2 nuevas");
  expect(MESSAGES.es.routinesMenuItem(1)).toBe("Rutinas · 1 nueva");
  expect(MESSAGES.en.routinesMenuLabel(2)).toBe("Routines, 2 new routines");
  expect(MESSAGES.en.routinesMenuLabel(1)).toBe("Routines, 1 new routine");
  expect(MESSAGES.es.routinesMenuLabel(2)).toBe("Rutinas, 2 rutinas nuevas");
  expect(MESSAGES.es.routinesMenuLabel(1)).toBe("Rutinas, 1 rutina nueva");
});

it("names blocking a sender, and says received routines stay (T27, S7)", () => {
  expect(MESSAGES.en.blockSender("Ana", "ana@example.com")).toBe("Block Ana (ana@example.com)");
  expect(MESSAGES.en.blockSender(null, "ana@example.com")).toBe("Block ana@example.com");
  expect(MESSAGES.es.blockSender("Ana", "ana@example.com")).toBe(
    "Bloquear a Ana (ana@example.com)",
  );
  expect(MESSAGES.es.blockSender(null, "ana@example.com")).toBe("Bloquear a ana@example.com");
  expect(MESSAGES.en.confirmBlockSender("Ana", "ana@example.com")).toBe(
    "Block Ana (ana@example.com)?",
  );
  expect(MESSAGES.es.confirmBlockSender("Ana", "ana@example.com")).toBe(
    "¿Bloquear a Ana (ana@example.com)?",
  );
  for (const language of ["en", "es"] as const) {
    const messages = MESSAGES[language];
    expect(messages.blockSenderNote).not.toBe("");
    for (const text of [
      messages.blockAction,
      messages.blocked,
      messages.noBlocked,
      messages.unblock,
      messages.unblockSender("Ana"),
      messages.blockFailed,
      messages.unblockFailed,
      messages.loadBlockedFailed,
      messages.senderBlocked("Ana", "ana@example.com"),
    ]) {
      expect(text).not.toBe("");
    }
  }
  expect(MESSAGES.en.blockSenderNote).toMatch(/won't be able to send you routines/);
  expect(MESSAGES.en.blockSenderNote).toMatch(/already received stay/);
  expect(MESSAGES.es.blockSenderNote).toMatch(/no podrá enviarte rutinas/i);
  expect(MESSAGES.es.blockSenderNote).toMatch(/ya recibiste se quedan/);
  expect(MESSAGES.es.blocked).toBe("Bloqueados");
  expect(MESSAGES.en.blocked).toBe("Blocked");
  expect(MESSAGES.es.unblock).toBe("Desbloquear");
  expect(MESSAGES.en.unblock).toBe("Unblock");
  // The sender learns only that a copy was refused, never that they were blocked.
  for (const language of ["en", "es"] as const) {
    expect(MESSAGES[language].shareOutcomes.refused).not.toMatch(/block|bloque/i);
  }
});

it("names the blocked list among the data kept and deleted (T27)", () => {
  const kept = (language: "en" | "es") => MESSAGES[language].privacySections[0]!.body;
  const device = (language: "en" | "es") => MESSAGES[language].privacySections[2]!.body;
  const removed = (language: "en" | "es") => MESSAGES[language].privacySections.at(-1)!.body;
  expect(kept("en")).toMatch(/people you block/);
  expect(kept("es")).toMatch(/personas que bloqueas/);
  expect(device("en")).toMatch(/received routines you have already seen/);
  expect(device("es")).toMatch(/rutinas recibidas que ya viste/);
  expect(removed("en")).toMatch(/the people you blocked/);
  expect(removed("es")).toMatch(/las personas que bloqueaste/);
  expect(MESSAGES.en.deleteAccountWarning).toMatch(/the people you blocked/);
  expect(MESSAGES.es.deleteAccountWarning).toMatch(/las personas que bloqueaste/);
});

describe("post-review fixes (T29)", () => {
  const kept = (language: "en" | "es") => MESSAGES[language].privacySections[0]!.body;
  const removed = (language: "en" | "es") => MESSAGES[language].privacySections.at(-1)!.body;

  it("says routines you shared stay with their recipients, with your name, email and photo (S1)", () => {
    expect(removed("en")).toContain(
      "Routines you shared stay with the people you sent them to, with your Google name, email and photo.",
    );
    expect(removed("es")).toContain(
      "Las rutinas que compartiste se quedan con las personas a las que se las enviaste, con tu nombre, email y foto de Google.",
    );
    expect(MESSAGES.en.deleteAccountWarning).toContain(
      "Routines you shared stay with the people you sent them to, with your Google name, email and photo.",
    );
    expect(MESSAGES.es.deleteAccountWarning).toContain(
      "Las rutinas que compartiste se quedan con las personas a las que se las enviaste, con tu nombre, email y foto de Google.",
    );
  });

  it("says turning find-by-email off also stops receiving shared routines (W1)", () => {
    expect(MESSAGES.en.findByEmailHint).toContain("Turn it off and nobody can send you routines.");
    expect(MESSAGES.es.findByEmailHint).toContain(
      "Si lo desactivas, nadie podrá enviarte rutinas.",
    );
    expect(MESSAGES.en.findByEmailContactsHint).toBe(
      "Turn it on so others can add you as a contact and send you routines.",
    );
    expect(MESSAGES.es.findByEmailContactsHint).toBe(
      "Actívalo para que otros puedan agregarte como contacto y enviarte rutinas.",
    );
    expect(kept("en")).toContain("Turning it off also stops anyone from sending you routines.");
    expect(kept("es")).toContain("Al desactivarlo, nadie más puede enviarte rutinas.");
  });

  it("keeps received routines with the sender's Google name, email and photo (W3)", () => {
    expect(kept("en")).toContain(
      "Routines a contact sends you are saved among yours, with the Google name, email and photo they sent them with.",
    );
    expect(kept("es")).toContain(
      "Las rutinas que te envía un contacto se guardan entre las tuyas, con el nombre, el email y la foto de Google con que te las envió.",
    );
  });

  it("names a routine that could not be opened, by its sender, with Delete and Block (W5)", () => {
    expect(MESSAGES.en.unopenedRoutine("Ana", "ana@example.com")).toBe(
      "Ana (ana@example.com) sent you a routine that couldn't be opened.",
    );
    expect(MESSAGES.en.unopenedRoutine(null, "ana@example.com")).toBe(
      "ana@example.com sent you a routine that couldn't be opened.",
    );
    expect(MESSAGES.es.unopenedRoutine("Ana", "ana@example.com")).toBe(
      "Ana (ana@example.com) te envió una rutina que no se pudo abrir.",
    );
    expect(MESSAGES.es.unopenedRoutine(null, "ana@example.com")).toBe(
      "ana@example.com te envió una rutina que no se pudo abrir.",
    );
    expect(MESSAGES.en.deleteUnopenedRoutine("Ana", "ana@example.com")).toBe(
      "Delete the routine from Ana (ana@example.com)",
    );
    expect(MESSAGES.es.deleteUnopenedRoutine(null, "ana@example.com")).toBe(
      "Eliminar la rutina de ana@example.com",
    );
    expect(MESSAGES.en.blockSenderAction).toBe("Block sender");
    expect(MESSAGES.es.blockSenderAction).toBe("Bloquear remitente");
  });

  it("explains a sign-in email that cannot be sent with (W4)", () => {
    expect(MESSAGES.en.shareProblem({ kind: "senderEmail" })).toBe(
      "Your Google account has no verified email that can be sent with a routine (at most 254 characters, without control characters), so you can't share routines.",
    );
    expect(MESSAGES.es.shareProblem({ kind: "senderEmail" })).toBe(
      "Tu cuenta de Google no tiene un email verificado que se pueda enviar con una rutina (hasta 254 caracteres, sin caracteres de control), así que no puedes compartir rutinas.",
    );
  });
});

it("names the copy buttons under the QR codes and what copying did (S9)", () => {
  expect(MESSAGES.en.copy).toBe("Copy");
  expect(MESSAGES.es.copy).toBe("Copiar");
  expect(MESSAGES.en.copied).toBe("Copied");
  expect(MESSAGES.es.copied).toBe("Copiado");
  expect(MESSAGES.en.copyFailed).toBe("Couldn't copy. Select the text to copy it.");
  expect(MESSAGES.es.copyFailed).toBe("No se pudo copiar. Selecciona el texto para copiarlo.");
});

it("says a screen whose code did not load could not open, in the same voice (S10)", () => {
  expect(MESSAGES.en.screenLoadFailed).toBe(
    "Couldn't open this screen. Check your connection and try again.",
  );
  expect(MESSAGES.es.screenLoadFailed).toBe(
    "No se pudo abrir esta pantalla. Revisa tu conexión e inténtalo de nuevo.",
  );
});

it("says the weekly streak and the weight progress in both languages (T4, S4, S5)", () => {
  expect(MESSAGES.en.weeklyStreak(1)).toBe("1 week in a row");
  expect(MESSAGES.en.weeklyStreak(3)).toBe("3 weeks in a row");
  expect(MESSAGES.es.weeklyStreak(1)).toBe("1 semana seguida");
  expect(MESSAGES.es.weeklyStreak(3)).toBe("3 semanas seguidas");
  expect(MESSAGES.es.progress).toBe("Progreso");
  expect(MESSAGES.es.progressExercise).toBe("Ejercicio");
  expect(MESSAGES.es.progressSummary("Remo", "50 kg", "65 kg", 4)).toBe(
    "Remo: de 50 kg a 65 kg en 4 sesiones",
  );
  expect(MESSAGES.es.progressSummary("Remo", "65 kg", "65 kg", 1)).toBe("Remo: 65 kg en 1 sesión");
  expect(MESSAGES.en.progressSummary("Row", "65 kg", "65 kg", 1)).toBe("Row: 65 kg in 1 session");
  expect(MESSAGES.es.lastValue("65 kg")).toBe("Último: 65 kg");
  expect(MESSAGES.en.lastValue("65 kg")).toBe("Last: 65 kg");
  expect(MESSAGES.es.firstRecord("35 kg", "7 dic")).toBe(
    "Primera marca: 35 kg el 7 dic. Vuelve a entrenarlo para ver tu progreso.",
  );
  expect(MESSAGES.en.firstRecord("35 kg", "Dec 7")).toBe(
    "First record: 35 kg on Dec 7. Train it again to see your progress.",
  );
});

it("names the measures of the Progress chart and what each one lacks, in both languages (progress-over-time S2, D5-D7)", () => {
  expect(MESSAGES.en.chartView).toBe("Chart view");
  expect(MESSAGES.es.chartView).toBe("Vista del gráfico");
  for (const { chartView, historyView, progressMeasures, recordKinds } of Object.values(MESSAGES)) {
    expect(chartView).not.toBe(historyView);
    // The chart and the records below it call the same thing by the same name.
    expect(progressMeasures.oneRepMax).toBe(recordKinds.oneRepMax);
  }
  expect(MESSAGES.en.progressMeasures).toEqual({
    weight: "Weight",
    oneRepMax: "Estimated 1RM",
    volume: "Volume",
  });
  expect(MESSAGES.es.progressMeasures).toEqual({
    weight: "Peso",
    oneRepMax: "1RM estimado",
    volume: "Volumen",
  });
  expect(MESSAGES.en.progressCharted.oneRepMax("Row")).toBe("Row, estimated 1RM");
  expect(MESSAGES.es.progressCharted.volume("Remo")).toBe("Remo, volumen");
  expect(MESSAGES.en.onlyMeasured("Volume", "500 kg", "Dec 9")).toBe(
    "Volume: 500 kg on Dec 9. Train it again to see your progress.",
  );
  expect(MESSAGES.es.onlyMeasured("Volumen", "500 kg", "9 dic")).toBe(
    "Volumen: 500 kg el 9 dic. Vuelve a entrenarlo para ver tu progreso.",
  );
});

it("names a streak longer than what could be counted, and the progress window (T13, S15)", () => {
  expect(MESSAGES.en.weeklyStreakAtLeast(1)).toBe("1+ week in a row");
  expect(MESSAGES.en.weeklyStreakAtLeast(100)).toBe("100+ weeks in a row");
  expect(MESSAGES.es.weeklyStreakAtLeast(1)).toBe("1+ semana seguida");
  expect(MESSAGES.es.weeklyStreakAtLeast(100)).toBe("100+ semanas seguidas");
  expect(MESSAGES.en.progressWindow(100)).toBe("From your last 100 sessions");
  expect(MESSAGES.es.progressWindow(100)).toBe("De tus últimas 100 sesiones");
});

it("names duplicating a routine and its copy (T6, S8)", () => {
  expect(MESSAGES.en.duplicate).toBe("Duplicate");
  expect(MESSAGES.en.duplicateRoutine("Push")).toBe("Duplicate Push");
  expect(MESSAGES.en.copySuffix).toBe("(copy)");
  expect(MESSAGES.es.duplicate).toBe("Duplicar");
  expect(MESSAGES.es.duplicateRoutine("Piernas")).toBe("Duplicar Piernas");
  expect(MESSAGES.es.copySuffix).toBe("(copia)");
});

describe("training fixes and the training kept on the device (T10, T11, S12, S13)", () => {
  it("says them in Spanish too", () => {
    expect(MESSAGES.es.setLimitReached(20)).toBe("20 series es lo máximo por ejercicio.");
    expect(MESSAGES.en.setLimitReached(20)).toBe("20 sets is the most per exercise.");
    expect(MESSAGES.es.exerciseShown(2, 5, "Remo")).toBe("Ejercicio 2 de 5: Remo");
    expect(MESSAGES.es.finishTrainingQuestion).toBe("¿Terminar este entrenamiento?");
    expect(MESSAGES.es.logAndFinish).toBe("Anotarla y terminar");
    expect(MESSAGES.es.finishWithoutIt).toBe("Terminar sin ella");
    expect(MESSAGES.es.resumeTrainingOffer("Push")).toBe("¿Retomar tu entrenamiento de Push?");
  });

  it("names the training in progress among what this device keeps", () => {
    const device = (language: "en" | "es") => MESSAGES[language].privacySections[2]!.body;
    expect(device("en")).toMatch(/the training in progress/);
    expect(device("es")).toMatch(/el entrenamiento en curso/);
  });
});

it("names the record to beat and a new record (personal records T2, S2-S4)", () => {
  expect(MESSAGES.en.recordToBeat("65 kg · est. 1RM 80 kg")).toBe("Record: 65 kg · est. 1RM 80 kg");
  expect(MESSAGES.es.recordToBeat("65 kg · 1RM est. 80 kg")).toBe("Récord: 65 kg · 1RM est. 80 kg");
  expect(MESSAGES.en.recordOneRepMax("80 kg")).toBe("est. 1RM 80 kg");
  expect(MESSAGES.es.recordOneRepMax("80 kg")).toBe("1RM est. 80 kg");
  expect(MESSAGES.en.recordReps(15)).toBe("15 reps");
  expect(MESSAGES.en.recordReps(1)).toBe("1 rep");
  expect(MESSAGES.es.recordReps(15)).toBe("15 reps");
  expect(MESSAGES.es.recordReps(1)).toBe("1 rep");
  expect(MESSAGES.en.newRecord("Heaviest: 70 kg")).toBe("New record! Heaviest: 70 kg");
  expect(MESSAGES.es.newRecord("Mayor peso: 70 kg")).toBe("¡Récord nuevo! Mayor peso: 70 kg");
  expect(MESSAGES.en.recordKinds).toEqual({
    heaviest: "Heaviest",
    oneRepMax: "Estimated 1RM",
    mostReps: "Most reps",
  });
  expect(MESSAGES.es.recordKinds).toEqual({
    heaviest: "Mayor peso",
    oneRepMax: "1RM estimado",
    mostReps: "Más repeticiones",
  });
  expect(MESSAGES.en.beatenRecord("Heaviest", "70 kg")).toBe("Heaviest: 70 kg");
  expect(MESSAGES.es.beatenRecord("Mayor peso", "70 kg")).toBe("Mayor peso: 70 kg");
});

it("titles the list of personal records in History (personal records T3, S4)", () => {
  expect(MESSAGES.en.personalRecords).toBe("Personal records");
  expect(MESSAGES.es.personalRecords).toBe("Récords personales");
});

it("names the History calendar, its months and each trained day (calendar T2, S1, S2, D3)", () => {
  expect(MESSAGES.en.calendar).toBe("Calendar");
  expect(MESSAGES.es.calendar).toBe("Calendario");
  expect(MESSAGES.en.previousMonth).toBe("Previous month");
  expect(MESSAGES.es.previousMonth).toBe("Mes anterior");
  expect(MESSAGES.en.nextMonth).toBe("Next month");
  expect(MESSAGES.es.nextMonth).toBe("Mes siguiente");
  expect(MESSAGES.en.calendarDay("December 9", 1, 1)).toBe("December 9: 1 routine, 1 timer");
  expect(MESSAGES.en.calendarDay("December 9", 2, 0)).toBe("December 9: 2 routines");
  expect(MESSAGES.en.calendarDay("December 9", 0, 3)).toBe("December 9: 3 timers");
  expect(MESSAGES.es.calendarDay("9 de diciembre", 1, 1)).toBe("9 de diciembre: 1 rutina, 1 timer");
  expect(MESSAGES.es.calendarDay("9 de diciembre", 2, 0)).toBe("9 de diciembre: 2 rutinas");
  expect(MESSAGES.es.calendarDay("9 de diciembre", 0, 2)).toBe("9 de diciembre: 2 timers");
});

it("titles the sessions of the day chosen in the calendar (calendar T3, S3)", () => {
  expect(MESSAGES.en.sessionsOn("December 9")).toBe("Sessions on December 9");
  expect(MESSAGES.es.sessionsOn("9 de diciembre")).toBe("Sesiones del 9 de diciembre");
});

it("says body measurements are kept in the account, copied here and erased with it (body log T3, S8)", () => {
  const section = (language: "en" | "es", index: number) =>
    MESSAGES[language].privacySections.at(index)!.body;
  expect(section("en", 0)).toContain(
    "We also keep your saved workouts, routines, finished sessions, the body weight and measurements you log and the muscles you set for an exercise, so you can use them on any device.",
  );
  expect(section("es", 0)).toContain(
    "También guardamos tus entrenamientos guardados, tus rutinas, tus sesiones terminadas, el peso y las medidas corporales que anotas y los músculos que asignas a un ejercicio, para que puedas usarlos en cualquier dispositivo.",
  );
  expect(section("en", 2)).toContain("finished sessions, body measurements,");
  expect(section("es", 2)).toContain("sesiones terminadas, medidas corporales,");
  expect(section("en", 2)).toContain(
    "Your language choice, your sound settings, whether you use gym mode and your kg/cm or lb/in choice stay here.",
  );
  expect(section("es", 2)).toContain(
    "Tu idioma, tus ajustes de sonido, si usas el modo gimnasio y tu elección de kg/cm o lb/in se quedan aquí.",
  );
  expect(section("en", -1)).toContain("your finished sessions, your body weight and measurements,");
  expect(section("es", -1)).toContain("tus sesiones terminadas, tu peso y tus medidas corporales,");
  expect(MESSAGES.en.deleteAccountWarning).toContain(
    "the people you blocked, your body weight and measurements and",
  );
  expect(MESSAGES.es.deleteAccountWarning).toContain(
    "las personas que bloqueaste, tu peso y tus medidas corporales y",
  );
});

it("says the muscles set for an exercise are kept, copied here and erased with the account (muscle-map D10)", () => {
  const english = "the muscles you set for an exercise";
  const spanish = "los músculos que asignas a un ejercicio";
  // What we keep, on this device, and removing your data.
  for (const index of [0, 2, 4]) {
    expect(MESSAGES.en.privacySections[index]!.body).toContain(english);
    expect(MESSAGES.es.privacySections[index]!.body).toContain(spanish);
  }
  expect(MESSAGES.en.deleteAccountWarning).toContain(english);
  expect(MESSAGES.es.deleteAccountWarning).toContain(spanish);
  const deletion = (language: "en" | "es", name: string) =>
    MESSAGES[language].help.topics.data.steps.find((step) => step.startsWith(name));
  expect(deletion("en", "“Delete account”")).toContain(english);
  expect(deletion("es", "«Eliminar cuenta»")).toContain(spanish);
});

it("says the weight step chosen for an exercise is kept, copied here and erased with the account (next-weight D9)", () => {
  const english = "the weight step you choose for an exercise";
  const spanish = "el incremento de peso que eliges para un ejercicio";
  // What we keep, on this device, and removing your data.
  for (const index of [0, 2, 4]) {
    expect(MESSAGES.en.privacySections[index]!.body).toContain(english);
    expect(MESSAGES.es.privacySections[index]!.body).toContain(spanish);
  }
  expect(MESSAGES.en.deleteAccountWarning).toContain(english);
  expect(MESSAGES.es.deleteAccountWarning).toContain(spanish);
  const deletion = (language: "en" | "es", name: string) =>
    MESSAGES[language].help.topics.data.steps.find((step) => step.startsWith(name));
  expect(deletion("en", "“Delete account”")).toContain(english);
  expect(deletion("es", "«Eliminar cuenta»")).toContain(spanish);
});

it("says in both languages why an edit was not saved, and which one (durable-edits S4)", () => {
  const legs = "Legs";
  expect(MESSAGES.en.editUnmade(legs, "changed")).toBe(
    "We couldn't save your changes to Legs: it was changed elsewhere meanwhile, and that version stays. Check it, and edit it again if needed.",
  );
  expect(MESSAGES.en.editUnmade(legs, "gone")).toBe(
    "We couldn't save your changes to Legs: it was deleted elsewhere.",
  );
  expect(MESSAGES.en.editUnmade(legs, "refused")).toBe(
    "We couldn't save your changes to Legs: the server refused them.",
  );
  expect(MESSAGES.es.editUnmade("Piernas", "changed")).toBe(
    "No pudimos guardar tus cambios en Piernas: se cambió en otro lugar mientras tanto y esa versión queda. Revísala y, si hace falta, edítala de nuevo.",
  );
  expect(MESSAGES.es.editUnmade("Piernas", "gone")).toBe(
    "No pudimos guardar tus cambios en Piernas: se borró en otro lugar.",
  );
  expect(MESSAGES.es.editUnmade("Piernas", "refused")).toBe(
    "No pudimos guardar tus cambios en Piernas: el servidor los rechazó.",
  );
  expect(MESSAGES.en.sessionNamed(legs, "Dec 10")).toBe("Legs of Dec 10");
  expect(MESSAGES.es.sessionNamed("Piernas", "10 dic")).toBe("Piernas del 10 dic");
  expect(MESSAGES.en.failureChanged).toBe(
    "It was changed elsewhere meanwhile: that version stays, and yours was not saved.",
  );
  expect(MESSAGES.es.failureChanged).toBe(
    "Se cambió en otro lugar mientras tanto: esa versión queda y la tuya no se guardó.",
  );
});
