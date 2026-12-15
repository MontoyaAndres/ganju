import { constants } from './constants';

/**
 * Project-data errors in the reader's language.
 *
 * The engine writes its messages in English, for the person or model that made
 * the call, and that is what error logs keep. The dashboard's calls say which
 * language they are read in, so the API's error handler swaps a known message
 * for its translation on the way out. A message with no entry stays English.
 *
 * Keys are the engine's own text with each interpolation as {0}, {1}, … in
 * order. A function entry gets the captured values, and can translate a
 * nested message (`Row 3: …`) or an English fragment of its own.
 */
type Render = (args: string[], nested: (message: string) => string) => string;

const ACCESS: Record<string, string> = {
  'read only': 'solo lectura',
  'read and add rows only': 'solo leer y agregar filas'
};

const BOUNDED: Record<string, string> = {
  'sorting it': 'ordenarla',
  'an aggregate over it': 'un agregado sobre ella'
};

const UNTERMINATED: Record<string, string> = {
  comment: 'un comentario',
  string: 'un texto entre comillas',
  'quoted name': 'un nombre entre comillas'
};

// What a refused update appends: why the row didn't match.
const guardSuffix = (suffix: string): string => {
  const missing = /^ Row (\d+) doesn't exist in ([\s\S]+)\.$/.exec(suffix);
  if (missing) return ` La fila ${missing[1]} no existe en ${missing[2]}.`;
  const current = /^ Current values: ([\s\S]*)\.$/.exec(suffix);
  if (current) return ` Valores actuales: ${current[1]}.`;
  return suffix;
};

// Meta's other template statuses, as the refusal writes them.
const TEMPLATE_STATUS_ES: Record<string, string> = {
  paused: 'pausada',
  disabled: 'desactivada',
  flagged: 'marcada',
  'in appeal': 'en apelación',
  'pending deletion': 'pendiente de eliminación',
  deleted: 'eliminada',
  'limit exceeded': 'por encima del límite'
};

// "The WhatsApp template x (es)", as a channel's refusal names it.
const mediaKindEs = (kind: string): string =>
  ({ image: 'imagen', video: 'video', document: 'documento' })[kind] ?? kind;

const templateLabel = (label: string): string =>
  label.replace(/^The WhatsApp template /, 'La plantilla de WhatsApp ');

export const DATA_ERROR_MESSAGES_ES: Record<string, string | Render> = {
  'Unknown column "{0}" in {1}. Columns: {2}.':
    'Columna desconocida "{0}" en {1}. Columnas: {2}.',
  'Unknown table "{0}". Tables: {1}.': 'Tabla desconocida "{0}". Tablas: {1}.',
  '"table" is the name of a table. Tables: {0}.':
    '"table" es el nombre de una tabla. Tablas: {0}.',
  'Not allowed: the assistant\'s access to "{0}" is {1}.': a =>
    `No permitido: el acceso del asistente a "${a[0]}" es ${ACCESS[a[1]] ?? a[1]}.`,
  "This conversation has no customer, so customer-scoped tables can't be used.":
    'Esta conversación no tiene cliente, así que no se pueden usar tablas limitadas al cliente.',
  '{0}: expected an ISO 8601 date and time.':
    '{0}: se esperaba una fecha y hora ISO 8601.',
  '{0}: "{1}" is not a date and time; use ISO 8601, e.g. 2026-10-19T09:00:00-05:00.':
    '{0}: "{1}" no es una fecha y hora; usa ISO 8601, p. ej. 2026-10-19T09:00:00-05:00.',
  '{0} is too long (over {1} characters).':
    '{0} es demasiado largo (más de {1} caracteres).',
  '{0} is required.': '{0} es obligatorio.',
  '{0} takes the id (a whole number) of a row in {1}.':
    '{0} recibe el id (un número entero) de una fila de {1}.',
  '{0} must be a whole number.': '{0} debe ser un número entero.',
  '{0} must be a number.': '{0} debe ser un número.',
  '{0} must be true or false.': '{0} debe ser true o false.',
  '{0} must be a date, YYYY-MM-DD.': '{0} debe ser una fecha, AAAA-MM-DD.',
  '{0} must be one of: {1}.': '{0} debe ser uno de: {1}.',
  '{0} must be an email address.': '{0} debe ser un correo electrónico.',
  '{0} must be a URL starting with http(s)://.':
    '{0} debe ser una URL que empiece por http(s)://.',
  '{0} must be a phone number.': '{0} debe ser un número de teléfono.',
  '{0} must be text.': '{0} debe ser texto.',
  'Column names are strings.': 'Los nombres de columna son textos.',
  '"{0}": only one level of relation is supported (relation.column).':
    '"{0}": solo se admite un nivel de relación (relacion.columna).',
  '"{0}" is not a relation, so "{1}" can\'t be used.':
    '"{0}" no es una relación, así que no se puede usar "{1}".',
  '{0} is one of: {1}.': '{0} es uno de: {1}.',
  '{0} compares with a number.': '{0} se compara con un número.',
  '{0}: expected a value or an operator object.':
    '{0}: se esperaba un valor o un objeto con un operador.',
  '"where" is an object: { column: value, column: { operator: value } }.':
    '"where" es un objeto: { columna: valor, columna: { operador: valor } }.',
  '"{0}" takes a list of where objects.':
    '"{0}" recibe una lista de objetos where.',
  'Each entry in "{0}" is a where object with at least one condition.':
    'Cada elemento de "{0}" es un objeto where con al menos una condición.',
  '{0}: to match several values use { "in": [...] }.':
    '{0}: para buscar varios valores usa { "in": [...] }.',
  '{0}: unknown operator "{1}". Operators: {2}.':
    '{0}: operador desconocido "{1}". Operadores: {2}.',
  '{0}.{1} takes a list of 1 to {2} values.':
    '{0}.{1} recibe una lista de 1 a {2} valores.',
  '{0}.{1} takes text.': '{0}.{1} recibe texto.',
  'This query uses {0} values; the limit is {1}. Use fewer "in" values or split it.':
    'Esta consulta usa {0} valores; el límite es {1}. Usa menos valores en "in" o divídela.',
  '"search" needs at least one word.':
    '"search" necesita al menos una palabra.',
  '"cursor" is not one this query returned; send the same table and sort with the cursor from the previous page.':
    '"cursor" no es uno que haya devuelto esta consulta; envía la misma tabla y orden con el cursor de la página anterior.',
  "A row with {0} values can't be written in one statement.":
    'Una fila con {0} valores no se puede escribir en una sola instrucción.',
  'Arguments are an object.': 'Los argumentos son un objeto.',
  '{0} is text.': '{0} es texto.',
  '{0} is up to {1} characters.': '{0} tiene hasta {1} caracteres.',
  '{0} is true or false.': '{0} es true o false.',
  'A column is an object: { "name", "type", ... }.':
    'Una columna es un objeto: { "name", "type", ... }.',
  '{0}: "type" is one of {1}.': '{0}: "type" es uno de {1}.',
  '{0}: an enum lists 1 to {1} "values".':
    '{0}: un enum tiene de 1 a {1} "values".',
  '{0}: each value is text, 1 to 100 characters.':
    '{0}: cada valor es un texto de 1 a 100 caracteres.',
  '{0}: "{1}" is listed twice.': '{0}: "{1}" aparece dos veces.',
  '{0}: only enum columns take "values".':
    '{0}: solo las columnas enum llevan "values".',
  '{0}: a relation names the table it points at in "table". Tables: {1}.':
    '{0}: una relación indica en "table" la tabla a la que apunta. Tablas: {1}.',
  '{0}: "onDelete" is one of {1}.': '{0}: "onDelete" es uno de {1}.',
  "{0} is required, so deleting the row it points at can't clear it; use restrict or cascade.":
    '{0} es obligatoria, así que borrar la fila a la que apunta no puede vaciarla; usa restrict o cascade.',
  '{0}: only relation columns take "table".':
    '{0}: solo las columnas de relación llevan "table".',
  '{0}: only integer and decimal columns take "min".':
    '{0}: solo las columnas integer y decimal llevan "min".',
  '{0}: "min" is a number.': '{0}: "min" es un número.',
  "{0}: a {1} column can't be unique.":
    '{0}: una columna {1} no puede ser única.',
  '{0}: only text and file columns can be searchable (text, long_text, email, url, phone, enum, file).':
    '{0}: solo las columnas de texto y de archivo pueden ser buscables (text, long_text, email, url, phone, enum, file).',
  "{0} takes a knowledge item's uri, e.g. resource://menu-photo.":
    '{0} lleva el uri de un elemento del conocimiento, p. ej. resource://menu-photo.',
  '{0}: a uri is at most {1} characters.':
    '{0}: un uri tiene como máximo {1} caracteres.',
  '"uris" lists 1 to {0} knowledge item uris.':
    '"uris" lista de 1 a {0} uris de elementos del conocimiento.',
  'No resource in this project has the uri {0}; link an existing resource by its uri.':
    'Ningún recurso de este proyecto tiene el uri {0}; enlaza un recurso que exista por su uri.',
  'File links are for the owner.': 'Los enlaces a archivos son para el dueño.',
  '"changes" lists 1 to {0} { from, to } pairs.':
    '"changes" lista de 1 a {0} pares { from, to }.',
  'Each change is { from, to }; to is null to clear.':
    'Cada cambio es { from, to }; to es null para quitar el enlace.',
  '{0}: a column named "rank" can\'t be searchable; rename it (e.g. "ranking").':
    '{0}: una columna llamada "rank" no puede ser buscable; cámbiale el nombre (p. ej. "ranking").',
  "{0}: a {1} column can't be filterable; mark it searchable instead.":
    '{0}: una columna {1} no puede ser filtrable; márcala como buscable.',
  "{0}: a {1} column can't have a default.":
    '{0}: una columna {1} no puede tener valor por defecto.',
  "{0}: a unique column can't have a default.":
    '{0}: una columna única no puede tener valor por defecto.',
  '{0}: the default is below the minimum, {1}.':
    '{0}: el valor por defecto está por debajo del mínimo, {1}.',
  '"access" is one of {0}.': '"access" es uno de {0}.',
  "{0}.{1} can't be unique: these values repeat: {2}.":
    '{0}.{1} no puede ser única: estos valores se repiten: {2}.',
  '{0}.{1} is required.': '{0}.{1} es obligatorio.',
  'Another row in {0} already has this {1}.':
    'Otra fila de {0} ya tiene este {1}.',
  "{0}.{1} can't go below {2}.": '{0}.{1} no puede bajar de {2}.',
  'Invalid value for {0}.{1} ({2}).': 'Valor no válido para {0}.{1} ({2}).',
  "A relation in {0} points at a row that doesn't exist, or other rows still point at this one.":
    'Una relación en {0} apunta a una fila que no existe, o hay otras filas que aún apuntan a esta.',
  'The database is full: delete or archive rows to make room.':
    'La base de datos está llena: elimina o archiva filas para liberar espacio.',
  'This call uses too many values at once.':
    'Esta llamada usa demasiados valores a la vez.',
  "The database refused this change to {0}; check the values against the table's columns.":
    'La base de datos rechazó este cambio en {0}; revisa los valores contra las columnas de la tabla.',
  '{0} has about {1} rows, so {2} needs a filter on an indexed column (id, or a column marked filterable, unique or a relation), or "{3}" marked filterable so it is indexed.':
    a =>
      `${a[0]} tiene unas ${a[1]} filas, así que ${BOUNDED[a[2]] ?? a[2]} necesita un filtro en una columna con índice (id, o una columna marcada como filtrable, única o una relación), o marcar "${a[3]}" como filtrable para indexarla.`,
  '{0} has about {1} rows, so {2} needs a filter on an indexed column (id, or a column marked filterable, unique or a relation).':
    a =>
      `${a[0]} tiene unas ${a[1]} filas, así que ${BOUNDED[a[2]] ?? a[2]} necesita un filtro en una columna con índice (id, o una columna marcada como filtrable, única o una relación).`,
  '"{0}" has no searchable columns; filter with "where" instead (e.g. { "name": { "contains": "..." } }).':
    '"{0}" no tiene columnas buscables; filtra con "where" (p. ej. { "name": { "contains": "..." } }).',
  '"limit" is 1 to {0}.': '"limit" va de 1 a {0}.',
  '"sort" takes up to {0} columns.': '"sort" admite hasta {0} columnas.',
  '"sort" is a list of column names; prefix with "-" for descending, e.g. ["-created_at"].':
    '"sort" es una lista de nombres de columna; antepón "-" para orden descendente, p. ej. ["-created_at"].',
  "{0} is json and can't be sorted.": '{0} es json y no se puede ordenar.',
  '"cursor" is not one this query returned.':
    '"cursor" no es uno que haya devuelto esta consulta.',
  '"include" is a list of relation columns, e.g. ["customer"].':
    '"include" es una lista de columnas de relación, p. ej. ["customer"].',
  '"{0}" is not a relation column; include takes relation columns.':
    '"{0}" no es una columna de relación; include recibe columnas de relación.',
  '"aggregate" is a list of 1 to {0} { "fn": ..., "column": ... }.':
    '"aggregate" es una lista de 1 a {0} { "fn": ..., "column": ... }.',
  'Each aggregate is { "fn": one of {0}, "column": ... }.':
    'Cada agregado es { "fn": uno de {0}, "column": ... }.',
  '"{0}" needs a "column".': '"{0}" necesita una "column".',
  '{0} needs a number column; "{1}" is {2}.':
    '{0} necesita una columna numérica; "{1}" es {2}.',
  '"times" multiplies two number columns.':
    '"times" multiplica dos columnas numéricas.',
  '"groupBy" takes up to {0} columns.': '"groupBy" admite hasta {0} columnas.',
  'A write needs an actor (user:, cli:, mcp:, channel:, function:, trigger: or system: followed by an id).':
    'Una escritura necesita un actor (user:, cli:, mcp:, channel:, function:, trigger: o system: seguido de un id).',
  "This organization's plan no longer includes Data, so the database is read-only. Upgrade to Pro to change it.":
    'El plan de esta organización ya no incluye Data, así que la base de datos es de solo lectura. Pasa a Pro para cambiarla.',
  'The database is full: delete or archive rows to make room. Reads, deletes and exports still work.':
    'La base de datos está llena: elimina o archiva filas para liberar espacio. Leer, eliminar y exportar siguen funcionando.',
  '{ "$ref": {0} } must point at an earlier single-row insert in this list (0-based).':
    '{ "$ref": {0} } debe apuntar a un insert anterior de una sola fila en esta lista (empezando en 0).',
  'An insert takes "values", an object of column: value.':
    'Un insert lleva "values", un objeto columna: valor.',
  '{0}.{1} is set by the database; leave it out.':
    '{0}.{1} lo asigna la base de datos; no lo envíes.',
  'Insert into {0} is missing required {1}.':
    'Al insert en {0} le falta {1}, que es obligatorio.',
  "{0}.{1} points at a table the assistant can't use.":
    '{0}.{1} apunta a una tabla que el asistente no puede usar.',
  "{0}.{1} points at {2}, which isn't one of this caller's tables.":
    '{0}.{1} apunta a {2}, que no es una de las tablas de quien llama.',
  '{0}.{1}: there is no row {2} in {3}.':
    '{0}.{1}: no hay ninguna fila {2} en {3}.',
  '{0} on {1} needs "id" or "where".': '{0} en {1} necesita "id" o "where".',
  '"id" is a whole number.': '"id" es un número entero.',
  '{0} on {1} needs a non-empty "where".':
    '{0} en {1} necesita un "where" no vacío.',
  '{0}: "where" on a write can\'t use relation paths; filter on this table\'s own columns.':
    '{0}: "where" en una escritura no puede usar rutas de relación; filtra por las columnas de esta tabla.',
  '"version" is the whole number the row was read with.':
    '"version" es el número entero con el que se leyó la fila.',
  'Row {0} in {1} was changed since it was read (now version {2}).':
    'La fila {0} de {1} cambió desde que se leyó (ahora va en la versión {2}).',
  'An operation is an object.': 'Una operación es un objeto.',
  '"op" is insert, update or delete.': '"op" es insert, update o delete.',
  '"id": { "$ref": {0} } points at a row inserted into {1}; a $ref as the id must name an insert into {2}.':
    '"id": { "$ref": {0} } apunta a una fila insertada en {1}; un $ref usado como id debe nombrar un insert en {2}.',
  'An insert takes "values" (one row) or "rows" (a list), not both.':
    'Un insert lleva "values" (una fila) o "rows" (una lista), no ambos.',
  '"rows" is a list of 1 to {0} rows.': '"rows" es una lista de 1 a {0} filas.',
  'Row {0}: {1}': (a, t) => `Fila ${a[0]}: ${t(a[1])}`,
  '"expect" is the number of rows that must change.':
    '"expect" es el número de filas que deben cambiar.',
  'This {0} would change more than {1} rows; narrow the "where".':
    'Este {0} cambiaría más de {1} filas; acota el "where".',
  'This {0} would remove more than {1} rows; narrow the "where".':
    'Este {0} eliminaría más de {1} filas; acota el "where".',
  'An update takes "set", an object of column: value.':
    'Un update lleva "set", un objeto columna: valor.',
  '{0}.{1} is set by the database.': '{0}.{1} lo asigna la base de datos.',
  '{0}.{1}: set a value, or { "increment": n } / { "decrement": n }.':
    '{0}.{1}: asigna un valor, o { "increment": n } / { "decrement": n }.',
  '{0} needs a number column and a number.':
    '{0} necesita una columna numérica y un número.',
  '{0}.{1} is a whole number; {2} by a whole number.':
    '{0}.{1} es un número entero; usa {2} con un número entero.',
  "Can't delete: {0} row in {1} still points at this row ({2}.{3}).":
    'No se puede eliminar: {0} fila de {1} aún apunta a esta fila ({2}.{3}).',
  "Can't delete: {0} row in {1} still points at these rows ({2}.{3}).":
    'No se puede eliminar: {0} fila de {1} aún apunta a estas filas ({2}.{3}).',
  "Can't delete: {0} row in {1} still point at this row ({2}.{3}).":
    'No se puede eliminar: {0} fila de {1} aún apunta a esta fila ({2}.{3}).',
  "Can't delete: {0} row in {1} still point at these rows ({2}.{3}).":
    'No se puede eliminar: {0} fila de {1} aún apunta a estas filas ({2}.{3}).',
  "Can't delete: {0} rows in {1} still points at this row ({2}.{3}).":
    'No se puede eliminar: {0} filas de {1} aún apuntan a esta fila ({2}.{3}).',
  "Can't delete: {0} rows in {1} still points at these rows ({2}.{3}).":
    'No se puede eliminar: {0} filas de {1} aún apuntan a estas filas ({2}.{3}).',
  "Can't delete: {0} rows in {1} still point at this row ({2}.{3}).":
    'No se puede eliminar: {0} filas de {1} aún apuntan a esta fila ({2}.{3}).',
  "Can't delete: {0} rows in {1} still point at these rows ({2}.{3}).":
    'No se puede eliminar: {0} filas de {1} aún apuntan a estas filas ({2}.{3}).',
  'This update would change more than {0} rows; narrow the "where".':
    'Este update cambiaría más de {0} filas; acota el "where".',
  '{0} on {1} changed {2} row, expected {3}; nothing was written.{4}': a =>
    `${a[0]} en ${a[1]} cambió ${a[2]} fila, se esperaba ${a[3]}; no se escribió nada.${guardSuffix(a[4])}`,
  '{0} on {1} changed {2} rows, expected {3}; nothing was written.{4}': a =>
    `${a[0]} en ${a[1]} cambió ${a[2]} filas, se esperaba ${a[3]}; no se escribió nada.${guardSuffix(a[4])}`,
  '"operations" is a list of 1 to {0} insert, update or delete operations.':
    '"operations" es una lista de 1 a {0} operaciones insert, update o delete.',
  'Operation {0} ({1}): {2}': (a, t) =>
    `Operación ${a[0]} (${a[1]}): ${t(a[2])}`,
  'A delete preview is for the owner.':
    'La vista previa de un borrado es para el dueño.',
  '"ids" lists row ids; leave it out for every row.':
    '"ids" lista ids de filas; omítelo para incluir todas las filas.',
  'A delete preview takes up to {0} ids.':
    'La vista previa de un borrado admite hasta {0} ids.',
  'There is no row {0} in {1}.': 'No hay ninguna fila {0} en {1}.',
  'A table is an object: { "name", "columns" }.':
    'Una tabla es un objeto: { "name", "columns" }.',
  'There is already a table "{0}".': 'Ya existe una tabla "{0}".',
  'A database holds up to {0} tables.':
    'Una base de datos tiene hasta {0} tablas.',
  '{0}: "columns" lists at least one column.':
    '{0}: "columns" lista al menos una columna.',
  'A table has up to {0} columns.': 'Una tabla tiene hasta {0} columnas.',
  '{0}.{1} is listed twice.': '{0}.{1} aparece dos veces.',
  '"displayColumn" is one of {0}\'s columns.':
    '"displayColumn" es una de las columnas de {0}.',
  'The change is an object.': 'El cambio es un objeto.',
  '"{0}" can\'t be changed here; tables take {1}.':
    '"{0}" no se puede cambiar aquí; las tablas admiten {1}.',
  "{0} can't be dropped while {1} points at it; drop or change those columns first.":
    'No se puede borrar {0} mientras {1} apunte a ella; borra o cambia esas columnas primero.',
  "{0} can't be dropped while {1} point at it; drop or change those columns first.":
    'No se puede borrar {0} mientras {1} apunten a ella; borra o cambia esas columnas primero.',
  '{0} already has a column "{1}".': '{0} ya tiene una columna "{1}".',
  '{0}.{1} is required, so existing rows need a value: give it a default, or add it optional, fill it in and then make it required.':
    '{0}.{1} es obligatoria, así que las filas existentes necesitan un valor: dale un valor por defecto, o agrégala opcional, rellénala y luego hazla obligatoria.',
  "{0}.{1} can't become {2}, required: these rows (and maybe more) don't fit: {3}. Nothing was changed.":
    '{0}.{1} no puede pasar a {2} obligatoria: estas filas (y quizá más) no encajan: {3}. No se cambió nada.',
  "{0}.{1} can't become {2}, required: these rows don't fit: {3}. Nothing was changed.":
    '{0}.{1} no puede pasar a {2} obligatoria: estas filas no encajan: {3}. No se cambió nada.',
  "{0}.{1} can't become {2}: these rows (and maybe more) don't fit: {3}. Nothing was changed.":
    '{0}.{1} no puede pasar a {2}: estas filas (y quizá más) no encajan: {3}. No se cambió nada.',
  "{0}.{1} can't become {2}: these rows don't fit: {3}. Nothing was changed.":
    '{0}.{1} no puede pasar a {2}: estas filas no encajan: {3}. No se cambió nada.',
  'The change would leave {0} row in {1} pointing at nothing; nothing was changed.':
    'El cambio dejaría {0} fila de {1} apuntando a nada; no se cambió nada.',
  'The change would leave {0} rows in {1} pointing at nothing; nothing was changed.':
    'El cambio dejaría {0} filas de {1} apuntando a nada; no se cambió nada.',
  '{0} needs at least one column; drop the table instead.':
    '{0} necesita al menos una columna; elimina la tabla en su lugar.',
  'The SQL has an unterminated {0}.': a =>
    `El SQL tiene ${UNTERMINATED[a[0]] ?? a[0]} sin cerrar.`,
  '"sql" is the SELECT to run.': '"sql" es el SELECT que se ejecuta.',
  'A named query is up to {0} characters.':
    'Una consulta guardada tiene hasta {0} caracteres.',
  'A named query is one statement: remove the ";" inside it.':
    'Una consulta guardada es una sola instrucción: quita el ";" que tiene dentro.',
  'A named query starts with SELECT or WITH; it only reads.':
    'Una consulta guardada empieza por SELECT o WITH; solo lee.',
  'Use named parameters (:from, :to) instead of "?", so each one can be described.':
    'Usa parámetros con nombre (:from, :to) en lugar de "?", para poder describir cada uno.',
  "{0} isn't allowed in a named query.":
    '{0} no está permitido en una consulta guardada.',
  '"{0}" isn\'t one of this database\'s tables or columns; named queries read the tables you defined.':
    '"{0}" no es una de las tablas o columnas de esta base de datos; las consultas guardadas leen las tablas que definiste.',
  'Parameter {0}: use lowercase letters, digits and _, starting with a letter.':
    'Parámetro {0}: usa minúsculas, dígitos y _, empezando por una letra.',
  'A named query takes up to {0} parameters.':
    'Una consulta guardada admite hasta {0} parámetros.',
  "The SQL doesn't compile: {0}.": 'El SQL no compila: {0}.',
  "A named query reads only this database's tables, with json_each and json_tree for JSON; not other virtual tables such as dbstat.":
    'Una consulta guardada lee solo las tablas de esta base de datos, con json_each y json_tree para JSON; no otras tablas virtuales como dbstat.',
  'A named query only reads: this one would change the database.':
    'Una consulta guardada solo lee: esta cambiaría la base de datos.',
  'A named query reads only this database\'s tables, not "{0}".':
    'Una consulta guardada lee solo las tablas de esta base de datos, no "{0}".',
  "A named query reads only this database's tables.":
    'Una consulta guardada lee solo las tablas de esta base de datos.',
  'There is no named query "{0}". Named queries: {1}.':
    'No hay ninguna consulta guardada "{0}". Consultas guardadas: {1}.',
  '"params" is a list of { name, type, description }.':
    '"params" es una lista de { name, type, description }.',
  'params[{0}] needs a name.': 'params[{0}] necesita un nombre.',
  'Parameter {0}: "type" is one of {1}.':
    'Parámetro {0}: "type" es uno de {1}.',
  'Declare the type of {0} in "params".': 'Declara el tipo de {0} en "params".',
  "The SQL doesn't use {0}.": 'El SQL no usa {0}.',
  'A named query is an object.': 'Una consulta guardada es un objeto.',
  'A named query needs a name: lowercase letters, digits and _, starting with a letter.':
    'Una consulta guardada necesita un nombre: minúsculas, dígitos y _, empezando por una letra.',
  'A database holds up to {0} named queries.':
    'Una base de datos tiene hasta {0} consultas guardadas.',
  "{0} reads a table where each customer sees only their own rows, and a function a bot calls for a customer can't run it: its SQL would read every customer's rows.":
    '{0} lee una tabla donde cada cliente ve solo sus propias filas, y una función que un bot llama para un cliente no puede ejecutarla: su SQL leería las filas de todos los clientes.',
  'There is no named query "{0}" the assistant may run.':
    'No hay ninguna consulta guardada "{0}" que el asistente pueda ejecutar.',
  '"params" is an object, e.g. { "from": "2026-10-01" }.':
    '"params" es un objeto, p. ej. { "from": "2026-10-01" }.',
  '{0} takes {1}; not {2}.': a =>
    `${a[0]} recibe ${a[1] === 'no parameters' ? 'ningún parámetro' : a[1]}; no ${a[2]}.`,
  '{0} reads all of {1}, which has about {2} rows; filter on an indexed column (id, or a column marked filterable, unique or a relation).':
    '{0} lee toda la tabla {1}, que tiene unas {2} filas; filtra por una columna con índice (id, o una columna marcada como filtrable, única o una relación).',
  '{0} failed: {1}.': '{0} falló: {1}.',
  '"when" is an object such as { "status": { "changedTo": "READY" } }.':
    '"when" es un objeto como { "status": { "changedTo": "READY" } }.',
  '"when" nests all / any at most {0} deep.':
    '"when" anida all / any hasta {0} niveles.',
  '"{0}" is a non-empty list of conditions, alone in its object.':
    '"{0}" es una lista no vacía de condiciones, sola en su objeto.',
  '"when" names {0}.{1}, which doesn\'t exist.':
    '"when" nombra {0}.{1}, que no existe.',
  '"when".{0} is a test: changedTo, changedFrom, changed or equals.':
    '"when".{0} es una prueba: changedTo, changedFrom, changed o equals.',
  '"when".{0}.{1}: a test is changedTo, changedFrom, changed or equals.':
    '"when".{0}.{1}: una prueba es changedTo, changedFrom, changed o equals.',
  '"when".{0}.changed is true.': '"when".{0}.changed es true.',
  '"when".{0}.{1} is a text, number, true / false or null.':
    '"when".{0}.{1} es un texto, un número, true / false o null.',
  '"when" holds at most {0} tests.': '"when" tiene como máximo {0} pruebas.',
  '{0} is at most {1} characters.': '{0} tiene como máximo {1} caracteres.',
  "{0} uses {{{1}}}, which isn't a column of {2}.":
    '{0} usa {{{1}}}, que no es una columna de {2}.',
  'A trigger runs one thing: "function", "webhook", "chat", "email" or "customer".':
    'Un disparador hace una sola cosa: "function", "webhook", "chat", "email" o "customer".',
  '"function" is the name of one of this project\'s functions.':
    '"function" es el nombre de una de las funciones de este proyecto.',
  '"webhook" is an https URL.': '"webhook" es una URL https.',
  '"webhook" must use https.': '"webhook" debe usar https.',
  '"chat" is { "channelId", "chatId", "text" }.':
    '"chat" es { "channelId", "chatId", "text" }.',
  '"email" is { "to", "subject", "text" }.':
    '"email" es { "to", "subject", "text" }.',
  '"email.to" is 1 to {0} email addresses.':
    '"email.to" son de 1 a {0} correos electrónicos.',
  '"customer" messages the row\'s customer, so {0} must be customer-scoped.':
    '"customer" le escribe al cliente de la fila, así que {0} debe estar limitada al cliente.',
  '"customer" is { "text", "template"?, "media"? }.':
    '"customer" es { "text", "template"?, "media"? }.',
  '"customer.media" is { "uri" }: a Knowledge item\'s uri, or "{{column}}" for a file column.':
    '"customer.media" es { "uri" }: el uri de un elemento de Conocimiento, o "{{column}}" para una columna de archivo.',
  '"customer.media" uses {{{0}}}, which isn\'t a file column of {1}.':
    '"customer.media" usa {{{0}}}, que no es una columna de archivo de {1}.',
  '"customer.media.uri" is one uri, or "{{column}}" alone.':
    '"customer.media.uri" es un uri, o "{{column}}" solo.',
  '"customer.template" is { "name", "language", "params"? }.':
    '"customer.template" es { "name", "language", "params"? }.',
  '"customer.template.params" is a list of texts.':
    '"customer.template.params" es una lista de textos.',
  'A trigger is an object.': 'Un disparador es un objeto.',
  'There is no table named {0}.': 'No hay ninguna tabla llamada {0}.',
  'A trigger needs "table".': 'Un disparador necesita "table".',
  '"on" is insert, update, delete, time or schedule.':
    '"on" es insert, update, delete, time o schedule.',
  // Schedules.
  'A schedule needs "every": "day" or "week".':
    'Una programación necesita "every": "day" o "week".',
  '"at" is a time of day, 24-hour, such as "21:00" or "08:30".':
    '"at" es una hora del día, en formato de 24 horas, como "21:00" o "08:30".',
  '"days" is for "every": "week" only.': '"days" es solo para "every": "week".',
  '"days" is a list of mon, tue, wed, thu, fri, sat and sun.':
    '"days" es una lista de mon, tue, wed, thu, fri, sat y sun.',
  'A schedule has no "{0}": it runs on the clock. Name a saved query in "query" for the rows it should carry.':
    'Una programación no tiene "{0}": corre según la hora. Indica una consulta guardada en "query" para las filas que debe llevar.',
  '"query" is the name of a saved query.':
    '"query" es el nombre de una consulta guardada.',
  'There is no saved query named {0}.':
    'No hay ninguna consulta guardada llamada {0}.',
  '"params" is an object, such as { "day": "{{today}}" }.':
    '"params" es un objeto, por ejemplo { "day": "{{today}}" }.',
  '"params" goes with "query".': '"params" va con "query".',
  '"skipEmpty" is true or false.': '"skipEmpty" es true o false.',
  '"skipEmpty" goes with "query".': '"skipEmpty" va con "query".',
  '{0} needs {1} in "params", such as { "{2}": "{{today}}" }.':
    '{0} necesita {1} en "params", por ejemplo { "{2}": "{{today}}" }.',
  '{0} is used by the schedule {1}; change or delete it first.':
    '{0} lo usa la programación {1}; cámbiala o elimínala primero.',
  'A schedule runs "email", "function" or "webhook".':
    'Una programación ejecuta "email", "function" o "webhook".',
  '"{0}" is for "on": "schedule" only.': '"{0}" es solo para "on": "schedule".',
  'A database holds up to {0} schedules.':
    'Una base de datos admite hasta {0} programaciones.',
  // Time triggers.
  '"after" is for "on": "time" only.': '"after" es solo para "on": "time".',
  'A time trigger needs "after": { "column", "minutes" }, such as { "column": "created_at", "minutes": 30 }.':
    'Un disparador por tiempo necesita "after": { "column", "minutes" }, por ejemplo { "column": "created_at", "minutes": 30 }.',
  '"after.column" is created_at, updated_at or a date or datetime column of {0}.':
    '"after.column" es created_at, updated_at o una columna de fecha o de fecha y hora de {0}.',
  '"after.minutes" is a whole number of minutes from {0} to {1} (30 days), negative for before the column\'s time.':
    '"after.minutes" es un número entero de minutos de {0} a {1} (30 días), negativo para antes de la hora de la columna.',
  '"after.minutes" can\'t be negative on {0}: that time has already passed when the row is written. Use a date or datetime column for a reminder before.':
    '"after.minutes" no puede ser negativo en {0}: esa hora ya pasó cuando se escribe la fila. Usa una columna de fecha o de fecha y hora para un recordatorio antes.',
  '"when".{0}.{1}: a time trigger reads the row as it is when it comes due, so its tests are "equals" only.':
    '"when".{0}.{1}: un disparador por tiempo lee la fila tal como está cuando se cumple el plazo, así que sus pruebas son solo "equals".',
  'A database holds up to {0} time triggers.':
    'Una base de datos tiene hasta {0} disparadores por tiempo.',
  '{0}.{1} stays a date or datetime while time triggers count from it ({2}); change or delete them first.':
    '{0}.{1} debe seguir siendo de fecha o de fecha y hora mientras haya disparadores por tiempo que cuenten desde ella ({2}); cámbialos o elimínalos primero.',
  "A trigger's name is lowercase letters, digits, _ and -, starting with a letter.":
    'El nombre de un disparador usa minúsculas, dígitos, _ y -, empezando por una letra.',
  '"rateLimit" is 1 to {0} runs a minute.':
    '"rateLimit" va de 1 a {0} ejecuciones por minuto.',
  '"enabled" is true or false.': '"enabled" es true o false.',
  '"replace" is true or false.': '"replace" es true o false.',
  'A trigger named {0} already exists; give this one another name.':
    'Ya hay un disparador llamado {0}; ponle otro nombre a este.',
  "{0}.{1} can't be dropped while the trigger {2} uses it; change or delete that trigger first.":
    '{0}.{1} no se puede eliminar mientras el disparador {2} la usa; cambia o elimina ese disparador primero.',
  "{0}.{1} can't be dropped while the triggers {2} use it; change or delete those triggers first.":
    '{0}.{1} no se puede eliminar mientras los disparadores {2} la usan; cambia o elimina esos disparadores primero.',
  '{0}.{1} is used by triggers ({2}): rename it on its own, then make the other changes.':
    '{0}.{1} la usan disparadores ({2}): renómbrala sola y luego haz los demás cambios.',
  'Clearing the outbox needs "before".':
    'Vaciar la bandeja de salida necesita "before".',
  'There is no trigger named {0}.': 'No hay ningún disparador llamado {0}.',
  '{0} is deployed from ganju.json; change it there.':
    '{0} se despliega desde ganju.json; cámbialo allí.',
  'A trigger named {0} was made in the dashboard; give this one another name.':
    'Ya hay un disparador llamado {0} creado en el panel; ponle otro nombre a este.',
  'A database holds up to {0} triggers.':
    'Una base de datos tiene hasta {0} disparadores.',
  '"triggers" is a list of up to {0} triggers.':
    '"triggers" es una lista de hasta {0} disparadores.',
  'Trigger {0}: {1}': (a, t) => `Disparador ${a[0]}: ${t(a[1])}`,
  'Two triggers are named {0}; give each a "name" of its own.':
    'Hay dos disparadores llamados {0}; dale a cada uno su propio "name".',
  "This project doesn't have a database yet.":
    'Este proyecto aún no tiene base de datos.',
  'This database is deleted. It can be restored until its grace period ends.':
    'Esta base de datos está eliminada. Se puede restaurar hasta que termine su periodo de gracia.',
  '{0} is being copied to drop its column {1} ({2}% done). Tables can be changed again when it finishes.':
    '{0} se está copiando para eliminar su columna {1} ({2} % hecho). Las tablas se pueden cambiar de nuevo cuando termine.',
  '{0} is being copied to change its column {1} ({2}% done). Tables can be changed again when it finishes.':
    '{0} se está copiando para cambiar su columna {1} ({2} % hecho). Las tablas se pueden cambiar de nuevo cuando termine.',
  '{0} is being copied to drop its column {1} ({2}% done), and this write would change its rows. Try again when it finishes.':
    '{0} se está copiando para eliminar su columna {1} ({2} % hecho), y esta escritura cambiaría sus filas. Vuelve a intentarlo cuando termine.',
  '{0} is being copied to change its column {1} ({2}% done), and this write would change its rows. Try again when it finishes.':
    '{0} se está copiando para cambiar su columna {1} ({2} % hecho), y esta escritura cambiaría sus filas. Vuelve a intentarlo cuando termine.',
  'This database belongs to another project.':
    'Esta base de datos pertenece a otro proyecto.',
  'This database is deleted. Restore it instead of creating it again.':
    'Esta base de datos está eliminada. Restáurala en lugar de crearla de nuevo.',
  '"{0}" isn\'t a time zone; use an IANA name such as America/Bogota.':
    '"{0}" no es una zona horaria; usa un nombre IANA como America/Bogota.',
  'Only a deleted database can be purged.':
    'Solo se puede vaciar una base de datos eliminada.',
  "This organization's plan no longer includes Data, so the database is read-only.":
    'El plan de esta organización ya no incluye Data, así que la base de datos es de solo lectura.',
  'A restore point is a time within the last 30 days.':
    'Un punto de restauración es un momento de los últimos 30 días.',
  'This database has no history yet; restore points start about a minute after its first change.':
    'Esta base de datos aún no tiene historial; los puntos de restauración empiezan como un minuto después de su primer cambio.',
  'That time is before this database had any data (its first change was {0}).':
    'Ese momento es anterior a los primeros datos de esta base de datos (su primer cambio fue el {0}).',
  'That time is before this database had any data.':
    'Ese momento es anterior a los primeros datos de esta base de datos.',
  "That restore point isn't available: {0}":
    'Ese punto de restauración no está disponible: {0}',
  'A restore needs a bookmark.': 'Una restauración necesita un marcador.',
  '"format" is jsonl or csv.': '"format" es jsonl o csv.',
  'An export is already running.': 'Ya hay una exportación en curso.',
  'No such export.': 'No existe esa exportación.',
  "This project doesn't have a database.":
    'Este proyecto no tiene base de datos.',
  'Type the database\'s name, "{0}", to delete it.':
    'Escribe el nombre de la base de datos, "{0}", para eliminarla.',
  'That bookmark is not one to restore to: use the one a checkpoint, a dropped table or column, a type change, or a restore answered with.':
    'Ese marcador no sirve para restaurar: usa el que te devolvió un punto de control, una tabla o columna eliminada, un cambio de tipo o una restauración.',
  'Type the table\'s name, "{0}", to drop it.':
    'Escribe el nombre de la tabla, "{0}", para eliminarla.',
  'There is no such run.': 'No existe esa ejecución.',
  'There is no such index suggestion.': 'No existe esa sugerencia de índice.',
  'An unused index is only flagged; remove it from the column if you want to, or dismiss the suggestion.':
    'Un índice sin uso solo se señala; quítalo de la columna si quieres, o descarta la sugerencia.',
  'Only a failed or skipped run can be tried again.':
    'Solo se puede reintentar una ejecución fallida u omitida.',
  'This run kept no event to send again.':
    'Esta ejecución no guardó ningún evento para enviar de nuevo.',
  'This export failed: {0}.': a =>
    `Esta exportación falló: ${a[0] === 'unknown error' ? 'error desconocido' : a[0]}.`,
  'This export is still running.': 'Esta exportación aún está en curso.',
  'This export has no file for {0}.':
    'Esta exportación no tiene archivo para {0}.',
  'This export has no schema file.':
    'Esta exportación no tiene archivo de esquema.',
  'This export is no longer stored.': 'Esta exportación ya no está guardada.',
  'This project has a deleted database still in its grace period. Restore it, or send "replaceDeleted": true to start a new one.':
    'Este proyecto tiene una base de datos eliminada aún en su periodo de gracia. Restáurala, o envía "replaceDeleted": true para empezar una nueva.',
  'The deleted database changed while this ran (restored, or replaced already). Reload and try again.':
    'La base de datos eliminada cambió mientras esto se ejecutaba (se restauró o ya se reemplazó). Recarga e inténtalo de nuevo.',
  'This database is not live.': 'Esta base de datos no está activa.',
  'Only a database in its grace period can be restored.':
    'Solo se puede restaurar una base de datos en su periodo de gracia.',
  "{0} isn't a function of this project; deploy it first.":
    '{0} no es una función de este proyecto; publícala primero.',
  "{0} isn't a function of this project; deploy them first.":
    '{0} no es una función de este proyecto; publícala primero.',
  "{0} aren't functions of this project; deploy it first.":
    '{0} no son funciones de este proyecto; publícalas primero.',
  "{0} aren't functions of this project; deploy them first.":
    '{0} no son funciones de este proyecto; publícalas primero.',
  'There is no channel {0} in this project.':
    'No hay ningún canal {0} en este proyecto.',
  "A chat message goes to a Telegram group or a Slack or Discord channel; on WhatsApp, Instagram and Messenger, message the row's customer instead.":
    'Un mensaje de chat va a un grupo de Telegram o a un canal de Slack o Discord; en WhatsApp, Instagram y Messenger, escríbele al cliente de la fila.',
  'A table needs a name.': 'Una tabla necesita un nombre.',
  'A column needs a name.': 'Una columna necesita un nombre.',
  '"{0}" isn\'t a valid table name: use lowercase letters, digits and _, starting with a letter, up to 63 characters.':
    '"{0}" no es un nombre de tabla válido: usa minúsculas, dígitos y _, empezando por una letra, hasta 63 caracteres.',
  '"{0}" isn\'t a valid column name: use lowercase letters, digits and _, starting with a letter, up to 63 characters.':
    '"{0}" no es un nombre de columna válido: usa minúsculas, dígitos y _, empezando por una letra, hasta 63 caracteres.',
  '"{0}": two underscores in a row are reserved.':
    '"{0}": dos guiones bajos seguidos están reservados.',
  '"{0}" is a reserved name.': '"{0}" es un nombre reservado.',
  '"{0}" looks like one of the database\'s own index names; pick another table name.':
    '"{0}" parece el nombre de uno de los índices de la base de datos; elige otro nombre de tabla.',
  '"{0}" is reserved by SQLite; pick another table name (e.g. "{1}_ref").':
    '"{0}" está reservado por SQLite; elige otro nombre de tabla (p. ej. "{1}_ref").',
  '"{0}" is reserved by SQLite; pick another column name (e.g. "{1}_ref").':
    '"{0}" está reservado por SQLite; elige otro nombre de columna (p. ej. "{1}_ref").',
  '"{0}" is a column every table already has.':
    '"{0}" es una columna que ya tienen todas las tablas.',
  // A test send of a trigger's customer message.
  "You haven't linked a chat with this project's bots: write to the bot from your own phone and send /link.":
    'No has vinculado un chat con los bots de este proyecto: escríbele al bot desde tu propio teléfono y envía /link.',
  "{0} isn't one of your linked chats with this project's bots.":
    '{0} no es uno de tus chats vinculados con los bots de este proyecto.',
  "The test email couldn't be sent. Try again in a minute.":
    'No se pudo enviar el correo de prueba. Inténtalo de nuevo en un minuto.',
  'Several of your chats are linked to this project\'s bots; pick one with "participantId".':
    'Varios de tus chats están vinculados con los bots de este proyecto; elige uno con "participantId".',
  "This organization's plan no longer includes Data, so its triggers are paused and can't be tested. Upgrade to Pro to send a test.":
    'El plan de esta organización ya no incluye Datos, así que sus disparadores están en pausa y no se pueden probar. Pasa a Pro para enviar una prueba.',
  '{0} has no rows yet; add one to build the test from.':
    '{0} aún no tiene filas; agrega una para armar la prueba.',
  'Reading a row as its trigger event is for the project owner.':
    'Leer una fila como su evento de disparador es solo para el dueño del proyecto.',
  // The channel's refusals, which a test send answers with.
  "This channel's credentials can't be read; connect it again.":
    'No se pueden leer las credenciales de este canal; conéctalo de nuevo.',
  'A message needs "text".': 'Un mensaje necesita "text".',
  'A message is at most {0} characters.':
    'Un mensaje tiene como máximo {0} caracteres.',
  '{0} refused the message: {1}': '{0} rechazó el mensaje: {1}',
  '{0} refused the message.': '{0} rechazó el mensaje.',
  "Ganju can't send messages on {0} channels.":
    'Ganju no puede enviar mensajes en canales de {0}.',
  'WhatsApp: {0}': 'WhatsApp: {0}',
  'The {0} channel is paused.': 'El canal de {0} está en pausa.',
  "{0} isn't on this channel's WhatsApp Business account. Create it in the channel's Message templates, or check its name and language.":
    a =>
      `${templateLabel(a[0])} no está en la cuenta de WhatsApp Business de este canal. Créala en Plantillas de mensajes del canal, o revisa su nombre e idioma.`,
  '{0} {1}; only approved templates can be sent.': a => {
    const whole = `${a[0]} ${a[1]}`;
    const m =
      /^(The WhatsApp template [\s\S]+? \([^)]*\)) (is still in Meta's review|was rejected by Meta|is ([\s\S]+?) by Meta)( \([\s\S]*\))?$/.exec(
        whole
      );
    if (!m) return `${whole}; solo se pueden enviar plantillas aprobadas.`;
    const why = m[2].startsWith('is still')
      ? 'sigue en revisión de Meta'
      : m[2].startsWith('was rejected')
        ? 'fue rechazada por Meta'
        : `está ${TEMPLATE_STATUS_ES[m[3]] ?? `en el estado ${m[3]}`} por Meta`;
    return `${templateLabel(m[1])} ${why}${m[4] ?? ''}; solo se pueden enviar plantillas aprobadas.`;
  },
  "{0} has a header variable or a button that takes a value; Ganju only fills the message's variables and a header's file. Make a version without them.":
    a =>
      `${templateLabel(a[0])} tiene una variable en el encabezado o un botón que recibe un valor; Ganju solo llena las variables del mensaje y el archivo del encabezado. Haz una versión sin ellos.`,
  '{0} takes a file in its header ({1}); send it with "media".': a =>
    `${templateLabel(a[0])} lleva un archivo en el encabezado (${mediaKindEs(a[1])}); envíala con "media".`,
  "{0} takes a file in its header ({1}), and {2} isn't of that kind.": a =>
    `${templateLabel(a[0])} lleva un archivo en el encabezado (${mediaKindEs(a[1])}), y ${a[2]} no es de ese tipo.`,
  "{0} has no image, video or document header, so the file can't go with it. Make a template with one.":
    a =>
      `${templateLabel(a[0])} no tiene encabezado de imagen, video o documento, así que el archivo no puede ir con ella. Crea una plantilla que lo tenga.`,
  '"media" names a file by "resourceId" or "uri".':
    '"media" nombra un archivo por "resourceId" o "uri".',
  "There is no file {0} in this project's Knowledge.":
    'No hay ningún archivo {0} en el Conocimiento de este proyecto.',
  "{0} isn't an uploaded file, so it can't be sent as one.":
    '{0} no es un archivo subido, así que no se puede enviar como archivo.',
  "Ganju can't send files on {0} channels.":
    'Ganju no puede enviar archivos en canales de {0}.',
  "Files can't be sent from here.": 'Desde aquí no se pueden enviar archivos.',
  '{0} is a column or table name.': '{0} es el nombre de una columna o tabla.',
  'A broadcast is an object.': 'Una difusión es un objeto.',
  '"channelIds" lists the channels it goes out on.':
    '"channelIds" lista los canales por los que sale.',
  '"audience.activeDays" is 1 to {0}.': '"audience.activeDays" va de 1 a {0}.',
  '"audience.where" is a filter object.':
    '"audience.where" es un objeto de filtros.',
  '"audience" is { "kind": "everyone" } or { "kind": "table", "table", "idColumn", "where"? }.':
    '"audience" es { "kind": "everyone" } o { "kind": "table", "table", "idColumn", "where"? }.',
  '"content.whenDone" is "restart" or "stop".':
    '"content.whenDone" es "restart" o "stop".',
  '"content" is { "kind": "fixed", "text", "resourceId"? } or { "kind": "rotate", "table", "textColumn", "orderColumn"?, "resourceColumn"?, "whenDone" }.':
    '"content" es { "kind": "fixed", "text", "resourceId"? } o { "kind": "rotate", "table", "textColumn", "orderColumn"?, "resourceColumn"?, "whenDone" }.',
  '"template" is { "name", "language", "params" }.':
    '"template" es { "name", "language", "params" }.',
  '"template.params" is a list of texts.':
    '"template.params" es una lista de textos.',
  '"schedule" is null (now), { "once" } or { "every", "at", "days"? }.':
    '"schedule" es null (ahora), { "once" } o { "every", "at", "days"? }.',
  '"schedule.once" is a date and time.': '"schedule.once" es una fecha y hora.',
  'Project not found.': 'No se encontró el proyecto.',
  "This project has no database, so tables can't be used.":
    'Este proyecto no tiene base de datos, así que no se pueden usar tablas.',
  "One of the broadcast's channels isn't in this project anymore.":
    'Uno de los canales de la difusión ya no está en este proyecto.',
  '{0} has no rows to send.': '{0} no tiene filas para enviar.',
  'Row {0} of {1} has no text in {2}.':
    'La fila {0} de {1} no tiene texto en {2}.',
  'Broadcasts are part of the paid plans. Start Pro in Settings → Billing & plan.':
    'Las difusiones son parte de los planes pagos. Activa Pro en Ajustes → Plan y facturación.',
  'Broadcast not found.': 'No se encontró la difusión.',
  "A channel isn't in this project.": 'Un canal no está en este proyecto.',
  'A project has at most {0} repeating broadcasts on. Turn one off first.':
    'Un proyecto tiene como máximo {0} difusiones repetidas activas. Desactiva una primero.',
  'A project sends at most {0} broadcasts in 24 hours.':
    'Un proyecto envía como máximo {0} difusiones en 24 horas.',
  'That time has already passed.': 'Esa hora ya pasó.',
  'A saved broadcast is sent now with "Send now"; give it a schedule to save it.':
    'Una difusión guardada se envía al momento con "Enviar ahora"; dale una programación para guardarla.',
  'It was sent once; use "Send now" to send it again.':
    'Ya se envió una vez; usa "Enviar ahora" para enviarla de nuevo.',
  "The broadcast's file is no longer in Knowledge. Pick another one and save the broadcast again.":
    'El archivo de la difusión ya no está en Conocimiento. Elige otro y vuelve a guardar la difusión.',
  "You haven't linked a chat with this project's bots on these channels: write to the bot from your own phone and send /link.":
    'No has vinculado un chat con los bots de este proyecto en estos canales: escríbele al bot desde tu teléfono y envía /link.',
  'It is already sending. Wait for it to finish, or cancel that run.':
    'Ya se está enviando. Espera a que termine, o cancela ese envío.',
  'That run is not sending.': 'Ese envío no está en curso.',
  'This customer asked to stop promotions, so Marketing templates no longer go to them.':
    'Este cliente pidió no recibir más promociones, así que ya no le llegan plantillas de Marketing.',
  "There is no customer {0} on this project's channels.":
    'No hay ningún cliente {0} en los canales de este proyecto.',
  'A message needs "text", a "template" or "media".':
    'Un mensaje necesita "text", una "template" o "media".',
  'Alerts go out on a WhatsApp channel.':
    'Los avisos salen por un canal de WhatsApp.',
  'There is no such conversation in this project.':
    'No hay una conversación así en este proyecto.',
  'Answering from Ganju works in private chats only for now.':
    'Responder desde Ganju funciona solo en chats privados por ahora.',
  "This customer hasn't written yet, so there is no chat to answer.":
    'Este cliente todavía no ha escrito, así que no hay un chat para responder.',
  'This customer has never written to the bot privately, so there is no chat to message them in.':
    'Este cliente nunca le ha escrito al bot en privado, así que no hay un chat donde escribirle.',
  "This customer already got the channel's {0} messages for the last 24 hours.":
    'Este cliente ya recibió los {0} mensajes del canal de las últimas 24 horas.',
  "Outside WhatsApp's 24-hour window (this customer last wrote more than 24 hours ago); use an approved template.":
    'Fuera de la ventana de 24 horas de WhatsApp (este cliente escribió por última vez hace más de 24 horas); usa una plantilla aprobada.',
  "Outside Instagram's 24-hour window (this customer last wrote more than 24 hours ago), and it has no templates.":
    'Fuera de la ventana de 24 horas de Instagram (este cliente escribió por última vez hace más de 24 horas), e Instagram no tiene plantillas.',
  "Outside Messenger's 24-hour window (this customer last wrote more than 24 hours ago), and it has no templates.":
    'Fuera de la ventana de 24 horas de Messenger (este cliente escribió por última vez hace más de 24 horas), y Messenger no tiene plantillas.',
  'Instagram takes images, videos, audio and PDFs only.':
    'Instagram solo recibe imágenes, videos, audio y PDF.',
  'Templates are for WhatsApp; {0} takes "text" or "media".':
    'Las plantillas son para WhatsApp; {0} recibe "text" o "media".',
  'The WhatsApp template {0} has {1} variable; {2} value was given.':
    'La plantilla de WhatsApp {0} tiene {1} variable; se dio {2} valor.',
  'The WhatsApp template {0} has {1} variable; {2} values were given.':
    'La plantilla de WhatsApp {0} tiene {1} variable; se dieron {2} valores.',
  'The WhatsApp template {0} has {1} variables; {2} value was given.':
    'La plantilla de WhatsApp {0} tiene {1} variables; se dio {2} valor.',
  'The WhatsApp template {0} has {1} variables; {2} values were given.':
    'La plantilla de WhatsApp {0} tiene {1} variables; se dieron {2} valores.',
  // Tables synced from a sheet
  '{0} is synced from "{1}"; change the sheet, or stop syncing it.':
    '{0} se sincroniza desde "{1}"; cambia la hoja, o deja de sincronizarla.',
  '"source" is { "uri", "sheet"?, "key" }, or null to stop syncing.':
    '"source" es { "uri", "sheet"?, "key" }, o null para dejar de sincronizar.',
  '"source" takes uri, sheet and key, not "{0}".':
    '"source" recibe uri, sheet y key, no "{0}".',
  '"source.uri" is the uri of a spreadsheet or CSV in the project\'s knowledge.':
    '"source.uri" es el uri de una hoja de cálculo o un CSV en el conocimiento del proyecto.',
  '"source.sheet" is the name of a sheet in the file, up to 100 characters.':
    '"source.sheet" es el nombre de una hoja del archivo, de hasta 100 caracteres.',
  '"source.key" is the column that names a row in both the sheet and {0}. Columns: {1}.':
    '"source.key" es la columna que identifica una fila tanto en la hoja como en {0}. Columnas: {1}.',
  '{0}.{1} must be unique to be the sync key.':
    '{0}.{1} debe ser única para ser la clave de la sincronización.',
  '{0}.{1} is the key the sheet sync matches rows by, so it stays unique.':
    '{0}.{1} es la clave con la que la sincronización empareja las filas, así que sigue siendo única.',
  "{0}.{1} is the sheet sync's key: rename it on its own, then make the other changes.":
    '{0}.{1} es la clave de la sincronización: cámbiale el nombre por separado, y luego haz los demás cambios.',
  '{0}.{1} is the key the sheet sync matches rows by; stop syncing the table, or pick another key, first.':
    '{0}.{1} es la clave con la que la sincronización empareja las filas; primero deja de sincronizar la tabla, o elige otra clave.',
  "{0} isn't synced from a sheet.": '{0} no se sincroniza desde una hoja.',
  'A sync takes "columns" and "rows".':
    'Una sincronización recibe "columns" y "rows".',
  "The sheet has no column for {0}'s key, {1}.":
    'La hoja no tiene una columna para la clave de {0}, {1}.',
  'The sheet has no column for {0}, which is required.':
    'La hoja no tiene una columna para {0}, que es obligatoria.',
  'The sheet has no column for {0}, which are required.':
    'La hoja no tiene columnas para {0}, que son obligatorias.',
  'The sheet has {0} rows; a synced table takes up to {1}.':
    'La hoja tiene {0} filas; una tabla sincronizada recibe hasta {1}.',
  'Line {0}: {1}': (a, t) => `Línea ${a[0]}: ${t(a[1])}`,
  'A row is an object of column: value.':
    'Una fila es un objeto de columna: valor.',
  'The key, {0}, is empty.': 'La clave, {0}, está vacía.',
  '{0} {1} is already on line {2}; each line of the sheet needs its own key.':
    '{0} {1} ya está en la línea {2}; cada línea de la hoja necesita su propia clave.',
  'Rows in {0} still point at a row the sheet no longer has ({1}.{2}); put them back in the sheet, or change those rows first.':
    'Filas de {0} todavía apuntan a una fila que la hoja ya no tiene ({1}.{2}); vuelve a ponerla en la hoja, o cambia esas filas primero.',
  'Rows in {0} still point at {1} rows the sheet no longer has ({2}.{3}); put them back in the sheet, or change those rows first.':
    'Filas de {0} todavía apuntan a {1} filas que la hoja ya no tiene ({2}.{3}); vuelve a ponerlas en la hoja, o cambia esas filas primero.',
  "There is no file {0} in the project's knowledge.":
    'No hay ningún archivo {0} en el conocimiento del proyecto.',
  '{0} is {1}; a table syncs from a spreadsheet or CSV.':
    '{0} es {1}; una tabla se sincroniza desde una hoja de cálculo o un CSV.',
  "{0} is no longer in the project's knowledge; pick the file again, or stop syncing {1}.":
    '{0} ya no está en el conocimiento del proyecto; vuelve a elegir el archivo, o deja de sincronizar {1}.',
  '{0} is over {1} MB; a synced table reads files up to that size.':
    '{0} pesa más de {1} MB; una tabla sincronizada lee archivos de hasta ese tamaño.',
  'The sheet could not be read; try "Sync now" again in a few minutes.':
    'No se pudo leer la hoja; vuelve a intentar "Sincronizar ahora" en unos minutos.',
  "{0} can't be both customer-scoped and synced from a sheet: synced rows have no customer, so the bots wouldn't see them.":
    '{0} no puede estar limitada al cliente y a la vez sincronizarse desde una hoja: las filas sincronizadas no tienen cliente, así que los bots no las verían.',
  'Can\'t delete: it would change a row of {0} ({1}.{2}), which is synced from "{3}"; change the sheet first, or stop syncing it.':
    'No se puede eliminar: cambiaría una fila de {0} ({1}.{2}), que se sincroniza desde "{3}"; primero cambia la hoja, o deja de sincronizarla.',
  'Can\'t delete: it would change {0} rows of {1} ({2}.{3}), which is synced from "{4}"; change the sheet first, or stop syncing it.':
    'No se puede eliminar: cambiaría {0} filas de {1} ({2}.{3}), que se sincroniza desde "{4}"; primero cambia la hoja, o deja de sincronizarla.',
  '{0} has no sheet "{1}". Sheets: {2}.':
    '{0} no tiene una hoja "{1}". Hojas: {2}.',
  '{0} is over {1} MB.': '{0} pesa más de {1} MB.',
  '{0} is {1}; a table reads CSV and Excel files.':
    '{0} es {1}; una tabla lee archivos CSV y de Excel.',
  'A post needs "chatId".': 'Una publicación necesita "chatId".',
  'WhatsApp has no group chats for bots; message a customer with send().':
    'WhatsApp no tiene chats de grupo para bots; escríbele a un cliente con send().',
  'Instagram has no group chats for bots; message a customer with send().':
    'Instagram no tiene chats de grupo para bots; escríbele a un cliente con send().',
  'Messenger has no group chats for bots; message a customer with send().':
    'Messenger no tiene chats de grupo para bots; escríbele a un cliente con send().'
};

interface Compiled {
  pattern: RegExp;
  render: string | Render;
  prefix: number;
  literal: number;
}

const compile = (template: string, render: string | Render): Compiled => {
  const parts = template.split(/\{\d+\}/);
  return {
    pattern: new RegExp(
      `^${parts.map(p => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('([\\s\\S]*?)')}$`
    ),
    render,
    prefix: parts[0].length,
    literal: parts.join('').length
  };
};

let compiled: Compiled[] | null = null;

// Templates that open with fixed text go first, so "Row 3: menu.name is
// required." is read as a row's message and not as a column called "Row 3:
// menu"; then the most specific.
const templates = (): Compiled[] =>
  (compiled ??= Object.entries(DATA_ERROR_MESSAGES_ES)
    .map(([template, render]) => compile(template, render))
    .filter(c => c.literal > 0)
    .sort(
      (a, b) =>
        Math.min(b.prefix, 1) - Math.min(a.prefix, 1) ||
        b.prefix - a.prefix ||
        b.literal - a.literal
    ));

const translate = (message: string): string | null => {
  // A refused update: any message, then why the row didn't match. Split
  // first, or a template's last value would swallow the English tail.
  const guarded =
    /^([\s\S]*?\.)( Row \d+ doesn't exist in [\s\S]+\.| Current values: [\s\S]*\.)$/.exec(
      message
    );
  if (guarded) {
    const head = translate(guarded[1]);
    if (head) return head + guardSuffix(guarded[2]);
  }
  for (const { pattern, render } of templates()) {
    const match = pattern.exec(message);
    if (!match) continue;
    const args = match.slice(1);
    return typeof render === 'string'
      ? render.replace(/\{(\d+)\}/g, (_, i) => args[Number(i)] ?? '')
      : render(args, nested => translate(nested) ?? nested);
  }
  return null;
};

/** `message` in `language`, or as it is when there's no translation. */
export const localizeDataError = (
  message: string,
  language: string
): string => {
  if (language !== constants.LANGUAGE_ES) return message;
  try {
    const translated = translate(message);
    if (!translated) return message;
    // A named query's parameter, labelled the way column values are.
    return translated.replace(/^Parameter /, 'El parámetro ');
  } catch {
    return message;
  }
};
