// Unplug, by Antonio36996. SPDX-License-Identifier: AGPL-3.0-only. Additional terms: NOTICE.md
const plural = (n, one, many) => `${n} ${Math.abs(n) === 1 ? one : many}`;

const en = {
  locale: 'en-GB', week: 'MTWTFSS',
  'left': '{working} working and {natural} calendar days left in {year}',
  'meter': 'TIME OFF', 'meterYear': 'TIME OFF {year}', 'meter.working': '{n} working left', 'meter.natural': '{n} calendar left',
  'spends': 'uses {working} working, {natural} calendar', 'recovers': 'gives back {working} working, {natural} calendar',
  'widget.back': ({ days, date }) => (days === 1 ? 'back tomorrow' : `back on ${date}`),
  'next': (n) => (n === 1 ? 'next one: tomorrow' : `next one in ${n} days`),
  'days': (n) => plural(n, 'day', 'days'),
  'cost': ({ natural, working }) => `${natural} calendar, ${working} working`,
  'over': 'Over your allowance: {natural} calendar, {working} working left',
  'streak': ({ length, from, to }) => (length === 1 ? `1 day unplugged: ${from}` : `${length} days in a row unplugged: ${from} to ${to}`),
  'legend.off': 'time off', 'legend.holiday': 'holiday', 'legend.rest': 'weekend',
  'year': 'Year', 'settings': 'Settings', 'cancel': 'Cancel', 'backMonth': 'Back to month', 'goToday': 'Go to today',
  'unplugN': (n) => `Unplug ${plural(n, 'day', 'days')}`, 'plugN': (n) => `Plug in ${plural(n, 'day', 'days')}`, 'saveChanges': 'Save changes',
  'hint': 'Tap a cable to pull it. Swipe to change month.', 'hintEdit': 'Slide over more ports to do several at once.', 'prev': 'Previous', 'following': 'Next',
  'work': 'WORK', 'workYear': '{plugged} of {total} days in {year}', 'workMonth': '{plugged} of {total} days this month', 'workToggle': 'Switch between the year and this month', 'workRest': 'weekends', 'workRestToggle': 'Count weekends too',
  'yearTitle': 'YEAR {year}', 'yearNote': 'days plugged in each month', 'plugged': 'Plugged in', 'unplugged': 'Unplugged', 'free': 'uses no days off',
  'noCalendar': 'No holidays for {year}. Add them',
  'state.on': 'plugged in, you work', 'state.off': 'day off, unplugged', 'state.holiday': 'holiday', 'state.rest': 'rest day', 'today': 'today',
  'login.title': 'WHO IS THERE?', 'login.password': 'Password', 'login.enter': 'Plug in', 'logout': 'Sign out',
  'offline': (n) => (n ? `Offline: ${plural(n, 'change', 'changes')} waiting` : 'Offline'), 'saved': 'Saved', 'copied': 'Copied',
  'period.title': 'Fix this period', 'period.help': 'The app counts {natural} calendar and {working} working. If your company counted it differently, write their numbers here. Changing the days of this period clears the correction.',
  'period.corrected': 'corrected', 'period.natural': 'Calendar days', 'period.working': 'Working days', 'period.reset': 'Use the app’s count', 'save': 'Save',
  'about': 'Unplug, by {author}', 'about.source': 'Free software: source code and licence',
  'look': 'Look', 'look.auto': 'Automatic', 'look.light': 'Light', 'look.dark': 'Dark', 'look.oled': 'OLED', 'look.help': 'Automatic is light or dark, like the device. Each device keeps its own.',
  'set.language': 'Language', 'set.auto': 'Same as the device',
  'set.counting': 'Counting', 'set.countingHelp': 'Choose how calendar days are charged. Working days are always the cables you pull.',
  'count.fullWeeks': 'Full weeks', 'count.fullWeeks.help': 'Monday to Friday uses 7. A single Friday uses 1.',
  'count.strict': 'Strict', 'count.strict.help': 'The rest days that follow always count. A single Friday uses 3.',
  'count.workdays': 'Only what I pull', 'count.workdays.help': 'Weekends never count. Monday to Friday uses 5.',
  'set.allowance': 'Holiday days per year', 'set.workWeek': 'I work on',
  'set.byYear': 'Each year on its own', 'set.holidaysOf': 'Public holidays in {year}', 'set.addByHand': 'Add one by hand',
  'set.yearAllowance': 'More or fewer days in {year}?', 'set.yearAllowanceHelp': 'Normally you have {natural} calendar and {working} working days. Change it here only if {year} is different: you carry days over from last year, or started halfway through.',
  'set.yearAllowanceOpen': 'Set other days for {year}', 'set.yearAllowanceEmpty': 'Write the full total for that year. Leave both empty to go back to the usual days.',
  'set.holidays': (n) => plural(n, 'holiday', 'holidays'), 'set.noHolidays': 'There are none yet, so the app treats them as working days. Import them above, or add them one by one.', 'set.addHoliday': 'Add holiday', 'set.date': 'Date', 'set.holidayName': 'Holiday', 'set.scope': 'Type', 'remove': 'Remove {name}',
  'scope.national': 'National', 'scope.regional': 'Regional', 'scope.local': 'Local', 'scope.company': 'Company',
  'set.import': 'Import the holidays with AI', 'set.importHelp': 'Ask any AI assistant to fill it in for your town: write the place, copy the request, and paste the answer below. A JSON or CSV file works too.',
  'set.place': 'Town, region and country', 'set.copyPrompt': 'Copy request for the AI', 'set.paste': 'Paste the calendar here', 'set.file': 'Choose a file', 'set.check': 'Check it',
  'set.preview': '{count} for {year}. This replaces the holidays you had for that year. Check them against an official source.', 'set.confirmImport': 'Import {year}',
  'set.exportCalendar': 'Download this calendar', 'set.backup': 'Backup', 'set.backupHelp': 'Everything in one file: days off, calendars and settings.', 'set.download': 'Download backup', 'set.restore': 'Restore backup', 'set.restoreConfirm': 'Restoring replaces everything you have now. Continue?',
  'err.network': 'Could not reach the server. Try again.', 'err.password': 'That password is not right.', 'err.tooMany': 'Too many attempts. Wait 10 minutes.', 'err.session': 'Your session ended. Sign in again.',
  'err.server': 'The server had a problem. Nothing was changed.', 'err.year': 'The year is missing or not valid.', 'err.allowance': 'Days must be whole numbers from 0 to 366.', 'err.dates': 'The list of dates is not valid.',
  'err.date': '“{value}” is not a valid date. Use YYYY-MM-DD.', 'err.otherYear': '{value} does not belong to {year}.', 'err.settings': 'Those settings are not valid.', 'err.workWeek': 'Pick at least one work day.',
  'err.calendar': 'This does not look like a calendar.', 'err.holidays': 'There is no list of holidays in it.', 'err.backup': 'This is not an Unplug backup.', 'err.empty': 'There is nothing to import.', 'err.json': 'The JSON is broken. Copy the whole answer again.',
  'server': 'Server (optional)', 'server.help': 'Everything is kept on this phone. If you run your own Unplug server, connect it to use the same data on every device.',
  'server.open': 'Connect to my server', 'server.change': 'Change the connection', 'server.url': 'Address', 'server.password': 'Unplug password',
  'server.access': 'Cloudflare Access, only if you use it', 'server.accessHelp': 'Create a service token and add a policy with the Service Auth action. Leave both empty if there is no Access in front.',
  'server.clientId': 'Client ID', 'server.clientSecret': 'Client Secret', 'server.kept': 'Saved. Write to change it',
  'server.test': 'Test and save', 'server.testing': 'Connecting…', 'server.connected': 'Connected', 'server.to': 'Connected to {host}', 'server.synced': 'Last synced: {time}.', 'server.never': 'Not synced yet.', 'server.pending': (n) => `${plural(n, 'change', 'changes')} waiting to be sent.`,
  'server.forget': 'Stop using the server', 'server.forgetConfirm': 'The data stays on this phone and on the server, but they stop being the same. Continue?',
  'server.losePending': (n) => `${plural(n, 'change has', 'changes have')} not reached the server and will be lost. Continue?`,
  'both.title': 'Which data do you keep?', 'both.help': 'This phone and the server have different data. The one you do not choose is replaced.',
  'both.phone': (n) => `This phone: ${plural(n, 'day off', 'days off')}`, 'both.server': (n) => `Server: ${plural(n, 'day off', 'days off')}`, 'both.useServer': 'Keep the server’s', 'both.usePhone': 'Keep this phone’s',
  'devices': 'Server', 'devices.help': 'Your data lives on {host}. These phones use it with the Android app:', 'devices.none': 'Your data lives on {host}. No phone uses it yet: connect the Android app from its Settings, under Server.', 'devices.offline': 'The list of phones needs a connection.',
  'devices.removeConfirm': ({ name }) => `Remove ${name}? It stops syncing, but keeps the data it already has. To use it again, type the password on it.\n\nIf it was lost or stolen, delete its Cloudflare token and change the Unplug password as well.`, 'devices.removed': 'Removed',
  'err.removed': 'This phone was removed from the server. To use it again, type the password.',
  'err.access': 'Cloudflare Access refused the Client ID or the Client Secret.', 'err.notUnplug': 'That address answers, but it is not an up-to-date Unplug server.', 'err.url': 'That address is not valid.', 'err.https': 'Use https. Plain http only works inside your home network.', 'err.change': 'The server did not understand a change.', 'err.file': 'The file could not be saved.',
  'err.period': 'That period no longer exists.', 'err.tooBig': 'That file is too big.', 'err.notFound': 'Not found.', 'err.forbidden': 'Request refused.',
  'prompt': ({ place, year }) => `Give me the official public holidays for ${year} in ${place}, including national, regional and local (town) holidays.

Look them up in official sources (government gazette, regional or town council website). Do not guess: if you cannot confirm a date, leave it out and tell me after the JSON.

Reply with a JSON code block in exactly this format:

{
  "format": "unplug-calendar",
  "year": ${year},
  "name": "${place}",
  "holidays": [
    { "date": "${year}-01-01", "name": "New Year's Day", "scope": "national" }
  ]
}

Rules:
- "date" is YYYY-MM-DD and must be in ${year}.
- "scope" is one of: national, regional, local, company.
- Include holidays that fall on a weekend. If one is officially moved to another day, use the day it is observed.`,
};

const es = {
  locale: 'es-ES', week: 'LMXJVSD',
  'left': 'Quedan {working} laborables y {natural} naturales en {year}',
  'meter': 'VACACIONES', 'meterYear': 'VACACIONES {year}',
  'meter.working': ({ n }) => (n === 1 ? 'Queda 1 laborable' : `Quedan ${n} laborables`),
  'meter.natural': ({ n }) => (n === 1 ? 'Queda 1 natural' : `Quedan ${n} naturales`),
  'spends': ({ working, natural }) => `gasta ${plural(working, 'laborable', 'laborables')}, ${plural(natural, 'natural', 'naturales')}`,
  'recovers': ({ working, natural }) => `recuperas ${plural(working, 'laborable', 'laborables')}, ${plural(natural, 'natural', 'naturales')}`,
  'widget.back': ({ days, date }) => (days === 1 ? 'vuelves mañana' : `vuelves el ${date}`),
  'next': (n) => (n === 1 ? 'la próxima, mañana' : `próxima en ${n} días`),
  'days': (n) => plural(n, 'día', 'días'),
  'cost': ({ natural, working }) => `${plural(natural, 'natural', 'naturales')}, ${plural(working, 'laborable', 'laborables')}`,
  'over': 'Te pasas: {natural} naturales, {working} laborables',
  'streak': ({ length, from, to }) => (length === 1 ? `1 día desconectado: ${from}` : `${length} días seguidos desconectado: ${from} a ${to}`),
  'legend.off': 'vacaciones', 'legend.holiday': 'fiesta', 'legend.rest': 'finde',
  'year': 'Año', 'settings': 'Ajustes', 'cancel': 'Cancelar', 'backMonth': 'Volver al mes', 'goToday': 'Ir a hoy',
  'unplugN': (n) => `Desconectar ${plural(n, 'día', 'días')}`, 'plugN': (n) => `Conectar ${plural(n, 'día', 'días')}`, 'saveChanges': 'Guardar cambios',
  'hint': 'Toca un cable para soltarlo. Desliza para cambiar de mes.', 'hintEdit': 'Desliza por más puertos para hacer varios a la vez.', 'prev': 'Anterior', 'following': 'Siguiente',
  'work': 'TRABAJO', 'workYear': '{plugged} de {total} días de {year}', 'workMonth': '{plugged} de {total} días de este mes', 'workToggle': 'Cambiar entre el año y este mes', 'workRest': 'con findes', 'workRestToggle': 'Contar también los findes',
  'yearTitle': 'AÑO {year}', 'yearNote': 'días conectados cada mes', 'plugged': 'Conectado', 'unplugged': 'Desconectado', 'free': 'no gasta vacaciones',
  'noCalendar': 'Faltan los festivos de {year}. Añádelos',
  'state.on': 'conectado, trabajas', 'state.off': 'vacaciones, desconectado', 'state.holiday': 'fiesta', 'state.rest': 'descanso', 'today': 'hoy',
  'login.title': '¿QUIÉN ES?', 'login.password': 'Contraseña', 'login.enter': 'Conectar', 'logout': 'Cerrar sesión',
  'offline': (n) => (n ? `Sin conexión: ${plural(n, 'cambio pendiente', 'cambios pendientes')}` : 'Sin conexión'), 'saved': 'Guardado', 'copied': 'Copiado',
  'period.title': 'Corregir este período', 'period.help': 'La app cuenta {natural} naturales y {working} laborables. Si tu empresa lo ha contado de otra forma, pon aquí sus números. Si cambias los días de este período, la corrección se borra.',
  'period.corrected': 'corregido', 'period.natural': 'Días naturales', 'period.working': 'Días laborables', 'period.reset': 'Usar la cuenta de la app', 'save': 'Guardar',
  'about': 'Unplug, de {author}', 'about.source': 'Software libre: código y licencia',
  'look': 'Aspecto', 'look.auto': 'Automático', 'look.light': 'Claro', 'look.dark': 'Oscuro', 'look.oled': 'OLED', 'look.help': 'Automático es claro u oscuro, como el dispositivo. Cada dispositivo guarda el suyo.',
  'set.language': 'Idioma', 'set.auto': 'El del dispositivo',
  'set.counting': 'Cómo se cuenta', 'set.countingHelp': 'Elige cómo se gastan los naturales. Los laborables son siempre los cables que sueltas.',
  'count.fullWeeks': 'Semanas enteras', 'count.fullWeeks.help': 'De lunes a viernes gasta 7. Un viernes suelto gasta 1.',
  'count.strict': 'Estricto', 'count.strict.help': 'El descanso que viene detrás cuenta siempre. Un viernes suelto gasta 3.',
  'count.workdays': 'Solo lo que suelto', 'count.workdays.help': 'El finde nunca cuenta. De lunes a viernes gasta 5.',
  'set.allowance': 'Días de vacaciones al año', 'set.workWeek': 'Trabajo los',
  'set.byYear': 'Cosas de cada año', 'set.holidaysOf': 'Fiestas de {year}', 'set.addByHand': 'Añadir una a mano',
  'set.yearAllowance': '¿Más o menos días en {year}?', 'set.yearAllowanceHelp': 'Lo normal son {natural} naturales y {working} laborables. Cámbialo aquí solo si {year} es distinto: te sobraron días del año anterior o empezaste a mitad de año.',
  'set.yearAllowanceOpen': 'Poner otros días para {year}', 'set.yearAllowanceEmpty': 'Escribe el total de ese año. Deja los dos vacíos para volver a los de siempre.',
  'set.holidays': (n) => plural(n, 'fiesta', 'fiestas'), 'set.noHolidays': 'Aún no hay ninguna, así que la app las cuenta como días de trabajo. Impórtalas aquí arriba o añádelas una a una.', 'set.addHoliday': 'Añadir fiesta', 'set.date': 'Fecha', 'set.holidayName': 'Fiesta', 'set.scope': 'Tipo', 'remove': 'Quitar {name}',
  'scope.national': 'Nacional', 'scope.regional': 'Autonómica', 'scope.local': 'Local', 'scope.company': 'Empresa',
  'set.import': 'Importar las fiestas con IA', 'set.importHelp': 'Pídele a cualquier IA que lo rellene para tu pueblo: escribe el lugar, copia la petición y pega aquí la respuesta. También vale un archivo JSON o CSV.',
  'set.place': 'Municipio, provincia y país', 'set.copyPrompt': 'Copiar petición para la IA', 'set.paste': 'Pega aquí el calendario', 'set.file': 'Elegir archivo', 'set.check': 'Comprobar',
  'set.preview': '{count} para {year}. Sustituyen a las que tenías de ese año. Compruébalas en una fuente oficial.', 'set.confirmImport': 'Importar {year}',
  'set.exportCalendar': 'Descargar este calendario', 'set.backup': 'Copia de seguridad', 'set.backupHelp': 'Todo en un archivo: vacaciones, calendarios y ajustes.', 'set.download': 'Descargar copia', 'set.restore': 'Restaurar copia', 'set.restoreConfirm': 'Restaurar sustituye todo lo que tienes ahora. ¿Continuar?',
  'err.network': 'No se ha podido conectar con el servidor. Prueba otra vez.', 'err.password': 'Esa contraseña no es correcta.', 'err.tooMany': 'Demasiados intentos. Espera 10 minutos.', 'err.session': 'La sesión ha terminado. Vuelve a entrar.',
  'err.server': 'El servidor ha tenido un problema. No se ha cambiado nada.', 'err.year': 'Falta el año o no es válido.', 'err.allowance': 'Los días tienen que ser números enteros de 0 a 366.', 'err.dates': 'La lista de fechas no es válida.',
  'err.date': '«{value}» no es una fecha válida. Usa AAAA-MM-DD.', 'err.otherYear': '{value} no es de {year}.', 'err.settings': 'Esos ajustes no son válidos.', 'err.workWeek': 'Elige al menos un día de trabajo.',
  'err.calendar': 'Esto no parece un calendario.', 'err.holidays': 'No contiene ninguna lista de fiestas.', 'err.backup': 'Esto no es una copia de Unplug.', 'err.empty': 'No hay nada que importar.', 'err.json': 'El JSON está mal. Copia otra vez la respuesta entera.',
  'server': 'Servidor (opcional)', 'server.help': 'Todo se guarda en este móvil. Si tienes tu propio servidor de Unplug, conéctalo para ver los mismos datos en todos tus dispositivos.',
  'server.open': 'Conectar con mi servidor', 'server.change': 'Cambiar la conexión', 'server.url': 'Dirección', 'server.password': 'Contraseña de Unplug',
  'server.access': 'Cloudflare Access, solo si lo usas', 'server.accessHelp': 'Crea un token de servicio y añade una política con la acción Service Auth. Déjalos vacíos si no hay Access delante.',
  'server.clientId': 'Client ID', 'server.clientSecret': 'Client Secret', 'server.kept': 'Guardado. Escribe para cambiarlo',
  'server.test': 'Probar y guardar', 'server.testing': 'Conectando…', 'server.connected': 'Conectado', 'server.to': 'Conectado a {host}', 'server.synced': 'Última sincronización: {time}.', 'server.never': 'Aún no se ha sincronizado.', 'server.pending': (n) => `${plural(n, 'cambio', 'cambios')} por enviar.`,
  'server.forget': 'Dejar de usar el servidor', 'server.forgetConfirm': 'Los datos se quedan en este móvil y en el servidor, pero dejarán de ser los mismos. ¿Continuar?',
  'server.losePending': (n) => `${plural(n, 'cambio no ha llegado', 'cambios no han llegado')} al servidor y se perderán. ¿Continuar?`,
  'both.title': '¿Qué datos conservas?', 'both.help': 'Este móvil y el servidor tienen datos distintos. Los que no elijas se sustituyen.',
  'both.phone': (n) => `Este móvil: ${plural(n, 'día', 'días')} de vacaciones`, 'both.server': (n) => `Servidor: ${plural(n, 'día', 'días')} de vacaciones`, 'both.useServer': 'Conservar los del servidor', 'both.usePhone': 'Conservar los de este móvil',
  'devices': 'Servidor', 'devices.help': 'Tus datos están en {host}. Estos móviles los usan con la app de Android:', 'devices.none': 'Tus datos están en {host}. Aún no los usa ningún móvil: conecta la app de Android desde sus Ajustes, en Servidor.', 'devices.offline': 'Para ver los móviles hace falta conexión.',
  'devices.removeConfirm': ({ name }) => `¿Quitar ${name}? Dejará de sincronizar, pero conservará los datos que ya tiene. Para volver a usarlo, habrá que escribir la contraseña en él.\n\nSi lo has perdido o te lo han robado, borra también su token de Cloudflare y cambia la contraseña de Unplug.`, 'devices.removed': 'Quitado',
  'err.removed': 'Este móvil se quitó del servidor. Para volver a usarlo, escribe la contraseña.',
  'err.access': 'Cloudflare Access ha rechazado el Client ID o el Client Secret.', 'err.notUnplug': 'Esa dirección responde, pero no es un servidor de Unplug actualizado.', 'err.url': 'Esa dirección no es válida.', 'err.https': 'Usa https. El http normal solo funciona dentro de la red de casa.', 'err.change': 'El servidor no ha entendido un cambio.', 'err.file': 'No se ha podido guardar el archivo.',
  'err.period': 'Ese período ya no existe.', 'err.tooBig': 'El archivo es demasiado grande.', 'err.notFound': 'No encontrado.', 'err.forbidden': 'Petición rechazada.',
  'prompt': ({ place, year }) => `Dame los festivos oficiales de ${year} en ${place}: nacionales, autonómicos y locales (los del municipio).

Búscalos en fuentes oficiales (BOE, boletín autonómico o provincial, web del ayuntamiento). No te inventes nada: si no puedes confirmar una fecha, no la pongas y dímelo después del JSON.

Responde con un bloque de código JSON exactamente con este formato:

{
  "format": "unplug-calendar",
  "year": ${year},
  "name": "${place}",
  "holidays": [
    { "date": "${year}-01-01", "name": "Año Nuevo", "scope": "national" }
  ]
}

Reglas:
- "date" va en formato AAAA-MM-DD y tiene que ser de ${year}.
- "scope" es uno de estos: national, regional, local, company.
- Incluye los festivos que caen en fin de semana. Si alguno se traslada oficialmente, pon el día en que se celebra.`,
};

const dictionaries = { en, es };
let dict = en;

export function setLanguage(choice) {
  const lang = choice ?? (navigator.language?.toLowerCase().startsWith('es') ? 'es' : 'en');
  dict = dictionaries[lang];
  document.documentElement.lang = lang;
}

/** Translate a key. `value` is a number/object for function entries, or the {placeholders}. */
export function t(key, value = {}) {
  const entry = dict[key];
  if (typeof entry === 'function') return entry(value);
  return (entry ?? key).replace(/\{(\w+)\}/g, (_, name) => value[name] ?? '');
}

const utc = (date) => new Date(`${date}T00:00:00Z`);
const format = (date, options) => new Intl.DateTimeFormat(dict.locale, { timeZone: 'UTC', ...options }).format(utc(date));
const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);

export const weekLetters = () => [...dict.week];
export const monthTitle = (year, month) => `${capital(format(`${year}-${String(month).padStart(2, '0')}-01`, { month: 'long' }))} ${year}`;
export const monthShort = (month) => format(`2027-${String(month).padStart(2, '0')}-01`, { month: 'short' }).slice(0, 3).toUpperCase();
export const shortDate = (date) => format(date, { day: 'numeric', month: 'short' });
/** "Monday 4" when it is less than a week away, "4 Jan" later. */
export const backDate = (date, days) => (days < 7 ? `${format(date, { weekday: 'long' })} ${+date.slice(8)}` : shortDate(date));
export const longDate = (date) => capital(format(date, { weekday: 'long', day: 'numeric', month: 'long' }));
export const listDate = (date) => capital(format(date, { weekday: 'short', day: 'numeric', month: 'short' }));
