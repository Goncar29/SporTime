import { CONTACT_LIMITS } from "../../contacts/domain/contact";
import { ROUTINE_LIMITS } from "../../routines/domain/routine";
import type { ShareProblem } from "../../sharing/domain/sharedCopy";
import type { Messages } from "./types";

const names = new Intl.ListFormat("es", { type: "conjunction" });

/** Where an exercise is: by its name when it has one that can be shown, else by position. */
const exerciseIn = (problem: Extract<ShareProblem, { kind: "exercise" }>) =>
  problem.exerciseName === undefined
    ? `ejercicio ${problem.exercise} de la etapa ${problem.stage}`
    : `ejercicio "${problem.exerciseName}" de la etapa ${problem.stage}`;

function shareProblem(problem: ShareProblem): string {
  switch (problem.kind) {
    case "senderName":
      return "Tu nombre de Google tiene más de 100 caracteres o caracteres que no se pueden enviar. Cámbialo en tu cuenta de Google e inténtalo de nuevo.";
    case "senderEmail":
      return "Tu cuenta de Google no tiene un email verificado que se pueda enviar con una rutina (hasta 254 caracteres, sin caracteres de control), así que no puedes compartir rutinas.";
    case "routineName":
      return `Revisa el nombre de la rutina: debe empezar con un carácter visible y tener hasta ${ROUTINE_LIMITS.nameLength} caracteres.`;
    case "routineNotes":
      return `Revisa los comentarios de la rutina: deben empezar con un carácter visible y tener hasta ${ROUTINE_LIMITS.notesLength} caracteres.`;
    case "tooManyStages":
      return `Una rutina compartida puede tener hasta ${ROUTINE_LIMITS.stages} etapas.`;
    case "stageName":
      return `Revisa el nombre de la etapa ${problem.stage}: debe empezar con un carácter visible.`;
    case "stageNotes":
      return `Revisa los comentarios de la etapa ${problem.stage}: deben empezar con un carácter visible.`;
    case "emptyStage":
      return `La etapa ${problem.stage} está vacía: agrega un ejercicio, un nombre o comentarios.`;
    case "tooManyExercises":
      return `La etapa ${problem.stage} tiene más de ${ROUTINE_LIMITS.exercisesPerStage} ejercicios.`;
    case "exercise": {
      const where = exerciseIn(problem);
      switch (problem.field) {
        case "name":
          return `Revisa el nombre del ${where}: debe empezar con un carácter visible.`;
        case "notes":
          return `Revisa los comentarios del ${where}: deben empezar con un carácter visible.`;
        case "reps":
          return `Revisa las repeticiones del ${where}: escribe un número como 10 o un rango de menor a mayor, como 8 - 10.`;
        case "rest":
          return `Revisa la pausa del ${where}.`;
        case "weight":
          return `Revisa el peso del ${where}.`;
        case "link":
          return `Revisa el enlace del ${where}: debe ser la dirección de un sitio web que se pueda compartir, sin guiones bajos, con un puerto válido y un dominio real.`;
        case "empty":
          return `Revisa el ${where}: está vacío. Completa un campo o quítalo.`;
      }
    }
  }
}

export const es: Messages = {
  tagline: "Elige tu batalla.",
  language: "Idioma",
  modes: {
    stopwatch: {
      label: "Cronómetro",
      description: "Cuenta hacia arriba sin límite y registra vueltas.",
    },
    forTime: {
      label: "For Time",
      description: "Termina el trabajo lo más rápido posible, con un tiempo límite.",
    },
    amrap: { label: "AMRAP", description: "Tantas rondas como puedas en un tiempo fijo." },
    emom: { label: "EMOM", description: "Empieza tu trabajo al inicio de cada intervalo." },
    tabata: { label: "Tabata", description: "Esfuerzos cortos al máximo con descansos breves." },
    intervals: {
      label: "Intervalos",
      description: "Crea tus propios ciclos de trabajo y descanso.",
    },
  },
  fields: {
    prepare: "Prepárate",
    timeCap: "Tiempo límite",
    duration: "Duración",
    every: "Cada",
    work: "Trabajo",
    rest: "Descanso",
    rounds: "Rondas",
    sets: "Series",
    setRest: "Descanso entre series",
  },
  phases: {
    prepare: "Prepárate",
    work: "Trabajo",
    rest: "Descanso",
    setRest: "Descanso entre series",
  },
  increase: (field) => `Aumentar ${field}`,
  decrease: (field) => `Disminuir ${field}`,
  roundNames: "Nombres de las rondas",
  roundNamesHint:
    "Ponle nombre al trabajo de cada ronda, como Burpees. Una ronda vacía usa el nombre por defecto.",
  roundNameLabel: (round) => `Ronda ${round}`,
  start: "Iniciar",
  noLimit: "Sin límite",
  paused: "En pausa",
  round: (current, total) => `Ronda ${current}/${total}`,
  set: (current, total) => `Serie ${current}/${total}`,
  next: (phase) => `Sigue: ${phase}`,
  pause: "Pausa",
  resume: "Reanudar",
  exit: "Salir",
  skip: "Saltar",
  finish: "Terminar",
  lapMark: { action: "Vuelta", count: (total) => `Vueltas: ${total}` },
  roundMark: { action: "+1 Ronda", count: (total) => `Rondas: ${total}` },
  done: "¡Listo!",
  workoutComplete: "Entrenamiento completo",
  totalTime: "Tiempo total",
  setResult: (set, time) => `Serie ${set}: ${time}`,
  goAgain: "Repetir",
  newWorkout: "Nuevo entrenamiento",
  signInHeadline: "Cada segundo cuenta.",
  continueWithGoogle: "Continuar con Google",
  signingIn: "Abriendo Google…",
  signInDataNote: "Solo usamos tu nombre, correo y foto de perfil.",
  signInErrorNetwork:
    "Necesitas conexión para iniciar sesión. Inténtalo de nuevo cuando vuelvas a estar en línea.",
  signInErrorUnknown: "No pudimos iniciar tu sesión. Inténtalo de nuevo.",
  signOut: "Cerrar sesión",
  signingOut: "Cerrando sesión…",
  signOutFailed: "No pudimos cerrar tu sesión. Inténtalo de nuevo.",
  signingOutElsewhere: "Cerrando sesión en otra pestaña…",
  lostChangeSignedOutElsewhere: "No se pudo guardar: se cerró la sesión en otra pestaña.",
  deletingAccountElsewhere: "Borrando la cuenta en otra pestaña…",
  lostChangeAccountDeletedElsewhere: "No se pudo guardar: se borró la cuenta en otra pestaña.",
  unsentChanges: "Cambios sin enviar",
  unsentChangesWarning: "Tienes cambios sin enviar. Si cierras sesión ahora, se perderán.",
  stay: "Quedarme",
  signOutAnyway: "Cerrar sesión igual",
  savedWorkouts: "Entrenamientos guardados",
  workoutName: "Nombre del entrenamiento",
  saveWorkout: "Guardar",
  noSavedWorkouts: "Guarda aquí tu configuración para volver a usarla.",
  deleteWorkout: (name) => `Eliminar ${name}`,
  editWorkout: (name) => `Editar ${name}`,
  editingWorkout: (name) => `Editando «${name}»`,
  saveChanges: "Guardar cambios",
  confirmDeleteWorkout: (name) => `¿Eliminar "${name}"?`,
  confirmDelete: "Eliminar",
  cancel: "Cancelar",
  cannotBeUndone: "No se puede deshacer.",
  deleteSession: (when) => `Eliminar la sesión del ${when}`,
  routineSessionSummary: (exercises, sets) =>
    `${exercises} ${exercises === 1 ? "ejercicio" : "ejercicios"} · ${sets} ${sets === 1 ? "serie" : "series"}`,
  weeklyStreak: (weeks) => `${weeks} ${weeks === 1 ? "semana seguida" : "semanas seguidas"}`,
  weeklyStreakAtLeast: (weeks) =>
    `${weeks}+ ${weeks === 1 ? "semana seguida" : "semanas seguidas"}`,
  progressWindow: (sessions) => `De tus últimas ${sessions} sesiones`,
  progress: "Progreso",
  historyView: "Vista del historial",
  sessions: "Sesiones",
  calendar: "Calendario",
  previousMonth: "Mes anterior",
  nextMonth: "Mes siguiente",
  calendarDay: (date, routines, timers) =>
    `${date}: ${[
      routines > 0 && `${routines} ${routines === 1 ? "rutina" : "rutinas"}`,
      timers > 0 && `${timers} ${timers === 1 ? "timer" : "timers"}`,
    ]
      .filter(Boolean)
      .join(", ")}`,
  sessionsOn: (date) => `Sesiones del ${date}`,
  progressEmpty: "Registrá repeticiones o pesos en una rutina para ver tu progreso acá.",
  progressExercise: "Ejercicio",
  progressSummary: (name, from, to, sessions) =>
    sessions === 1
      ? `${name}: ${to} en 1 sesión`
      : `${name}: de ${from} a ${to} en ${sessions} sesiones`,
  lastWeight: (weight) => `Último: ${weight}`,
  firstRecord: (weight, day) =>
    `Primera marca: ${weight} el ${day}. Vuelve a entrenarlo para ver tu progreso.`,
  confirmDeleteSession: "¿Eliminar esta sesión?",
  deleteSessionFailed: "No pudimos eliminar esa sesión.",
  saveFailed: "No pudimos guardarlo en tu cuenta. Inténtalo de nuevo.",
  sessionSaveFailed: "No pudimos guardar tu última sesión en tu cuenta.",
  loadWorkoutsFailed: "No pudimos cargar tus entrenamientos guardados.",
  failureNotFound: "Ese entrenamiento ya no existe: se borró en otro dispositivo.",
  failureDenied: "El servidor rechazó el cambio. Actualiza la app; si sigue pasando, escríbenos.",
  failureSessionEnded: "Tu sesión venció. Vuelve a iniciar sesión.",
  failureOffline: "No hay conexión con el servidor. Prueba de nuevo en un rato.",
  failureBusy: "Demasiados intentos seguidos. Espera un momento.",
  history: "Historial",
  sections: "Secciones",
  tabTimer: "Timer",
  tabSaved: "Guardados",
  profile: "Perfil",
  installTitle: "Instalar Sportime",
  installOffer: "Instala Sportime en tu celular",
  installIosSteps: "Para instalarla, toca Compartir y luego «Agregar a inicio».",
  install: "Instalar",
  notNow: "Ahora no",
  installApp: "Instalar app",
  historyEmpty: "Todavía no hay entrenamientos terminados.",
  loadHistoryFailed: "No pudimos cargar tu historial.",
  back: "Volver",
  loading: "Cargando…",
  showMore: "Ver más",
  settings: "Configuración",
  soundSettings: "Ajuste de sonidos",
  soundOptions: {
    voice: "Avisos por voz",
    beforeVoice: "Pitido antes de la voz",
    countdown: "Cuenta 3-2-1",
    tenSecondsLeft: "Quedan 10 segundos",
    halfway: "Mitad",
    intervalName: "Nombre de intervalo",
    intervalSound: "Sonido de intervalo",
  },
  soundVolume: "Volumen",
  voiceNote: "La voz es la de tu dispositivo. Si no tiene ninguna disponible, escucharás tonos.",
  voiceUnavailable:
    "Este navegador no tiene una voz para este idioma, así que escucharás tonos. Prueba con otro navegador o en tu teléfono.",
  spokenTenSecondsLeft: "Quedan 10 segundos",
  spokenHalfway: "Mitad",
  spokenFinish: "Entrenamiento terminado",
  privacy: "Privacidad",
  privacySections: [
    {
      heading: "Qué guardamos",
      body: "De tu cuenta de Google usamos tu nombre, correo y foto de perfil, para mostrar quién inició sesión. También guardamos tus entrenamientos guardados, tus rutinas, tus sesiones terminadas y el peso y las medidas corporales que anotas, para que puedas usarlos en cualquier dispositivo. Las rutinas que te envía un contacto se guardan entre las tuyas, con el nombre, el email y la foto de Google con que te las envió. Tus contactos, las personas que agregas con el email por el que permiten que las encuentren, se guardan con ese email y el nombre y la foto de Google que publicaron, y solo tú puedes verlos. Las personas que bloqueas, desde una rutina que te enviaron, se guardan con el nombre y el email de Google de esa rutina, y también solo tú puedes verlas. Si activas Permitir que me encuentren por email, en Perfil, quien haya iniciado sesión y escriba tu email exacto podrá encontrarte y ver tu nombre y foto de Google, y tus contactos podrán enviarte rutinas; las direcciones nunca se muestran en una lista. Al desactivarlo, nadie más puede enviarte rutinas. Tu QR de contacto, en Perfil, contiene tu email, así que quien lo escanee lo verá.",
    },
    {
      heading: "Dónde se guarda",
      body: "Tu cuenta y tus datos se guardan en Google Firebase. Cada cuenta solo puede acceder a sus propios datos, salvo ese nombre y esa foto mientras permitas que te encuentren por email.",
    },
    {
      heading: "En este dispositivo",
      body: "Mientras la sesión está abierta, este navegador conserva tu nombre, correo y dirección de la foto, una copia de tus entrenamientos guardados, rutinas, sesiones terminadas, medidas corporales, contactos y personas bloqueadas, una marca de las rutinas recibidas que ya viste, el entrenamiento en curso, y lo que aún no se haya enviado, para que la app funcione sin conexión. Todo eso se borra de este dispositivo al cerrar sesión: lo que falte enviar se envía antes, y si no se puede, la app avisa antes de borrarlo. Tu idioma, tus ajustes de sonido y tu elección de kg/cm o lb/in se quedan aquí.",
    },
    {
      heading: "Lo que no hacemos",
      body: "No usamos analítica ni publicidad, y no vendemos tus datos. Tu foto de perfil se carga directamente desde Google.",
    },
    {
      heading: "Eliminar tus datos",
      body: "Eliminar cuenta, en la pantalla principal, borra de forma permanente tu cuenta, tus entrenamientos guardados, tus rutinas, también las que te enviaron tus contactos, tus sesiones terminadas, tu peso y tus medidas corporales, tus contactos, las personas que bloqueaste y tu nombre y foto de la búsqueda por email. Quien te haya agregado como contacto conserva el nombre, la foto y el email que vio entonces. Las rutinas que compartiste se quedan con las personas a las que se las enviaste, con tu nombre, email y foto de Google. Cierra antes la app en otras pestañas y otros dispositivos: lo que guarden después de la eliminación puede quedar en nuestros servidores, sin una cuenta que pueda acceder a ello o borrarlo.",
    },
  ],
  privacyContactHeading: "Contacto",
  privacyContactBody: "Para consultas sobre tus datos, o para pedirnos que los borremos, escribe a",
  exportData: "Exportar mis datos",
  exportIntro:
    "Guarda una copia de todas tus sesiones del Historial. El CSV se abre en una planilla; el JSON tiene todos los detalles. Se leen desde el servidor, así que necesitas conexión.",
  exportExcelHint: "En Excel: Datos → Desde texto/CSV.",
  downloadCsv: "Descargar CSV",
  downloadJson: "Descargar JSON",
  exporting: "Leyendo tu historial…",
  exportedSessions: (sessions) =>
    sessions === 1 ? "Se exportó 1 sesión." : `Se exportaron ${sessions} sesiones.`,
  exportNothing: "No hay sesiones para exportar.",
  exportBodyHint:
    "El JSON incluye también tu peso y tus medidas, que puedes descargar aparte en su propio CSV.",
  downloadBodyCsv: "Descargar medidas (CSV)",
  exportingBody: "Leyendo tus medidas…",
  exportedBodyEntries: (entries) =>
    entries === 1
      ? "Se exportó 1 registro de medidas."
      : `Se exportaron ${entries} registros de medidas.`,
  exportedAll: (sessions, entries) =>
    `Se exportaron ${sessions} ${sessions === 1 ? "sesión" : "sesiones"} y ${entries} ${entries === 1 ? "registro" : "registros"} de medidas.`,
  exportBodyNothing: "No hay medidas para exportar.",
  exportAllNothing: "No hay sesiones ni medidas para exportar.",
  exportBodyFailed: "No pudimos leer tus medidas para exportarlas. Inténtalo de nuevo.",
  plateCalculator: "Calculadora de discos",
  plateTarget: "Peso total",
  plateBar: "Barra",
  plateOptions: "Discos que tienes",
  lastPlateNote: "Deja al menos un disco marcado.",
  perSide: (plates) => `Por lado: ${plates}`,
  perSideNone: "Por lado: nada, solo la barra",
  plateNotExact: "Ese peso no se puede cargar exacto con tus discos.",
  nearestBelow: (weight) => `Más cerca por debajo: ${weight}`,
  nearestAbove: (weight) => `Más cerca por arriba: ${weight}`,
  plateBelowBar: (bar) => `Ese peso es menor que la barra sola (${bar}).`,
  plateDrawing: (total, plates) => `Barra cargada con ${total}: ${plates} por lado`,
  plateDrawingBarOnly: (total) => `Barra sola: ${total}`,
  applyLoad: (weight) => `Usar ${weight}`,
  plates: "Discos",
  platesForSet: (set, exercise) => `Discos para la serie ${set} de ${exercise}`,
  plateBarUsed: (bar) => `Barra: ${bar}. Puedes cambiarla, y tus discos, en Perfil.`,
  exportFailed: "No pudimos leer tu historial para exportarlo. Inténtalo de nuevo.",
  exportColumns: {
    date: "Fecha",
    type: "Tipo",
    name: "Nombre",
    exercise: "Ejercicio",
    set: "Serie",
    reps: "Repeticiones",
    weight: "Peso",
    unit: "Unidad",
    duration: "Duración (s)",
  },
  exportRoutine: "Rutina",
  exportTimer: "Timer",
  shareApp: "Compartir SporTime",
  shareAppHint:
    "Muéstrale este código a alguien: puede escanearlo con la cámara de su teléfono para abrir SporTime.",
  qrCodeOf: (value) => `Código QR: ${value}`,
  shareContact: "Mi QR de contacto",
  shareContactHint:
    "Muéstrale este código a alguien: al escanearlo con la cámara de su teléfono, SporTime le ofrece agregarte como contacto.",
  shareContactNeedsListing:
    "Para que te agreguen desde tu código, tienen que poder encontrarte por email.",
  shareContactLetFind: "Permitir que me encuentren",
  copy: "Copiar",
  copied: "Copiado",
  copyFailed: "No se pudo copiar. Selecciona el texto para copiarlo.",
  screenLoadFailed: "No se pudo abrir esta pantalla. Revisa tu conexión e inténtalo de nuevo.",
  addFromQr: "Agregar contacto",
  addFromQrFinding: "Buscando…",
  addFromQrConfirm: "Agregar contacto",
  deleteAccount: "Eliminar cuenta",
  deleteAccountWarning:
    "Esto borra de forma permanente tu cuenta, tus entrenamientos guardados, tus rutinas, también las que te enviaron tus contactos, tus sesiones terminadas y tus contactos, las personas que bloqueaste y tu peso y tus medidas corporales. Las rutinas que compartiste se quedan con las personas a las que se las enviaste, con tu nombre, email y foto de Google. No se puede deshacer.",
  deleteAccountConfirmNote:
    "Google puede pedirte que confirmes que eres tú; después la eliminación termina sola.",
  confirmDeleteAccount: "Eliminar mi cuenta",
  deletingAccount: "Eliminando…",
  keepAccount: "Conservar mi cuenta",
  deleteAccountErrorNetwork:
    "No pudimos confirmar la eliminación con esta conexión. Es posible que tu cuenta siga existiendo. Parte o todos tus datos pueden estar ya eliminados, o terminar de eliminarse cuando vuelva la conexión. Inténtalo de nuevo cuando vuelvas a estar en línea.",
  deleteAccountErrorUnknown:
    "No pudimos confirmar que la eliminación haya terminado. Es posible que tu cuenta siga existiendo, y parte o todos tus datos pueden estar ya eliminados. Inténtalo de nuevo.",
  deleteAccountErrorWrongAccount:
    "Usa la misma cuenta de Google con la que iniciaste sesión e inténtalo de nuevo.",
  deleteAccountErrorUnfinished:
    "Tus datos ya están borrados, pero tu cuenta sigue existiendo. Presiona el botón otra vez y confirma con la misma cuenta de Google para terminar.",
  deleteAccountErrorSessionEnded:
    "Tu sesión terminó antes de que pudiéramos confirmar la eliminación. Es posible que tu cuenta siga existiendo, y parte o todos tus datos pueden estar ya eliminados. Inicia sesión y elimina tu cuenta otra vez para terminar.",
  deleteAccountErrorChangeInAnotherTab:
    "No se borró nada: hay un cambio guardándose en otra pestaña. Prueba de nuevo en unos segundos.",
  accountLoadFailed: "No pudimos cargar tu cuenta. Revisa tu conexión e inténtalo de nuevo.",
  tryAgain: "Reintentar",
  routines: "Rutinas",
  newRoutine: "Nueva rutina",
  editRoutineTitle: "Editar rutina",
  noRoutines: "Todavía no tienes rutinas. Crea una para planificar tu entrenamiento por etapas.",
  loadRoutinesFailed: "No pudimos cargar tus rutinas.",
  routineNotFound: "Esa rutina ya no existe: se borró en otro dispositivo.",
  deleteRoutineFailed: "No pudimos eliminar esa rutina.",
  stageCount: (total) => (total === 0 ? "Sin etapas" : total === 1 ? "1 etapa" : `${total} etapas`),
  editRoutine: (name) => `Editar ${name}`,
  deleteRoutine: (name) => `Eliminar ${name}`,
  receivedFrom: (name, email) =>
    name === null ? `Recibida de ${email}` : `Recibida de ${name} (${email})`,
  edit: "Editar",
  noStagesYet: "Sin etapas",
  exerciseColumn: "Ejercicio",
  confirmDeleteRoutine: (name) => `¿Eliminar "${name}"?`,
  routineName: "Nombre de la rutina",
  routineNotes: "Comentarios",
  saveRoutine: "Guardar rutina",
  stageNumber: (position) => `Etapa ${position}`,
  stageName: "Nombre de la etapa",
  stageNotes: "Comentarios de la etapa",
  addStage: "Agregar etapa",
  removeStage: (stage) => `Quitar ${stage}`,
  exerciseNumber: (position) => `Ejercicio ${position}`,
  exerciseName: "Nombre del ejercicio",
  reps: "Repeticiones",
  repsShort: "Reps",
  restTime: "Pausa",
  weight: "Peso",
  weightUnit: "Unidad de peso",
  exerciseNotes: "Comentarios del ejercicio",
  addExercise: "Agregar ejercicio",
  removeExercise: (position) => `Quitar ejercicio ${position}`,
  invalidReps: "Escribe un número como 10 o un rango como 8 - 10.",
  invalidRest: "Escribe segundos como 90 o minutos como 1:30.",
  invalidWeight: "Escribe un número como 62,5.",
  exerciseLink: "Enlace",
  invalidLink: "Usa un enlace completo que empiece con https://.",
  localLink: "Usa el enlace de un sitio web, no una dirección de red local o IP.",
  viewLinkTo: (host) => `Ver ${host}`,
  viewExerciseLink: (host, exercise) => `Ver ${host} (${exercise})`,
  moveExerciseUp: (exercise) => `Subir ${exercise}`,
  moveExerciseDown: (exercise) => `Bajar ${exercise}`,
  exerciseMoved: (exercise, position, total) => `${exercise}, posición ${position} de ${total}`,
  exerciseJoinedGroup: (exercise, group) => `${exercise} entró en ${group}`,
  exerciseLeftGroup: (exercise, group) => `${exercise} salió de ${group}`,
  groupWithNext: "Agrupar con el siguiente",
  groupWithNextNamed: (exercise) => `Agrupar con el siguiente (${exercise})`,
  groupTitle: (size, letter) => (size === 2 ? `Superserie ${letter}` : `Circuito ${letter}`),
  groupRounds: "Vueltas",
  groupRest: "Pausa tras cada vuelta",
  ungroup: "Desagrupar",
  ungroupNamed: (group) => `Desagrupar (${group})`,
  restNotUsedInGroup: "No se usa en el grupo: se descansa al terminar cada vuelta.",
  groupErrors: {
    stage: "Esa etapa ya no existe.",
    range: "Esos ejercicios ya no están en la etapa.",
    size: "Un grupo lleva de 2 a 15 ejercicios seguidos.",
    rounds: "Escribe de 1 a 20 vueltas.",
    rest: "Escribe de 0 a 3600 segundos, como 90, o minutos como 1:30.",
    overlap: "Esos ejercicios ya están en otro grupo.",
    missing: "Ese grupo ya no existe.",
  },
  groupSummary: (group, rounds, rest) =>
    `${group}: ${rounds === 1 ? "1 vuelta" : `${rounds} vueltas`}, pausa de ${rest} tras cada vuelta`,
  findByEmail: "Permitir que me encuentren por email",
  findByEmailHint:
    "Quien haya iniciado sesión y escriba tu email exacto verá tu nombre y foto de Google. Si lo desactivas, nadie podrá enviarte rutinas.",
  findByEmailContactsHint:
    "Actívalo para que otros puedan agregarte como contacto y enviarte rutinas.",
  findByEmailChangeFailed: "No pudimos cambiar si te pueden encontrar por email.",
  findByEmailLoadFailed: "No pudimos comprobar si te pueden encontrar por email.",
  contacts: "Contactos",
  contactsMenuItem: (total) => `Contactos · ${total}`,
  contactsMenuLabel: (total) => `Contactos, ${total} ${total === 1 ? "contacto" : "contactos"}`,
  noContacts:
    "Todavía no tienes contactos. Agrega a alguien con el email que usa aquí; antes debe activar «Permitir que me encuentren por email» en su Perfil.",
  contactCount: (total, max) => `${total} de ${max} contactos`,
  contactEmail: "Email del contacto",
  addContact: "Agregar",
  addingContact: "Agregando…",
  contactAdded: "Contacto agregado.",
  contactRefusals: {
    invalidEmail: "Escribe un email completo, como nombre@ejemplo.com.",
    notListed:
      "Nadie se puede encontrar con ese email. Pídele que active «Permitir que me encuentren por email» en su Perfil.",
    self: "Ese es tu propio email.",
    duplicate: "Esa persona ya está en tus contactos.",
    full: `Ya tienes ${CONTACT_LIMITS.contacts} contactos. Quita uno para agregar a otra persona.`,
    offline:
      "Para agregar un contacto necesitas conexión. Inténtalo de nuevo cuando estés en línea.",
  },
  addContactFailed: "No pudimos agregar ese contacto. Inténtalo de nuevo.",
  loadContactsFailed: "No pudimos cargar tus contactos.",
  removeContactFailed: "No pudimos quitar ese contacto.",
  contactNotSaved: (name, stillListed) =>
    stillListed
      ? `No pudimos guardar a ${name} en el servidor; por ahora sigue en tu lista.`
      : `No pudimos guardar a ${name} en el servidor, así que no está en tu lista.`,
  removeContact: (name) => `Quitar ${name}`,
  confirmRemoveContact: (name) => `¿Quitar a ${name} de tus contactos?`,
  removeContactNote: "Puedes volver a agregarlo con su email mientras permita que lo encuentren.",
  confirmRemoveContactAction: "Quitar",
  share: "Compartir",
  shareRoutine: (name) => `Compartir ${name}`,
  shareTitle: "Compartir rutina",
  shareChooseContacts: "Elige quién recibe una copia",
  shareNoContacts: "Todavía no tienes contactos. Agrégalos en Contactos para compartir rutinas.",
  shareOpenContacts: "Ir a Contactos",
  shareContinue: "Continuar",
  confirmShare: (routine, recipients) => `¿Enviar "${routine}" a ${names.format(recipients)}?`,
  shareNote: "Cada persona recibe su propia copia, con tu nombre, foto y email de Google.",
  shareSend: "Enviar",
  shareSending: "Enviando…",
  shareNeedsConnection: "Necesitas conexión para compartir.",
  shareFailed: "No pudimos preparar la copia. Inténtalo de nuevo.",
  shareCannotSend: "Esta rutina todavía no se puede compartir:",
  shareProblem,
  shareResults: "Resultado",
  shareOutcomes: {
    sent: "Enviada.",
    refused: "No se envió: el servidor la rechazó. Comprueba que siga en tus contactos.",
    mayHaveArrived:
      "Puede que haya llegado: se perdió la respuesta. Reintentar nunca la envía dos veces.",
    offline: "No se envió: necesitas conexión para compartir.",
    failed: "No se envió.",
  },
  shareDone: "Listo",
  newRoutineMark: "Nueva",
  routinesMenuItem: (newCount) => `Rutinas · ${newCount} ${newCount === 1 ? "nueva" : "nuevas"}`,
  routinesMenuLabel: (newCount) =>
    `Rutinas, ${newCount} ${newCount === 1 ? "rutina nueva" : "rutinas nuevas"}`,
  blockSender: (name, email) =>
    name === null ? `Bloquear a ${email}` : `Bloquear a ${name} (${email})`,
  confirmBlockSender: (name, email) =>
    name === null ? `¿Bloquear a ${email}?` : `¿Bloquear a ${name} (${email})?`,
  blockSenderNote:
    "No podrá enviarte rutinas. Las rutinas que ya recibiste se quedan. Puedes desbloquearlo desde Contactos.",
  blockAction: "Bloquear",
  senderBlocked: (name, email) =>
    `Bloqueaste a ${name === null ? email : `${name} (${email})`}: no puede enviarte rutinas.`,
  blockFailed: "No pudimos bloquear a esa persona. Inténtalo de nuevo.",
  blocked: "Bloqueados",
  noBlocked:
    "No has bloqueado a nadie. Puedes bloquear a alguien desde una rutina que te haya enviado.",
  unblock: "Desbloquear",
  unblockSender: (name) => `Desbloquear a ${name}`,
  unblockFailed: "No pudimos desbloquear a esa persona.",
  loadBlockedFailed: "No pudimos cargar a quién bloqueaste.",
  unopenedRoutines: "Rutinas que no se pudieron abrir",
  unopenedRoutine: (name, email) =>
    `${name === null ? email : `${name} (${email})`} te envió una rutina que no se pudo abrir.`,
  deleteUnopenedRoutine: (name, email) =>
    `Eliminar la rutina de ${name === null ? email : `${name} (${email})`}`,
  blockSenderAction: "Bloquear remitente",
  train: "Entrenar",
  trainRoutine: (name) => `Entrenar ${name}`,
  duplicate: "Duplicar",
  duplicateRoutine: (name) => `Duplicar ${name}`,
  copySuffix: "(copia)",
  trainingExercise: (current, total) => `Ejercicio ${current} de ${total}`,
  setDone: "Serie hecha",
  setsDone: "Series hechas",
  loggedSet: (position, set) => `Serie ${position}: ${set}`,
  lastTime: (sets) => `La última vez: ${sets}`,
  recordToBeat: (records) => `Récord: ${records}`,
  recordOneRepMax: (weight) => `1RM est. ${weight}`,
  recordReps: (reps) => (reps === 1 ? "1 rep" : `${reps} reps`),
  newRecord: (records) => `¡Récord nuevo! ${records}`,
  recordKinds: {
    heaviest: "Mayor peso",
    oneRepMax: "1RM estimado",
    mostReps: "Más repeticiones",
  },
  beatenRecord: (kind, value) => `${kind}: ${value}`,
  personalRecords: "Récords personales",
  undoLastSet: "Deshacer la última serie",
  previousExercise: "Ejercicio anterior",
  nextExercise: "Siguiente ejercicio",
  resting: "Descansando",
  restOver: "Terminó el descanso",
  skipRest: "Saltar descanso",
  finishTraining: "Terminar",
  discardTraining: "¿Descartar este entrenamiento?",
  discardTrainingNote: "Las series que anotaste no se guardarán.",
  discard: "Descartar",
  invalidSetReps: "Escribe un número entero de 1 a 999.",
  setLimitReached: (max) => `${max} series es lo máximo por ejercicio.`,
  exerciseShown: (current, total, name) => `Ejercicio ${current} de ${total}: ${name}`,
  groupRound: (group, round, rounds) => `${group} · vuelta ${round} de ${rounds}`,
  nextUp: (name) => `Siguiente: ${name}`,
  nextUpInGroup: (name, round, rounds) => `Siguiente: ${name}, vuelta ${round} de ${rounds}`,
  finishTrainingQuestion: "¿Terminar este entrenamiento?",
  finishTrainingNote: "Las series que anotaste se guardarán en el Historial.",
  finishNothingSaved: "No anotaste ninguna serie, así que no se guardará nada.",
  finishUnloggedSet: (set) => `Escribiste una serie que no anotaste: ${set}.`,
  logAndFinish: "Anotarla y terminar",
  finishWithoutIt: "Terminar sin ella",
  myBody: "Mi cuerpo",
  bodyUnits: "Unidades",
  bodyUnitOptions: { metric: "kg/cm", imperial: "lb/in" },
  bodyMeasures: {
    weight: "Peso",
    waist: "Cintura",
    chest: "Pecho",
    hips: "Cadera",
    arm: "Brazo",
    thigh: "Muslo",
  },
  bodyField: (measure, unit) => `${measure} (${unit})`,
  bodyDate: "Fecha",
  bodyNewEntry: "Nuevo registro",
  bodyEditing: (day) => `Editando el registro del ${day}`,
  bodySave: "Guardar",
  bodyInvalidValue: "Escribe un número con hasta un decimal, como 80,5.",
  bodyOutOfRange: (min, max) => `Escribe un valor entre ${min} y ${max}.`,
  bodyDateInvalid: "Elige una fecha válida.",
  bodyDateFuture: "Elige hoy o una fecha anterior.",
  bodyNoValue: "Escribe al menos un valor.",
  bodySaved: (day) => `Se guardó el registro del ${day}.`,
  bodyReplaced: (day) => `Se reemplazó el registro del ${day}.`,
  bodySaveFailed: "No pudimos guardar el registro.",
  bodyRefused: (day) => `No pudimos guardar el registro del ${day}; vuelve a cargarlo.`,
  bodyRefusedDismiss: "Cerrar",
  dismissBodyRefused: (day) => `Cerrar el aviso del ${day}`,
  bodyRemoveFailed: "No pudimos eliminar el registro.",
  bodyLoadFailed: "No pudimos cargar tus registros.",
  bodyEntries: "Registros",
  bodyEmpty: "Todavía no hay registros. Anota tu peso o tus medidas para ver su evolución.",
  editBodyEntry: (day) => `Editar el registro del ${day}`,
  deleteBodyEntry: (day) => `Eliminar el registro del ${day}`,
  confirmDeleteBodyEntry: (day) => `¿Eliminar el registro del ${day}?`,
  bodyChart: "Evolución",
  bodyMeasure: "Medida",
  bodyPeriod: "Periodo",
  bodyRanges: { "30d": "30 d", "90d": "90 d", all: "Todo" },
  bodyChartSummary: (measure, from, to, entries) =>
    `${measure}: de ${from} a ${to} en ${entries} ${entries === 1 ? "registro" : "registros"}`,
  bodyChartOne: (value, day) =>
    `Un solo registro: ${value} el ${day}. Anota otro para ver su evolución.`,
  bodyChartLast: (value) => `Último: ${value}`,
  bodyChartNone: "No hay registros de esta medida en este periodo.",
  resumeTrainingOffer: (name) => `¿Retomar tu entrenamiento de ${name}?`,
  openSession: (name, when) => `Abrir ${name}, ${when}`,
  sessionEdited: "Editada",
  sessionWhen: "Fecha y hora",
  sessionDuration: "Duración",
  sessionExercises: "Ejercicios",
  timerSettings: "Configuración del timer",
  sessionGone: "Esta sesión ya no está en el historial.",
  editSession: "Editar sesión",
  sessionDate: "Fecha",
  sessionTime: "Hora",
  durationMinutes: "Minutos",
  durationSeconds: "Segundos",
  setNumber: (position) => `Serie ${position}`,
  addSet: "Agregar serie",
  removeSet: (set, exercise) => `Quitar la serie ${set} del ejercicio ${exercise}`,
  exerciseNameTooLong: (max) => `Usa como máximo ${max} caracteres.`,
  sessionNeedsSet: "Deja al menos una serie.",
  sessionNeedsExercise: "Deja al menos un ejercicio.",
  sessionExerciseLimit: (max) => `${max} ejercicios es lo máximo por sesión.`,
  sessionDateInvalid: "Elige una fecha válida.",
  sessionTimeInvalid: "Elige una hora válida.",
  sessionInFuture: "La sesión no puede terminar en el futuro.",
  sessionDurationInvalid: "Usa minutos enteros y de 0 a 59 segundos.",
  sessionDurationTooLong: "Una sesión dura como máximo una semana.",
  confirmSaveSession: "¿Guardar los cambios de esta sesión?",
  confirmSaveSessionMessage: "Los récords y el progreso se recalculan con los nuevos datos.",
  sessionUpdated: "Cambios guardados.",
  sessionUpdateFailed: "No se pudieron guardar los cambios.",
  sessionUpdateFailedOf: (name, when) =>
    `No se pudieron guardar los cambios de ${name} del ${when}.`,
  musclesWorked: "Músculos trabajados",
  muscleGroups: {
    chest: "Pecho",
    deltoids: "Hombros",
    biceps: "Bíceps",
    triceps: "Tríceps",
    forearms: "Antebrazos",
    abs: "Abdominales",
    obliques: "Oblicuos",
    trapezius: "Trapecios",
    upperBack: "Espalda alta",
    lowerBack: "Espalda baja",
    glutes: "Glúteos",
    quadriceps: "Cuádriceps",
    hamstrings: "Isquiotibiales",
    adductors: "Aductores",
    calves: "Gemelos",
    tibialis: "Tibial anterior",
  },
  muscleFront: "Frente",
  muscleBack: "Espalda",
  muscleLegendFewer: "Menos series",
  muscleLegendMore: "Más series",
  muscleSecondaryHalf: "Los músculos secundarios cuentan media serie.",
  muscleSets: (sets, written) => `${written} ${sets === 1 ? "serie" : "series"}`,
  muscleRoles: { primary: "Principal", secondary: "Secundario" },
  muscleNotWorked: "Ningún ejercicio de esta sesión lo trabajó.",
  muscleClose: "Cerrar",
  musclesList: "Lista de músculos trabajados",
  musclesUnassigned: "Sin músculos asignados:",
  help: {
    topics: {
      supersets: {
        title: "Superseries y circuitos",
        summary:
          "2 ejercicios seguidos sin descanso forman una superserie, y de 3 a 15, un circuito; descansas al terminar cada vuelta.",
        steps: [
          "En el editor de la rutina, ordena los ejercicios de la etapa con ↑ y ↓ para dejarlos seguidos.",
          "Toca «Agrupar con el siguiente» en el primero: con 2 ejercicios es una superserie (A1, A2); agrupa más para un circuito de 3 a 15.",
          "Elige las «Vueltas» (de 1 a 20) y la «Pausa tras cada vuelta».",
          "Al entrenar, pasas de A1 a A2 (y a A3 en un circuito) sin descanso; al terminar cada vuelta empieza la pausa del grupo, y tras la última vuelta sigues con el siguiente ejercicio.",
          "Para deshacerlo, toca «Desagrupar».",
        ],
        example:
          "Press banca + Remo, 4 vueltas, 90 s: press banca → remo → 90 s de pausa, 4 veces.",
      },
      muscleMap: {
        title: "Mapa muscular",
        summary:
          "Muestra qué músculos trabajaste en esta sesión: cuantas más series, más fuerte el rojo.",
        steps: [
          "Cada serie suma 1 a los músculos principales del ejercicio; los secundarios cuentan media serie.",
          "Un músculo sin rojo no se trabajó; el rojo más fuerte es el que sumó más series en la sesión.",
          "Toca un músculo para ver qué ejercicios lo trabajaron, cuántas series y si fue principal o secundario.",
          "Los músculos se deducen del nombre de cada ejercicio. «Sin músculos asignados» lista los ejercicios cuyo nombre la app no reconoció.",
        ],
        example:
          "Press banca, 4 series: pecho 4 series (principal); tríceps y hombros, 2 cada uno (secundarios).",
      },
    },
    open: (title) => `Ayuda: ${title}`,
    exampleLabel: "Ejemplo:",
    close: "Cerrar",
    dismissTip: "Cerrar sugerencia",
    tips: {
      supersets:
        "¿Quieres hacer ejercicios seguidos? Usa «Agrupar con el siguiente» para armar una superserie.",
      muscleMap: "Toca un músculo para ver qué ejercicios lo trabajaron.",
    },
  },
};
