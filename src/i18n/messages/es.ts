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
  gymMode: {
    enter: "Modo gimnasio",
    turnOff: "Desactivar modo gimnasio",
    lock: "Bloquear",
    unlock: "Mantén presionado 1 s para desbloquear",
    holding: "Sigue presionando…",
    unlockNote: "Con un lector de pantalla, basta con activar este botón.",
  },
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
  signInDataNote:
    "Solo usamos tu nombre, correo, foto de perfil y la fecha en que empezaste a usar Sportime.",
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
  chartView: "Vista del gráfico",
  progressMeasures: { weight: "Peso", oneRepMax: "1RM estimado", volume: "Volumen" },
  progressCharted: {
    oneRepMax: (name) => `${name}, 1RM estimado`,
    volume: (name) => `${name}, volumen`,
  },
  onlyMeasured: (measure, value, day) =>
    `${measure}: ${value} el ${day}. Vuelve a entrenarlo para ver tu progreso.`,
  progressMissing: {
    oneRepMax:
      "Todavía no hay 1RM estimado: necesita una serie con repeticiones y un peso mayor que 0.",
    volume: "Todavía no hay volumen: necesita una serie con repeticiones y peso.",
  },
  lastValue: (weight) => `Último: ${weight}`,
  firstRecord: (weight, day) =>
    `Primera marca: ${weight} el ${day}. Vuelve a entrenarlo para ver tu progreso.`,
  confirmDeleteSession: "¿Eliminar esta sesión?",
  deleteSessionFailed: "No pudimos eliminar esa sesión.",
  saveFailed: "No pudimos guardarlo en tu cuenta. Inténtalo de nuevo.",
  sessionSaveFailed: "No pudimos guardar tu última sesión en tu cuenta.",
  loadWorkoutsFailed: "No pudimos cargar tus entrenamientos guardados.",
  failureNotFound: "Ese entrenamiento ya no existe: se borró en otro dispositivo.",
  failureChanged:
    "Se cambió en otro lugar mientras tanto: esa versión queda y la tuya no se guardó.",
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
  feedback: {
    heading: "Comentarios",
    intro: "¿Algo falla o falta? Cuéntanos.",
    send: "Enviar comentarios",
    explanation:
      "Se abre tu correo con los datos de abajo ya escritos, para ayudarnos a encontrar el problema. Puedes borrarlos antes de enviar.",
    openEmail: "Abrir correo",
    otherwise: "Si no se abre, copia esto y escríbenos desde tu correo:",
    subject: "Comentarios sobre Sportime",
    version: "Versión de la app",
    browser: "Navegador",
    screen: "Pantalla",
    language: "Idioma",
    installed: "Instalada",
    yes: "sí",
    no: "no",
  },
  privacy: "Privacidad",
  privacySections: [
    {
      heading: "Qué guardamos",
      body: "De tu cuenta de Google usamos tu nombre, correo y foto de perfil, para mostrar quién inició sesión, y la fecha en que empezaste a usar Sportime, solo para saber si mostrarte el recorrido de bienvenida y qué novedades mostrarte; esa fecha viene con tu inicio de sesión y no la guardamos en ningún otro lugar. También guardamos tus entrenamientos guardados, tus rutinas, tus sesiones terminadas, el peso y las medidas corporales que anotas y los músculos que asignas a un ejercicio, para que puedas usarlos en cualquier dispositivo. También guardamos el incremento de peso que eliges para un ejercicio, para sugerirte tu próximo peso en cualquier dispositivo. Las rutinas que te envía un contacto se guardan entre las tuyas, con el nombre, el email y la foto de Google con que te las envió. Tus contactos, las personas que agregas con el email por el que permiten que las encuentren, se guardan con ese email y el nombre y la foto de Google que publicaron, y solo tú puedes verlos. Las personas que bloqueas, desde una rutina que te enviaron, se guardan con el nombre y el email de Google de esa rutina, y también solo tú puedes verlas. Si activas Permitir que me encuentren por email, en Perfil, quien haya iniciado sesión y escriba tu email exacto podrá encontrarte y ver tu nombre y foto de Google, y tus contactos podrán enviarte rutinas; las direcciones nunca se muestran en una lista. Al desactivarlo, nadie más puede enviarte rutinas. Tu QR de contacto, en Perfil, contiene tu email, así que quien lo escanee lo verá.",
    },
    {
      heading: "Dónde se guarda",
      body: "Tu cuenta y tus datos se guardan en Google Firebase. Cada cuenta solo puede acceder a sus propios datos, salvo ese nombre y esa foto mientras permitas que te encuentren por email. Cada día hacemos una copia cifrada de tus datos y guardamos cada una durante 4 semanas en GitHub. Solo las usamos para recuperar datos perdidos por error. Si nos envías comentarios, nos llegan como un correo desde tu dirección, que queda en nuestro buzón. Lleva la versión de la app, tu navegador y sistema, el tamaño de tu pantalla, tu idioma y si la app está instalada, y puedes borrar esos datos antes de enviarlo.",
    },
    {
      heading: "En este dispositivo",
      body: "Mientras la sesión está abierta, este navegador conserva tu nombre, correo y dirección de la foto, una copia de tus entrenamientos guardados, rutinas, sesiones terminadas, medidas corporales, los músculos que asignas a un ejercicio, el incremento de peso que eliges para un ejercicio, contactos y personas bloqueadas, una marca de las rutinas recibidas que ya viste, los timers en curso o que esperan tu respuesta, el entrenamiento en curso y su descanso, y lo que aún no se haya enviado, para que la app funcione sin conexión. Todo eso se borra de este dispositivo al cerrar sesión: lo que falte enviar se envía antes, y si no se puede, la app avisa antes de borrarlo. Tu idioma, tus ajustes de sonido, si usas el modo gimnasio y tu elección de kg/cm o lb/in se quedan aquí. También una marca de las sugerencias que cerraste y de las novedades que ya viste. También se queda aquí si ya viste el recorrido de bienvenida.",
    },
    {
      heading: "Lo que no hacemos",
      body: "No usamos analítica ni publicidad, y no vendemos tus datos. Tu foto de perfil se carga directamente desde Google.",
    },
    {
      heading: "Eliminar tus datos",
      body: "Eliminar cuenta, en la pantalla principal, borra de forma permanente tu cuenta, tus entrenamientos guardados, tus rutinas, también las que te enviaron tus contactos, tus sesiones terminadas, tu peso y tus medidas corporales, los músculos que asignas a un ejercicio, el incremento de peso que eliges para un ejercicio, tus contactos, las personas que bloqueaste y tu nombre y foto de la búsqueda por email. Quien te haya agregado como contacto conserva el nombre, la foto y el email que vio entonces. Las rutinas que compartiste se quedan con las personas a las que se las enviaste, con tu nombre, email y foto de Google. Tus datos siguen en las copias de seguridad hasta que vencen, como máximo 4 semanas después. Los correos que nos enviaste quedan en nuestro buzón: escríbenos para que los borremos. Cierra antes la app en otras pestañas y otros dispositivos: lo que guarden después de la eliminación puede quedar en nuestros servidores, sin una cuenta que pueda acceder a ello o borrarlo.",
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
    "Esto borra de forma permanente tu cuenta, tus entrenamientos guardados, tus rutinas, también las que te enviaron tus contactos, tus sesiones terminadas y tus contactos, las personas que bloqueaste, tu peso y tus medidas corporales y los músculos que asignas a un ejercicio, así como el incremento de peso que eliges para un ejercicio. Las rutinas que compartiste se quedan con las personas a las que se las enviaste, con tu nombre, email y foto de Google. No se puede deshacer.",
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
  nextWeight: (reps, from, to) =>
    `Llegaste a ${reps === 1 ? "1 rep" : `${reps} reps`} con ${from}. Prueba ${to}.`,
  weightStepInUse: (step, source) =>
    source === "own"
      ? `Tu incremento de peso: ${step}`
      : `Incremento de peso: ${step} (predeterminado)${source === "unread" ? ". Aún no pudimos leer el tuyo." : ""}`,
  editWeightStep: (name) => `Editar el incremento de peso de ${name}`,
  weightStepOf: (name) => `Incremento de peso de «${name}»`,
  weightStepSheetNote: "Se aplica a todas las rutinas con este nombre de ejercicio.",
  weightStepNow: (unit, step, own) =>
    `Con pesos en ${unit} ahora se usa el ${own ? "tuyo" : "predeterminado"}: ${step}.`,
  weightStepOtherUnit: (unit, step, own) =>
    `Con pesos en ${unit} ahora se usa el predeterminado, ${step}: el tuyo es ${own}, y un incremento en otra unidad no se convierte. Al guardar, lo reemplazas.`,
  weightStepAmount: "Cuánto subir",
  invalidWeightStep: (max) =>
    `Usa un número mayor que 0 y hasta ${max}, con un decimal como máximo, como 2,5.`,
  useDefaultWeightStep: "Usar el predeterminado",
  weightStepsLoading: "Leyendo tus incrementos de peso…",
  weightStepLoadFailed:
    "No se pudieron leer tus incrementos de peso, así que aún no puedes editar este.",
  weightStepsListLoadFailed:
    "No se pudieron leer tus incrementos de peso, así que no se muestran aquí.",
  weightStepUnchecked:
    "Sin conexión con el servidor: si elegiste el incremento de este ejercicio en otro dispositivo, al guardar lo reemplazas.",
  weightStepChangedMeanwhile:
    "El incremento de peso de este ejercicio cambió mientras editabas: al guardar, lo reemplazas.",
  weightStepUnsaved: (name) => `El cambio en el incremento de peso de ${name} no se guardó.`,
  weightStepsUnsavedUnlisted: (count) =>
    count === 1
      ? "El cambio en el incremento de peso de un ejercicio que no está en esta lista no se guardó."
      : `Los cambios en los incrementos de peso de ${count} ejercicios que no están en esta lista no se guardaron.`,
  dismissWeightStepUnsaved: (name) => `Cerrar el aviso del incremento de peso de ${name}`,
  dismissWeightStepsUnsavedOthers: "Cerrar el aviso del incremento de peso de otros ejercicios",
  useNextWeight: (set) => `Usar ${set}`,
  nextWeightFilledIn: (set) => `Completamos ${set}. La serie todavía no está anotada.`,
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
  timerNames: {
    stopwatch: "cronómetro",
    forTime: "For Time",
    amrap: "AMRAP",
    emom: "EMOM",
    tabata: "Tabata",
    intervals: "timer de intervalos",
  },
  resumeTimerOffer: (name, time) => `¿Retomar tu ${name}? Va por ${time}.`,
  resumePausedTimerOffer: (name, time) => `¿Retomar tu ${name}? Está en pausa en ${time}.`,
  timerEndedOffer: (name, time, date) =>
    `Tu ${name} terminó ${date === undefined ? "" : `el ${date} `}${/^0?1:/.test(time) ? "a la" : "a las"} ${time}. ¿Guardarlo en el historial?`,
  dontSaveTimer: "No guardar",
  discardTimer: "¿Descartar este timer?",
  discardTimerNote: "No se guardará en el historial.",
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
  editUnmade: (item, why) =>
    `No pudimos guardar tus cambios en ${item}: ${
      {
        changed:
          "se cambió en otro lugar mientras tanto y esa versión queda. Revísala y, si hace falta, edítala de nuevo.",
        gone: "se borró en otro lugar.",
        refused: "el servidor los rechazó.",
      }[why]
    }`,
  editUnmadeDismiss: "Cerrar",
  dismissEditUnmade: (item) => `Cerrar el aviso de ${item}`,
  sessionNamed: (name, when) => `${name} del ${when}`,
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
  editMuscles: (name) => `Editar músculos de ${name}`,
  musclesReview: "Revisar músculos de esta sesión",
  musclesAutomatic: "automático",
  musclesYours: "tuyo",
  musclesNotRecognised: "no reconocido",
  musclesOf: (name) => `Músculos de «${name}»`,
  musclesSheetNote:
    "Se aplica a todas las sesiones con este nombre de ejercicio, pasadas y futuras.",
  muscleRoleNone: "No",
  musclesSave: "Guardar",
  musclesUseDetected: "Usar lo detectado por la app",
  musclesLoading: "Leyendo tus correcciones…",
  musclesLoadFailed:
    "No se pudieron leer tus correcciones, así que aún no puedes editar este ejercicio.",
  musclesListLoadFailed:
    "No se pudieron leer tus correcciones, así que esto es solo lo detectado por la app.",
  musclesUnchecked:
    "Sin conexión con el servidor: si corregiste este ejercicio en otro dispositivo, al guardar reemplazas esa corrección.",
  musclesChangedMeanwhile:
    "La corrección de este ejercicio cambió mientras editabas: al guardar, la reemplazas.",
  musclesNoneMarked: "Marca al menos un músculo como Principal o Secundario.",
  musclesUnsaved: (name) => `El cambio en los músculos de ${name} no se guardó.`,
  musclesUnsavedOthers: (count) =>
    count === 1
      ? "El cambio en los músculos de un ejercicio que no está en esta sesión no se guardó."
      : `Los cambios en los músculos de ${count} ejercicios que no están en esta sesión no se guardaron.`,
  musclesUnsavedDismiss: "Cerrar",
  dismissMusclesUnsaved: (name) => `Cerrar el aviso de ${name}`,
  dismissMusclesUnsavedOthers: "Cerrar el aviso de otros ejercicios",
  myExercises: "Mis ejercicios",
  myExercisesIntro:
    "Los ejercicios de tus rutinas y de todo tu historial, con los músculos que trabajan. Toca ✎ para corregirlos.",
  myExercisesSteps: "Toca la mancuerna para cambiar el incremento de peso de cada uno.",
  myExercisesReading: "Leyendo tus rutinas y todo tu historial: todavía pueden faltar ejercicios.",
  myExercisesHistoryFailed: "No pudimos leer todo tu historial, así que pueden faltar ejercicios.",
  myExercisesRoutinesFailed: "No pudimos leer todas tus rutinas, así que pueden faltar ejercicios.",
  myExercisesNone:
    "Todavía no hay ejercicios. Aparecen aquí cuando los agregas a una rutina o la entrenas.",
  onlyNotRecognised: "Solo los no reconocidos",
  notRecognisedCount: (count) =>
    count === 1 ? "1 ejercicio no reconocido" : `${count} ejercicios no reconocidos`,
  allRecognised: "No queda ningún ejercicio sin reconocer.",
  myExercisesCount: (count) => (count === 1 ? "1 ejercicio" : `${count} ejercicios`),
  musclesUnsavedUnlisted: (count) =>
    count === 1
      ? "El cambio en los músculos de un ejercicio que no está en esta lista no se guardó."
      : `Los cambios en los músculos de ${count} ejercicios que no están en esta lista no se guardaron.`,
  muscleWeek: {
    title: "Músculos por semana",
    previous: "Semana anterior",
    next: "Semana siguiente",
    current: (dates) => `Esta semana · ${dates}`,
    empty: "Sin sesiones de rutina en esta semana.",
    unnamed: "Las sesiones de rutina de esta semana no tienen ejercicios con nombre.",
    partial: (sessions) =>
      `Esta semana puede estar incompleta: solo cuentan tus últimas ${sessions} sesiones.`,
    notCompared: "Sin comparar: la semana anterior puede estar incompleta.",
    before: (sets) => `semana anterior: ${sets}`,
    showAll: (muscles) => `Ver los ${muscles} músculos`,
    showFewer: "Ver menos",
    unworked: (muscles) => `Sin trabajar: ${muscles}.`,
    unworkedEither: (muscles) => `Sin trabajar en ninguna de las dos semanas: ${muscles}.`,
    review: "Revisar músculos de esta semana",
    notWorked: "Ningún ejercicio de esta semana lo trabajó.",
    unsavedOthers: (count) =>
      count === 1
        ? "El cambio en los músculos de un ejercicio que no está en esta semana no se guardó."
        : `Los cambios en los músculos de ${count} ejercicios que no están en esta semana no se guardaron.`,
  },
  help: {
    topics: {
      timers: {
        title: "Timers",
        summary:
          "Seis modos para cronometrar tu entrenamiento: eliges uno, ajustas los tiempos y tocas «Iniciar».",
        steps: [
          "En «Timer», elige el modo: «Cronómetro», «For Time», «AMRAP», «EMOM», «Tabata» o «Intervalos»; debajo se explica cada uno.",
          "Ajusta cada valor con − y +, como «Prepárate», «Trabajo», «Descanso», «Rondas» o «Series». El botón «Iniciar» muestra el tiempo total.",
          "En «EMOM», «Tabata» e «Intervalos», abre «Nombres de las rondas» para ponerle nombre al trabajo de cada ronda, como Burpees.",
          "Toca «Iniciar». Puedes tocar «Pausa» y, en pausa, «Salir». «Saltar» pasa a la siguiente fase; en «Cronómetro» y «For Time», toca «Terminar» cuando acabes el trabajo.",
          "En «Cronómetro», «Vuelta» marca cada vuelta; en «AMRAP», toca «+1 Ronda» cada vez que completes una.",
          "Al terminar, la sesión se guarda en «Historial». La pantalla se mantiene encendida mientras el timer corre. Si la app se cierra a mitad, al volver te ofrece «Reanudar» o «Descartar»; si ya terminó, te pregunta si guardarlo.",
        ],
        example: "Tabata: 8 rondas de 20 s de trabajo y 10 s de descanso.",
      },
      sound: {
        title: "Sonido y voz",
        summary:
          "Elige qué avisos escuchas en un timer y en los descansos de una rutina: tonos, voz y volumen.",
        steps: [
          "Ve a «Perfil» → «Configuración» → «Ajuste de sonidos».",
          "«Sonido de intervalo» da un tono cuando cambia la fase y al terminar; «Cuenta 3-2-1» marca los últimos 3 segundos de una fase.",
          "Activa «Avisos por voz» para oír la cuenta en voz alta y, si los dejas activos, «Quedan 10 segundos», «Mitad» y el «Nombre de intervalo».",
          "Con la voz activa, «Pitido antes de la voz» da un pitido corto antes de un aviso hablado, para que lo oigas sobre la música.",
          "«Volumen» ajusta los tonos y la voz a la vez.",
          "La voz es la de tu dispositivo: si no tiene una para tu idioma, escucharás tonos.",
        ],
        example:
          "Con «Avisos por voz» y «Mitad» activos, en un AMRAP de 12 minutos escuchas «Mitad» a los 6 minutos.",
      },
      gymMode: {
        title: "Modo gimnasio",
        summary:
          "Una pantalla casi negra con el tiempo en números grandes, para los timers y los descansos de una rutina, donde los toques sin querer no hacen nada.",
        steps: [
          "Con un timer o un descanso en marcha, toca «Modo gimnasio». Queda guardado en este dispositivo: tus próximos timers y descansos se abren así.",
          "Mientras está bloqueado, los toques no hacen nada. Para pausar, saltar o salir, mantén presionada cualquier parte de la pantalla durante 1 segundo: vuelven los botones de siempre.",
          "Con un teclado, mantén Enter o la barra espaciadora 1 segundo en «Mantén presionado 1 s para desbloquear». Con un lector de pantalla, basta con activar ese botón.",
          "Se vuelve a bloquear cuando tocas «Bloquear», cuando tocas «Reanudar» en un timer en pausa y con cada timer o descanso nuevo. Cuando un timer o un descanso termina, se desbloquea solo.",
          "Para desactivarlo, desbloquéalo y toca «Desactivar modo gimnasio»: los próximos timers y descansos se abren como siempre.",
          "No puede bloquear los botones ni los gestos propios del teléfono. La pantalla se mantiene encendida mientras un timer corre y durante todo un entrenamiento, lo que gasta más batería.",
        ],
        example:
          "Anotas una serie y sus 90 s de pausa se ven en grande, en celeste sobre negro. Para cortarla antes, mantén presionada la pantalla 1 segundo y toca «Saltar descanso».",
      },
      savedWorkouts: {
        title: "Entrenamientos guardados",
        summary:
          "Guarda los ajustes de un timer con un nombre para volver a usarlos cuando quieras.",
        steps: [
          "En «Timer», elige el modo y ajusta los valores.",
          "Escribe un «Nombre del entrenamiento» y toca «Guardar».",
          "En «Guardados», toca un entrenamiento para cargarlo en el Timer y luego toca «Iniciar».",
          "Para cambiarlo, toca el lápiz junto a su nombre, ajusta los valores en el Timer y toca «Guardar cambios».",
          "Para borrarlo, toca × y confirma con «Eliminar».",
          "Se ven los 20 más nuevos; «Ver más» muestra 20 más.",
        ],
        example:
          "Ajustas un Tabata de 10 rondas, lo guardas como Tabata piernas y la próxima vez lo abres desde «Guardados» y tocas «Iniciar».",
      },
      routines: {
        title: "Rutinas",
        summary:
          "Planifica tu entrenamiento por etapas, con las repeticiones, la pausa y el peso de cada ejercicio.",
        steps: [
          "Ve a «Perfil» → «Rutinas» y toca «Nueva rutina».",
          "Escribe el «Nombre de la rutina» y, si quieres, «Comentarios». Suma etapas con «Agregar etapa» (hasta 10) y ejercicios con «Agregar ejercicio» (hasta 15 por etapa).",
          "En cada ejercicio completa lo que necesites: «Nombre del ejercicio», «Repeticiones» (10 o un rango como 8 - 10), «Pausa» (90 o 1:30), «Peso» en kg o lb, comentarios y un «Enlace» https, como un video.",
          "Al escribir un nombre, la app te sugiere ejercicios que ya usaste y muestra debajo sus músculos; con el ✎ los corriges en el momento, sin guardar la rutina.",
          "Toca «Guardar rutina». Al abrirla, ves cada etapa como una tabla.",
          "Desde la rutina puedes «Entrenar», «Editar», «Duplicar», «Eliminar» o «Compartir».",
        ],
        example:
          "Rutina Empuje, etapa Fuerza: Press banca, 8 - 10 repeticiones, pausa 1:30, 60 kg.",
      },
      training: {
        title: "Entrenar una rutina",
        summary:
          "Sigue una rutina ejercicio por ejercicio, anota cada serie y descansa con el timer.",
        steps: [
          "Abre una rutina en «Perfil» → «Rutinas» y toca «Entrenar».",
          "«Repeticiones» y «Peso» vienen con tu última serie, la de la vez anterior o el objetivo de la rutina. Cámbialos si hace falta y toca «Serie hecha».",
          "Al anotar una serie empieza la «Pausa» del ejercicio, con los avisos del timer; puedes tocar «Saltar descanso».",
          "Verás «La última vez» y tu «Récord»; si lo superas, aparece «¡Récord nuevo!». Si la última vez llegaste al tope de repeticiones, te sugiere más peso.",
          "Muévete con «Ejercicio anterior» y «Siguiente ejercicio»; «Deshacer la última serie» borra la última que anotaste.",
          "Toca «Terminar» y confírmalo: la sesión se guarda en «Historial». Si la app se cierra a mitad, al volver te ofrece «Reanudar» o «Descartar», y el descanso sigue donde tiene que estar.",
        ],
        example:
          "Press banca: escribes 8 y 60 kg, tocas «Serie hecha» y empiezan los 90 s de pausa.",
      },
      nextWeight: {
        title: "Subir el peso",
        summary:
          "Si la última vez llegaste al tope de repeticiones, la app te sugiere más peso. Nada cambia si no lo tocas.",
        steps: [
          "Al entrenar, antes de la primera serie de un ejercicio, la app mira lo que hiciste la última vez. Solo cuentan las series más pesadas: las de calentamiento, con menos peso, no influyen.",
          "Si todas ellas llegaron al tope de repeticiones que la rutina tiene hoy (10 en 8 - 10), te sugiere más peso. En una superserie o un circuito, además tienen que ser tantas como las vueltas.",
          "Toca la sugerencia para completar el peso nuevo y el mínimo de repeticiones del rango. Puedes cambiarlos, y nada se anota hasta «Serie hecha».",
          "El incremento de peso es de 2,5 kg, o de 5 lb con pesos en lb. Para cambiarlo en un ejercicio, toca el ✎ que tiene al lado en la sugerencia, o la mancuerna del ejercicio en «Perfil» → «Mis ejercicios».",
          "Escribe «Cuánto subir», hasta 100 y con un decimal como máximo, elige kg o lb y toca «Guardar»: se aplica a todas las rutinas con ese nombre de ejercicio. «Usar el predeterminado» lo deshace.",
          "Un incremento de peso en kg no se convierte a lb, ni al revés: con pesos en la otra unidad se usa el predeterminado.",
        ],
        example:
          "Press banca, 8 - 10: la última vez hiciste 3 series de 10 con 60 kg, así que te sugiere 8 con 62,5 kg.",
      },
      history: {
        title: "Historial y calendario",
        summary:
          "Cada timer y cada rutina que terminas se guarda en «Historial», con tu racha de semanas seguidas.",
        steps: [
          "Abre «Historial». En «Sesiones» ves cada entrenamiento terminado, del más nuevo al más antiguo.",
          "Toca una sesión para ver cuándo fue, cuánto duró y, si es una rutina, cada serie con sus repeticiones y su peso.",
          "En una sesión de rutina, «Editar» corrige lo que anotaste mal: series, pesos, ejercicios, fecha y duración.",
          "Para borrar una sesión, toca su × y confirma con «Eliminar».",
          "«Calendario» muestra el mes con los días que entrenaste, con rutinas y timers marcados aparte; toca un día para ver sus sesiones.",
          "La racha cuenta las semanas seguidas, de lunes a domingo, con al menos una sesión.",
        ],
        example: "¿Entrenaste esta semana y la anterior? Verás «2 semanas seguidas».",
      },
      progress: {
        title: "Progreso y récords",
        summary:
          "Mira cuántas series tuvo cada músculo cada semana, cómo suben el peso, el 1RM estimado y el volumen de cada ejercicio, y tus récords personales, a partir de las rutinas que entrenas.",
        steps: [
          "En «Historial», toca «Progreso». Todo se calcula con tus últimas 100 sesiones; si editas una sesión, se recalcula.",
          "«Músculos por semana» suma las series que tuvo cada músculo de lunes a domingo, junto a las de la semana anterior; un músculo secundario cuenta media serie. ‹ y › cambian de semana. Toca un músculo para ver sus ejercicios.",
          "Elige el «Ejercicio» y qué muestra el gráfico. «Peso» es la serie más pesada de cada sesión de rutina. Con una sola sesión te dice el valor y su día; desde la segunda ves el gráfico.",
          "«1RM estimado» es lo máximo que podrías levantar una vez, calculado con el peso y las repeticiones de tu mejor serie de la sesión: es una estimación.",
          "«Volumen» suma peso × repeticiones de todas las series de la sesión, también las de calentamiento: 3 series de 10 con 60 kg son 1800 kg.",
          "«Récords personales» muestra, por ejercicio, «Mayor peso», «1RM estimado» y «Más repeticiones» (en series sin peso). Mientras entrenas, cada ejercicio muestra su «Récord» y lo celebra cuando lo superas.",
        ],
        example:
          "Press banca: 60 kg el 3 de marzo y 70 kg el 2 de abril; el gráfico sube y debajo dice «Último: 70 kg».",
      },
      plates: {
        title: "Calculadora de discos",
        summary: "Te dice qué discos poner a cada lado de la barra para llegar a un peso total.",
        steps: [
          "Ve a «Perfil» → «Calculadora de discos».",
          "Elige kg o lb y escribe el «Peso total».",
          "En «Barra», elige la tuya: 20, 15 o 10 kg (45, 35 o 25 lb).",
          "En «Discos que tienes», desmarca los que no tengas. La barra y los discos quedan guardados en este dispositivo.",
          "Verás «Por lado» y un dibujo de la barra cargada. Si el peso no sale exacto, te muestra el más cercano por debajo y por arriba. Los cierres no se cuentan.",
          "Al entrenar, el botón «Discos» junto al peso abre la calculadora, y «Usar» con el peso que elijas lo pone en la serie.",
        ],
        example: "100 kg con barra de 20 kg: «Por lado: 25 + 15».",
      },
      body: {
        title: "Mi cuerpo",
        summary: "Anota tu peso y tus medidas, y mira cómo cambian con el tiempo.",
        steps: [
          "Ve a «Perfil» → «Mi cuerpo» y elige tus «Unidades»: «kg/cm» o «lb/in».",
          "En «Nuevo registro», elige la «Fecha» (hoy o un día anterior) y escribe los valores que quieras: «Peso», «Cintura», «Pecho», «Cadera», «Brazo» o «Muslo».",
          "Toca «Guardar». Hay un registro por día: si guardas otra vez el mismo día, lo reemplaza.",
          "En «Registros» puedes editar o eliminar cada uno.",
          "En «Evolución», elige la «Medida» y el «Periodo»: «30 d», «90 d» o «Todo».",
          "Tus registros se guardan en tu cuenta, funcionan sin conexión y se incluyen en «Exportar mis datos».",
        ],
        example:
          "Cada lunes anotas tu peso, como 80,5 kg; en «Evolución», con «90 d», ves cómo cambió en tres meses.",
      },
      contacts: {
        title: "Contactos y compartir",
        summary:
          "Agrega personas por email o con un código QR y envíales una copia de tus rutinas.",
        steps: [
          "En «Perfil», activa «Permitir que me encuentren por email»: quien escriba tu email exacto verá tu nombre y tu foto de Google.",
          "En «Perfil» → «Contactos», escribe el «Email del contacto» y toca «Agregar». Esa persona también debe tener activada esa opción. Puedes tener hasta 50 contactos.",
          "O muéstrale «Mi QR de contacto»: lo escanea con la cámara de su teléfono y toca «Agregar contacto». El código contiene tu email. «Compartir SporTime» muestra otro QR, para abrir la app.",
          "Para compartir una rutina, ábrela, toca «Compartir», elige quién recibe una copia, toca «Continuar» y luego «Enviar». Necesitas conexión.",
          "Las rutinas que te envían aparecen solas en «Rutinas», marcadas como «Nueva».",
          "Desde una rutina recibida puedes bloquear a quien te la envió; lo desbloqueas en «Contactos» → «Bloqueados».",
        ],
        example:
          "Agregas a ana@ejemplo.com, le compartes tu rutina Empuje y ella recibe su propia copia, con tu nombre, foto y email de Google.",
      },
      data: {
        title: "Tus datos",
        summary:
          "Exporta tu historial, usa la app sin conexión, instálala y decide qué pasa con tu cuenta.",
        steps: [
          "«Exportar mis datos», en «Perfil», descarga tu historial: «Descargar CSV» para una planilla o «Descargar JSON» con todos los detalles. Necesitas conexión.",
          "Después de la primera visita, la app abre y cronometra sin conexión. Lo que guardes sin conexión se envía cuando vuelve.",
          "Si en «Perfil» aparece «Instalar app», tócala para instalarla; en iPhone te explica los pasos.",
          "«Cerrar sesión» primero envía lo pendiente; si algo no se puede enviar, te avisa y puedes elegir «Quedarme». Después borra de este dispositivo la copia de tu cuenta.",
          "«Eliminar cuenta» borra para siempre tu cuenta y tus datos: entrenamientos guardados, rutinas, sesiones, medidas, los músculos que asignas a un ejercicio, el incremento de peso que eliges para un ejercicio y contactos. Antes te pregunta: «Eliminar mi cuenta» la borra y «Conservar mi cuenta» cancela. No se puede deshacer.",
          "Las rutinas que compartiste se quedan con quienes las recibieron. «Privacidad» explica qué guardamos y dónde.",
        ],
        example:
          "Descargas el CSV y lo abres en una planilla: una fila por serie, con la fecha, el ejercicio, las repeticiones y el peso.",
      },
      feedback: {
        title: "Comentarios",
        summary: "Escríbenos sobre un problema o una idea, por correo.",
        steps: [
          "Ve a «Perfil» → «Configuración», o al final de «Cómo usar», y toca «Enviar comentarios».",
          "Toca «Abrir correo» y escribe arriba de los datos ya completados: la versión de la app, tu navegador y sistema, tu pantalla, tu idioma y si la app está instalada. Puedes borrar esos datos. No se agrega nada de tu cuenta ni de tus entrenamientos.",
          "Envíalo desde tu app de correo: nos llega desde tu dirección, así que podemos responderte.",
          "Si no se abre ningún correo, toca «Copiar» para llevar nuestra dirección y los datos adonde leas tu correo.",
        ],
        example:
          "La voz no hace la cuenta atrás en tu teléfono: tocas «Enviar comentarios», escribes qué pasó y lo envías.",
      },
      language: {
        title: "Idioma",
        summary: "La app está en español y en inglés, y empieza en el idioma de tu navegador.",
        steps: [
          "Ve a «Perfil».",
          "En «Idioma», toca ES para español o EN para inglés.",
          "El cambio es inmediato y queda guardado en este dispositivo.",
        ],
        example:
          "Si tu navegador está en inglés, toca ES en «Idioma» y toda la app pasa a español.",
      },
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
          "Los músculos se deducen del nombre de cada ejercicio, salvo que los elijas tú. «Sin músculos asignados» lista los ejercicios cuyo nombre la app no reconoció.",
          "Para corregir un ejercicio, toca el ✎ que tiene al lado, ahí o entre los ejercicios de un músculo. «Revisar músculos de esta sesión» los muestra todos, cada uno con su ✎.",
          "Marca cada músculo como «Principal», «Secundario» o «No» y toca «Guardar»: se aplica a todas las sesiones con ese nombre de ejercicio. «Usar lo detectado por la app» lo deshace.",
        ],
        example:
          "Press banca, 4 series: pecho 4 series (principal); tríceps y hombros, 2 cada uno (secundarios).",
      },
      myExercises: {
        title: "Mis ejercicios",
        summary:
          "Reúne los ejercicios de tus rutinas y de todo tu historial, con los músculos de cada uno, para corregirlos.",
        steps: [
          "Ve a «Perfil» → «Mis ejercicios». Necesitas conexión para ver los de todo tu historial.",
          "Cada ejercicio muestra sus músculos y de dónde salen: «automático» si los dedujo la app, «tuyo» si los elegiste tú. Si elegiste su incremento de peso, también lo ves; la mancuerna lo cambia.",
          "Activa «Solo los no reconocidos» para ver los que la app no reconoce y todavía no corregiste.",
          "Toca el ✎ de un ejercicio, marca cada músculo como «Principal», «Secundario» o «No» y toca «Guardar»: se aplica a todas las sesiones con ese nombre, pasadas y futuras.",
          "Los nombres que solo cambian en mayúsculas, acentos o signos son el mismo ejercicio: ves el que usaste por última vez.",
          "En el editor de una rutina, los músculos y el ✎ de cada ejercicio están debajo de su nombre.",
        ],
        example:
          "La app no reconoce Malabares: tocas su ✎, marcas Antebrazos como «Principal» y desde entonces cuenta en el mapa muscular.",
      },
    },
    open: (titles) => `Ayuda: ${names.format(titles)}`,
    title: "Ayuda",
    exampleLabel: "Ejemplo:",
    close: "Cerrar",
    dismissTip: "Cerrar sugerencia",
    whatsNew: "Novedades",
    whatsNewIntro: "Lo nuevo en SporTime desde la última vez que la usaste.",
    howItWorks: "Cómo funciona",
    howItWorksOf: (title) => `Cómo funciona: ${title}`,
    guide: "Cómo usar",
    guideIntro: "Toca un tema para ver cómo funciona, paso a paso.",
    tour: {
      title: "Recorrido de bienvenida",
      step: (current, total) => `Paso ${current} de ${total}`,
      welcome: "Te damos la bienvenida a SporTime",
      welcomeText:
        "Cronometra tus entrenamientos, planifica tus rutinas y mira tu progreso, todo en una sola app.",
      back: "Atrás",
      next: "Siguiente",
      createRoutine: "Crear mi primera rutina",
      goToApp: "Ir a la app",
    },
    tips: {
      supersets:
        "¿Quieres hacer ejercicios seguidos? Usa «Agrupar con el siguiente» para armar una superserie.",
      muscleMap: "Toca un músculo para ver qué ejercicios lo trabajaron.",
    },
  },
};
