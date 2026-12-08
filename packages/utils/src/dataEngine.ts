// What a project's database does, written against a tiny SQL runner so the
// same code runs inside the Durable Object (apps/data) and on node:sqlite in
// the tests and the tool-design eval. The runner executes; everything about
// which SQL is allowed and how results look is decided here.
import { identifierIssue, quoteIdentifier as q } from './dataIdentifiers';
import {
  collectTriggerEvents,
  renameColumnInTriggers,
  timeTriggersCountingFrom,
  triggersUsingColumn
} from './dataTriggers';
import {
  DATA_NOW_SQL,
  NUMERIC_TYPES,
  SEARCHABLE_TYPES,
  UNIQUE_TYPES,
  columnDefinitionSql,
  conversionSql,
  createTableSql,
  desiredIndexes,
  desiredTriggers,
  ftsCreateSql,
  ftsTableName,
  invalidAfterConversionSql,
  isIndexedColumn,
  searchableColumns,
  triggerPrefix
} from './dataDdl';
import {
  accessOf,
  assertParamCount,
  canRead,
  chunkRows,
  columnFor,
  compileWhere,
  decodeCursor,
  encodeCursor,
  fileUriOf,
  fromStored,
  ftsMatch,
  isScoped,
  stampsCustomer,
  isSystemColumn,
  joinsParams,
  joinsSql,
  keysetCondition,
  participantOf,
  relationJoin,
  resolvePath,
  tableFor,
  tidyArgs,
  toStored,
  unknownColumn,
  visibleTables,
  zoned
} from './dataCompiler';
import type { CompileContext, SortKey, SqlJoin, SqlValue } from './dataCompiler';
import {
  toTableInput,
  DATA_ACCESS_LEVELS,
  DATA_COLUMN_TYPES,
  DATA_DEFAULT_PAGE,
  DATA_HISTORY_DAYS,
  DATA_LARGE_TABLE_ROWS,
  DATA_MAX_AGGREGATES,
  DATA_MAX_COLUMNS,
  DATA_MAX_DESCRIPTION,
  DATA_MAX_ENUM_VALUES,
  DATA_MAX_GROUPS,
  DATA_MAX_GROUP_BY,
  DATA_MAX_INSERT_ROWS,
  DATA_MAX_LABEL,
  DATA_MAX_PARAMS,
  DATA_MAX_PAGE,
  DATA_MAX_RESULT_BYTES,
  DATA_MAX_ROWS_PER_WRITE,
  DATA_MAX_SORT_KEYS,
  DATA_MAX_TABLES,
  DATA_MAX_WRITE_OPERATIONS,
  DATA_ON_DELETE,
  DATA_COPY_STEP_ROWS,
  DATA_IMPACT_MAX_IDS,
  DATA_IMPACT_MAX_ROWS,
  DATA_FILE_LINKS_MAX_URIS,
  DATA_REBUILD_MAX_ROWS,
  DATA_FILE_URI_MAX,
  DATA_SHEET_MAX_ROWS,
  DataError
} from './dataTypes';
import type {
  DataAccess,
  DataCaller,
  DataColumn,
  DataColumnInput,
  DataColumnType,
  DataDefaultValue,
  DataDeleteImpact,
  DataFileLinkChange,
  DataFileLinks,
  DataFileLinksReplaced,
  DataOnDelete,
  DataQueryShape,
  DataSchema,
  DataTable,
  DataTableCopy,
  DataTableInput,
  DataTableSource,
  DataTableSync,
  DataUsage,
  DataWriteShape
} from './dataTypes';

export type SqlRow = Record<string, SqlValue>;

export interface SqlRunner {
  all(sql: string, params?: readonly SqlValue[]): SqlRow[];
  // Rows one at a time, for reads that stop at a size: a page of large rows
  // must not be loaded whole before the 1 MB cap applies.
  iterate(sql: string, params?: readonly SqlValue[]): Iterable<SqlRow>;
  transaction<T>(fn: () => T): T;
  databaseSize(): number;
  // Rows read and written so far in this call, and where a query or write
  // notes what it did. Optional: tests and internal runners skip them.
  usageSoFar?(): DataUsage;
  noteQuery?(shape: DataQueryShape): void;
  noteWrite?(shape: DataWriteShape): void;
}

const first = (runner: SqlRunner, sql: string, params?: readonly SqlValue[]) =>
  runner.all(sql, params)[0];

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

// Internal tables

// Our own tables inside every database. Each entry is one version; the
// object runs the ones it hasn't on first use after a deploy, so they must
// be additive and fast.
export const INTERNAL_MIGRATIONS: readonly (readonly string[])[] = [
  [
    'CREATE TABLE IF NOT EXISTS _ganju_meta (key TEXT PRIMARY KEY, value TEXT) WITHOUT ROWID',
    `CREATE TABLE _ganju_tables (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      label TEXT,
      description TEXT,
      display_column_id INTEGER,
      access TEXT NOT NULL DEFAULT 'read',
      customer_scoped INTEGER NOT NULL DEFAULT 0,
      history INTEGER NOT NULL DEFAULT 1,
      position INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (${DATA_NOW_SQL}),
      updated_at TEXT NOT NULL DEFAULT (${DATA_NOW_SQL})
    )`,
    `CREATE TABLE _ganju_columns (
      id INTEGER PRIMARY KEY,
      table_id INTEGER NOT NULL REFERENCES _ganju_tables(id),
      name TEXT NOT NULL,
      label TEXT,
      description TEXT,
      type TEXT NOT NULL,
      required INTEGER NOT NULL DEFAULT 0,
      is_unique INTEGER NOT NULL DEFAULT 0,
      filterable INTEGER NOT NULL DEFAULT 0,
      searchable INTEGER NOT NULL DEFAULT 0,
      personal INTEGER NOT NULL DEFAULT 0,
      enum_values TEXT,
      relation_table_id INTEGER REFERENCES _ganju_tables(id),
      on_delete TEXT,
      min REAL,
      default_value TEXT,
      position INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (${DATA_NOW_SQL}),
      updated_at TEXT NOT NULL DEFAULT (${DATA_NOW_SQL}),
      UNIQUE (table_id, name)
    )`,
    `CREATE TABLE _ganju_row_log (
      id INTEGER PRIMARY KEY,
      table_id INTEGER NOT NULL,
      row_id INTEGER NOT NULL,
      op TEXT NOT NULL,
      actor TEXT,
      at TEXT NOT NULL,
      changes TEXT NOT NULL
    )`,
    'CREATE INDEX _ganju_row_log_row ON _ganju_row_log(table_id, row_id)',
    'CREATE TABLE _ganju_context (id INTEGER PRIMARY KEY CHECK (id = 1), actor TEXT)'
  ],
  // Tables made before a new table got its first text column as the display
  // column show ids in relations; give them that column now. A table made
  // since with no display column asked for the id.
  [
    `UPDATE _ganju_tables SET display_column_id = (
      SELECT c.id FROM _ganju_columns c
      WHERE c.table_id = _ganju_tables.id AND c.type = 'text'
      ORDER BY c.position, c.id LIMIT 1
    ) WHERE display_column_id IS NULL AND created_at < '2026-10-24T00:00:00Z'`
  ],
  // Named queries: the owner's SELECTs, run by name. `tables` and `plan` are
  // what the check found when each was saved.
  [
    `CREATE TABLE IF NOT EXISTS _ganju_queries (
      name TEXT PRIMARY KEY,
      description TEXT,
      sql TEXT NOT NULL,
      params TEXT NOT NULL DEFAULT '[]',
      assistant INTEGER NOT NULL DEFAULT 0,
      tables TEXT NOT NULL DEFAULT '[]',
      plan TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (${DATA_NOW_SQL}),
      updated_at TEXT NOT NULL DEFAULT (${DATA_NOW_SQL}),
      updated_by TEXT
    ) WITHOUT ROWID`
  ],
  // Triggers: the owner's rules, the rows a write changed while one listens
  // (emptied before the write commits), and the events waiting for the queue.
  [
    `CREATE TABLE IF NOT EXISTS _ganju_triggers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      description TEXT,
      table_id INTEGER NOT NULL,
      event TEXT NOT NULL,
      condition TEXT,
      action TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      disabled_reason TEXT,
      managed TEXT,
      rate_limit INTEGER NOT NULL DEFAULT 60,
      secret TEXT,
      created_at TEXT NOT NULL DEFAULT (${DATA_NOW_SQL}),
      updated_at TEXT NOT NULL DEFAULT (${DATA_NOW_SQL}),
      updated_by TEXT
    ) WITHOUT ROWID`,
    'CREATE INDEX IF NOT EXISTS _ganju_triggers_table ON _ganju_triggers(table_id, event)',
    `CREATE TABLE IF NOT EXISTS _ganju_changes (
      id INTEGER PRIMARY KEY,
      table_id INTEGER NOT NULL,
      event TEXT NOT NULL,
      row_id INTEGER NOT NULL,
      actor TEXT,
      old TEXT,
      new TEXT
    )`,
    `CREATE TABLE IF NOT EXISTS _ganju_outbox (
      seq INTEGER PRIMARY KEY,
      id TEXT NOT NULL UNIQUE,
      trigger_id TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (${DATA_NOW_SQL})
    )`
  ],
  // Time triggers: when each fires (`schedule`), how far its scans have got
  // (`scan_state`), and the rows already fired for a due time, so none fires
  // twice for the same one.
  [
    'ALTER TABLE _ganju_triggers ADD COLUMN schedule TEXT',
    'ALTER TABLE _ganju_triggers ADD COLUMN scan_state TEXT',
    `CREATE TABLE IF NOT EXISTS _ganju_trigger_fired (
      trigger_id TEXT NOT NULL,
      row_id INTEGER NOT NULL,
      due_at TEXT NOT NULL,
      PRIMARY KEY (trigger_id, row_id, due_at)
    ) WITHOUT ROWID`,
    'CREATE INDEX IF NOT EXISTS _ganju_trigger_fired_due ON _ganju_trigger_fired(due_at)'
  ],
  // Tables synced from a spreadsheet: where from (`source`), and how the
  // last sync went (`sync_state`).
  [
    'ALTER TABLE _ganju_tables ADD COLUMN source TEXT',
    'ALTER TABLE _ganju_tables ADD COLUMN sync_state TEXT'
  ]
];

export const INTERNAL_SCHEMA_VERSION = INTERNAL_MIGRATIONS.length;

export const hasInternalTables = (runner: SqlRunner): boolean =>
  runner.all(
    "SELECT 1 AS found FROM sqlite_master WHERE type = 'table' AND name = '_ganju_meta'"
  ).length > 0;

export const getMeta = (runner: SqlRunner, key: string): string | null => {
  const row = first(runner, 'SELECT value FROM _ganju_meta WHERE key = ?', [
    key
  ]);
  return row ? (row.value as string | null) : null;
};

export const setMeta = (
  runner: SqlRunner,
  key: string,
  value: string | null
): void => {
  if (value === null) {
    runner.all('DELETE FROM _ganju_meta WHERE key = ?', [key]);
    return;
  }
  runner.all(
    'INSERT INTO _ganju_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    [key, value]
  );
};

// SQLite has no ADD COLUMN IF NOT EXISTS: a column already there is
// skipped, so every version can run again like the CREATE ... IF NOT EXISTS
// ones.
const ADD_COLUMN = /^ALTER TABLE (\w+) ADD COLUMN (\w+) /;
const runMigration = (runner: SqlRunner, statement: string) => {
  const add = ADD_COLUMN.exec(statement);
  if (add && runner.all(`PRAGMA table_info(${q(add[1])})`).some(c => c.name === add[2])) {
    return;
  }
  runner.all(statement);
};

// Brings our own tables up to date. Returns the version now in force.
export const migrateInternal = (runner: SqlRunner): number =>
  runner.transaction(() => {
    const current = hasInternalTables(runner)
      ? Number(getMeta(runner, 'schema_version') ?? 0)
      : 0;
    for (let v = current; v < INTERNAL_MIGRATIONS.length; v++) {
      for (const statement of INTERNAL_MIGRATIONS[v]) runMigration(runner, statement);
    }
    if (current < INTERNAL_MIGRATIONS.length) {
      setMeta(runner, 'schema_version', String(INTERNAL_MIGRATIONS.length));
    }
    return INTERNAL_MIGRATIONS.length;
  });

// Schema

const parseJson = <T>(value: SqlValue): T | null => {
  if (value === null) return null;
  try {
    return JSON.parse(String(value)) as T;
  } catch {
    return null;
  }
};

export const loadSchema = (runner: SqlRunner): DataSchema => {
  const tables = runner.all(
    'SELECT t.*, d.name AS display_column FROM _ganju_tables t LEFT JOIN _ganju_columns d ON d.id = t.display_column_id ORDER BY t.position, t.id'
  );
  const columns = runner.all(
    'SELECT c.*, r.name AS relation_table FROM _ganju_columns c LEFT JOIN _ganju_tables r ON r.id = c.relation_table_id ORDER BY c.table_id, c.position, c.id'
  );
  return {
    tables: tables.map(row => ({
      id: Number(row.id),
      name: String(row.name),
      label: (row.label as string | null) ?? null,
      description: (row.description as string | null) ?? null,
      displayColumn: (row.display_column as string | null) ?? null,
      access: (row.access as DataAccess) ?? 'read',
      customerScoped: row.customer_scoped === 1,
      history: row.history === 1,
      position: Number(row.position),
      source: parseJson<DataTableSource>(row.source ?? null),
      sync: parseJson<DataTableSync>(row.sync_state ?? null),
      columns: columns
        .filter(c => c.table_id === row.id)
        .map(c => {
          const stored = parseJson<{ v: DataDefaultValue }>(c.default_value);
          return {
            id: Number(c.id),
            name: String(c.name),
            type: c.type as DataColumnType,
            label: (c.label as string | null) ?? null,
            description: (c.description as string | null) ?? null,
            required: c.required === 1,
            unique: c.is_unique === 1,
            filterable: c.filterable === 1,
            searchable: c.searchable === 1,
            personal: c.personal === 1,
            values: parseJson<string[]>(c.enum_values),
            table: (c.relation_table as string | null) ?? null,
            onDelete: (c.on_delete as DataOnDelete | null) ?? null,
            min: c.min === null ? null : Number(c.min),
            default: stored ? stored.v : undefined,
            position: Number(c.position)
          };
        })
    })),
    timeZone: getMeta(runner, 'time_zone')
  };
};

// Kept with the types, so a client can build it without the engine.
export { toTableInput };

const tableNamed = (schema: DataSchema, name: unknown): DataTable => {
  const table = schema.tables.find(t => t.name === name);
  if (!table) {
    throw new DataError(
      `Unknown table "${String(name)}". Tables: ${schema.tables.map(t => t.name).join(', ') || '(none)'}.`,
      'not_found'
    );
  }
  return table;
};

const columnNamed = (table: DataTable, name: unknown): DataColumn => {
  const column = table.columns.find(c => c.name === name);
  if (!column) throw unknownColumn(table, String(name));
  return column;
};

// Validation of definitions

const cleanText = (
  value: unknown,
  max: number,
  label: string
): string | null => {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') throw new DataError(`${label} is text.`);
  const text = value.trim();
  if (text.length > max) {
    throw new DataError(`${label} is up to ${max} characters.`);
  }
  return text || null;
};

const flag = (value: unknown, label: string): boolean => {
  if (value === undefined || value === null) return false;
  if (typeof value !== 'boolean') {
    throw new DataError(`${label} is true or false.`);
  }
  return value;
};

type ColumnDraft = Omit<DataColumn, 'id' | 'position'>;

// Checks one column definition against the schema it will join. `selfTable`
// is the table the column belongs to, so a relation can point at it.
export const normaliseColumn = (
  input: unknown,
  schema: DataSchema,
  selfTable: string
): ColumnDraft => {
  if (!isPlainObject(input)) {
    throw new DataError('A column is an object: { "name", "type", ... }.');
  }
  const name = input.name;
  const nameIssue = identifierIssue(name, 'column');
  if (nameIssue) throw new DataError(nameIssue);
  const label = `${selfTable}.${name as string}`;
  const type = input.type;
  if (!(DATA_COLUMN_TYPES as readonly unknown[]).includes(type)) {
    throw new DataError(
      `${label}: "type" is one of ${DATA_COLUMN_TYPES.join(', ')}.`
    );
  }
  const column: ColumnDraft = {
    name: name as string,
    type: type as DataColumnType,
    label: cleanText(input.label, DATA_MAX_LABEL, `${label} label`),
    description: cleanText(
      input.description,
      DATA_MAX_DESCRIPTION,
      `${label} description`
    ),
    required: flag(input.required, `${label} required`),
    unique: flag(input.unique, `${label} unique`),
    filterable: flag(input.filterable, `${label} filterable`),
    searchable: flag(input.searchable, `${label} searchable`),
    personal: flag(input.personal, `${label} personal`),
    values: null,
    table: null,
    onDelete: null,
    min: null,
    default: undefined
  };

  if (column.type === 'enum') {
    const values = input.values;
    if (
      !Array.isArray(values) ||
      values.length === 0 ||
      values.length > DATA_MAX_ENUM_VALUES
    ) {
      throw new DataError(
        `${label}: an enum lists 1 to ${DATA_MAX_ENUM_VALUES} "values".`
      );
    }
    const seen = new Set<string>();
    column.values = values.map(value => {
      if (typeof value !== 'string' || !value.trim() || value.length > 100) {
        throw new DataError(`${label}: each value is text, 1 to 100 characters.`);
      }
      const key = value.trim().toLowerCase();
      if (seen.has(key)) throw new DataError(`${label}: "${value}" is listed twice.`);
      seen.add(key);
      return value.trim();
    });
  } else if (input.values !== undefined && input.values !== null) {
    throw new DataError(`${label}: only enum columns take "values".`);
  }

  if (column.type === 'relation') {
    const target = input.table;
    if (
      typeof target !== 'string' ||
      (target !== selfTable && !schema.tables.some(t => t.name === target))
    ) {
      throw new DataError(
        `${label}: a relation names the table it points at in "table". Tables: ${schema.tables.map(t => t.name).join(', ') || '(none)'}.`
      );
    }
    const onDelete = input.onDelete ?? 'restrict';
    if (!(DATA_ON_DELETE as readonly unknown[]).includes(onDelete)) {
      throw new DataError(
        `${label}: "onDelete" is one of ${DATA_ON_DELETE.join(', ')}.`
      );
    }
    if (onDelete === 'set_null' && column.required) {
      throw new DataError(
        `${label} is required, so deleting the row it points at can't clear it; use restrict or cascade.`
      );
    }
    column.table = target;
    column.onDelete = onDelete as DataOnDelete;
  } else if (input.table !== undefined && input.table !== null) {
    throw new DataError(`${label}: only relation columns take "table".`);
  }

  if (input.min !== undefined && input.min !== null) {
    if (!NUMERIC_TYPES.has(column.type)) {
      throw new DataError(`${label}: only integer and decimal columns take "min".`);
    }
    if (typeof input.min !== 'number' || !Number.isFinite(input.min)) {
      throw new DataError(`${label}: "min" is a number.`);
    }
    column.min = input.min;
  }

  if (column.unique && !UNIQUE_TYPES.has(column.type)) {
    throw new DataError(`${label}: a ${column.type} column can't be unique.`);
  }
  // On a file column, searchable means its uploads are indexed in knowledge.
  if (
    column.searchable &&
    !SEARCHABLE_TYPES.has(column.type) &&
    column.type !== 'file'
  ) {
    throw new DataError(
      `${label}: only text and file columns can be searchable (text, long_text, email, url, phone, enum, file).`
    );
  }
  // The search table has a column of its own called rank.
  if (column.searchable && column.name === 'rank') {
    throw new DataError(
      `${label}: a column named "rank" can't be searchable; rename it (e.g. "ranking").`
    );
  }
  if (column.filterable && (column.type === 'json' || column.type === 'long_text')) {
    throw new DataError(
      `${label}: a ${column.type} column can't be filterable; mark it searchable instead.`
    );
  }

  if (input.default !== undefined && input.default !== null) {
    if (column.type === 'relation' || column.type === 'file') {
      throw new DataError(`${label}: a ${column.type} column can't have a default.`);
    }
    if (column.unique) {
      throw new DataError(`${label}: a unique column can't have a default.`);
    }
    const fake: DataTable = {
      id: 0,
      name: selfTable,
      label: null,
      description: null,
      displayColumn: null,
      access: 'read',
      customerScoped: false,
      history: false,
      position: 0,
      columns: []
    };
    const stored = toStored(fake, { ...column, id: 0, position: 0 }, input.default);
    if (column.min !== null && typeof stored === 'number' && stored < column.min) {
      throw new DataError(`${label}: the default is below the minimum, ${column.min}.`);
    }
    column.default =
      column.type === 'boolean'
        ? stored === 1
        : column.type === 'json'
          ? (input.default as DataDefaultValue)
          : (stored as DataDefaultValue);
  }
  return column;
};

const normaliseAccess = (value: unknown, fallback: DataAccess): DataAccess => {
  if (value === undefined || value === null) return fallback;
  if (!(DATA_ACCESS_LEVELS as readonly unknown[]).includes(value)) {
    throw new DataError(`"access" is one of ${DATA_ACCESS_LEVELS.join(', ')}.`);
  }
  return value as DataAccess;
};

// A table's sheet source, checked against the columns it will have. Null
// stops syncing.
const normaliseSource = (
  value: unknown,
  tableName: string,
  columns: readonly Pick<DataColumn, 'name' | 'unique'>[],
  customerScoped: boolean
): DataTableSource | null => {
  if (value === undefined || value === null) return null;
  // A sheet's rows have no customer, so a bot would never see them.
  if (customerScoped) throw syncedScopedError(tableName);
  if (!isPlainObject(value)) {
    throw new DataError('"source" is { "uri", "sheet"?, "key" }, or null to stop syncing.');
  }
  for (const key of Object.keys(value)) {
    if (!['uri', 'sheet', 'key', 'title'].includes(key)) {
      throw new DataError(`"source" takes uri, sheet and key, not "${key}".`);
    }
  }
  const { uri, sheet, key, title } = value;
  if (typeof uri !== 'string' || !/^[a-z][\w+.-]*:\/\/\S+$/i.test(uri) || uri.length > DATA_FILE_URI_MAX) {
    throw new DataError('"source.uri" is the uri of a spreadsheet or CSV in the project\'s knowledge.');
  }
  if (sheet !== undefined && sheet !== null && (typeof sheet !== 'string' || !sheet.trim() || sheet.length > 100)) {
    throw new DataError('"source.sheet" is the name of a sheet in the file, up to 100 characters.');
  }
  const column = columns.find(c => c.name === key);
  if (typeof key !== 'string' || !column) {
    throw new DataError(
      `"source.key" is the column that names a row in both the sheet and ${tableName}. Columns: ${columns.map(c => c.name).join(', ')}.`
    );
  }
  if (!column.unique) {
    throw new DataError(`${tableName}.${key} must be unique to be the sync key.`);
  }
  return {
    uri,
    ...(typeof sheet === 'string' ? { sheet: sheet.trim() } : {}),
    key,
    ...(typeof title === 'string' && title.trim() ? { title: title.trim().slice(0, 200) } : {})
  };
};

const syncedScopedError = (tableName: string) =>
  new DataError(
    `${tableName} can't be both customer-scoped and synced from a sheet: synced rows have no customer, so the bots wouldn't see them.`
  );

const sameSource = (a: DataTableSource | null | undefined, b: DataTableSource | null) =>
  (a?.uri ?? null) === (b?.uri ?? null) &&
  (a?.sheet ?? null) === (b?.sheet ?? null) &&
  (a?.key ?? null) === (b?.key ?? null);

// Keeping indexes, triggers and the search table in line with the metadata

const tableObjects = (runner: SqlRunner, type: string, table: string) =>
  runner
    .all(
      'SELECT name, sql FROM sqlite_master WHERE type = ? AND tbl_name = ?',
      [type, table]
    )
    .map(row => ({ name: String(row.name), sql: row.sql as string | null }));

const dropTriggers = (runner: SqlRunner, table: DataTable) => {
  const prefix = triggerPrefix(table);
  for (const row of runner.all(
    "SELECT name FROM sqlite_master WHERE type = 'trigger' AND substr(name, 1, ?) = ?",
    [prefix.length, prefix]
  )) {
    runner.all(`DROP TRIGGER IF EXISTS ${q(String(row.name))}`);
  }
};

const duplicateValues = (
  runner: SqlRunner,
  table: DataTable,
  column: DataColumn
) =>
  runner
    .all(
      `SELECT ${q(column.name)} AS value, count(*) AS n FROM ${q(table.name)} WHERE ${q(column.name)} IS NOT NULL GROUP BY ${q(column.name)} HAVING count(*) > 1 ORDER BY n DESC LIMIT 10`
    )
    .map(row => `${JSON.stringify(row.value)} (${row.n} rows)`);

// Makes the table's indexes, triggers and search table match `table`.
// `previousName` is the name before a rename, whose search table goes.
const syncTableObjects = (
  runner: SqlRunner,
  table: DataTable,
  previousName?: string
) => {
  const wanted = desiredIndexes(table);
  const wantedNames = new Set(wanted.map(i => i.name));
  const existing = tableObjects(runner, 'index', table.name).filter(
    i => i.name.startsWith('ix_') || i.name.startsWith('ux_')
  );
  for (const index of existing) {
    if (!wantedNames.has(index.name)) {
      runner.all(`DROP INDEX IF EXISTS ${q(index.name)}`);
    }
  }
  const have = new Set(existing.map(i => i.name));
  for (const index of wanted) {
    if (have.has(index.name)) continue;
    try {
      runner.all(index.sql);
    } catch (error) {
      const column = table.columns.find(c => index.name.endsWith(`_${c.id}`));
      if (column && /UNIQUE/i.test(String((error as Error)?.message))) {
        throw new DataError(
          `${table.name}.${column.name} can't be unique: these values repeat: ${duplicateValues(runner, table, column).join(', ')}.`,
          'constraint'
        );
      }
      throw error;
    }
  }

  dropTriggers(runner, table);
  const wantedFts = ftsCreateSql(table);
  const ftsName = ftsTableName(table);
  const currentFts = first(
    runner,
    "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?",
    [ftsName]
  );
  if (previousName && previousName !== table.name) {
    runner.all(`DROP TABLE IF EXISTS ${q(`${previousName}__fts`)}`);
  }
  if ((currentFts?.sql ?? null) !== wantedFts) {
    runner.all(`DROP TABLE IF EXISTS ${q(ftsName)}`);
    if (wantedFts) {
      runner.all(wantedFts);
      runner.all(`INSERT INTO ${q(ftsName)}(${q(ftsName)}) VALUES ('rebuild')`);
    }
  }
  for (const trigger of desiredTriggers(table)) runner.all(trigger.sql);
};

// Errors

// SQLite's message, for the person or model that made the call.
export const translateSqliteError = (
  schema: DataSchema,
  table: DataTable,
  error: unknown
): DataError => {
  if (error instanceof DataError) return error;
  const text = String((error as Error)?.message ?? error);
  const columnById = (id: string) => {
    for (const t of schema.tables) {
      const column = t.columns.find(c => String(c.id) === id);
      if (column) return { table: t, column };
    }
    return undefined;
  };
  let m = /NOT NULL constraint failed: [\w"]+\.(\w+)/.exec(text);
  if (m) return new DataError(`${table.name}.${m[1]} is required.`, 'constraint');
  m = /UNIQUE constraint failed: [\w"]+\.(\w+)/.exec(text);
  if (m) {
    return new DataError(
      `Another row in ${table.name} already has this ${m[1]}.`,
      'constraint'
    );
  }
  m = /CHECK constraint failed: min_(\d+)/.exec(text);
  if (m) {
    const found = columnById(m[1]);
    if (found) {
      return new DataError(
        `${found.table.name}.${found.column.name} can't go below ${found.column.min ?? 0}.`,
        'constraint'
      );
    }
  }
  m = /CHECK constraint failed: chk_(\d+)/.exec(text);
  if (m) {
    const found = columnById(m[1]);
    if (found) {
      return new DataError(
        `Invalid value for ${found.table.name}.${found.column.name} (${found.column.type}).`,
        'constraint'
      );
    }
  }
  if (/FOREIGN KEY constraint failed/.test(text)) {
    return new DataError(
      `A relation in ${table.name} points at a row that doesn't exist, or other rows still point at this one.`,
      'constraint'
    );
  }
  if (/SQLITE_FULL|database or disk is full/i.test(text)) {
    return new DataError(
      'The database is full: delete or archive rows to make room.',
      'full'
    );
  }
  if (/too many SQL variables/i.test(text)) {
    return new DataError('This call uses too many values at once.', 'too_large');
  }
  // Never SQLite's own text: it names our internal tables and constraints.
  console.error('data-sqlite-error', text);
  return new DataError(
    `The database refused this change to ${table.name}; check the values against the table's columns.`,
    'invalid'
  );
};

// Rows out

const estimateRows = (runner: SqlRunner, table: DataTable): number =>
  Number(first(runner, `SELECT max(id) AS n FROM ${q(table.name)}`)?.n ?? 0);

const assertBounded = (
  runner: SqlRunner,
  table: DataTable,
  what: string,
  column?: string
) => {
  const rows = estimateRows(runner, table);
  if (rows <= DATA_LARGE_TABLE_ROWS) return;
  throw new DataError(
    `${table.name} has about ${rows.toLocaleString('en-US')} rows, so ${what} needs a filter on an indexed column (id, or a column marked filterable, unique or a relation)${
      column ? `, or "${column}" marked filterable so it is indexed` : ''
    }.`,
    'too_large',
    { suggestIndex: column ?? null }
  );
};

const relationLabels = (schema: DataSchema, table: DataTable) =>
  table.columns
    .filter(column => column.type === 'relation' && column.table)
    .map(column => {
      const target = schema.tables.find(t => t.name === column.table);
      return { column, target, display: target?.displayColumn ?? 'id' };
    })
    .filter(
      (
        x
      ): x is { column: DataColumn; target: DataTable; display: string } =>
        Boolean(x.target)
    );

// The columns a row comes back with, plus each relation's label read from
// the related table as the caller may see it: none from a table hidden from
// it, and only its own customer's rows from a scoped one.
const selectList = (
  schema: DataSchema,
  caller: DataCaller,
  table: DataTable,
  joins: Map<string, SqlJoin>
) => {
  const list = ['t.id', 't.created_at', 't.updated_at', 't.version'];
  for (const column of table.columns) list.push(`t.${q(column.name)}`);
  for (const { column, target, display } of relationLabels(schema, table)) {
    const label = q(`__label_${column.name}`);
    if (!canRead(caller, target)) {
      list.push(`NULL AS ${label}`);
      continue;
    }
    const alias = `l_${column.name}`;
    joins.set(alias, relationJoin(caller, target, alias, `t.${q(column.name)}`));
    list.push(`${alias}.${q(display)} AS ${label}`);
  }
  return list;
};

type ShapedRow = Record<string, unknown> & { id: number };

// `version` comes back to the dashboard, the CLI and the owner's sessions,
// for edits that must not overwrite someone else's; never to a bot.
const shapeRow = (
  schema: DataSchema,
  table: DataTable,
  raw: SqlRow,
  caller: DataCaller
): ShapedRow => {
  const timeZone = caller.timeZone;
  const row: ShapedRow = { id: Number(raw.id) };
  for (const column of table.columns) {
    const value = fromStored(column, raw[column.name], timeZone);
    if (column.type === 'relation') {
      const target = schema.tables.find(t => t.name === column.table);
      const display = target
        ? columnFor(target, target.displayColumn ?? 'id')
        : undefined;
      const label = raw[`__label_${column.name}`] ?? null;
      row[column.name] =
        value === null
          ? null
          : {
              id: value,
              label:
                display && label !== null
                  ? fromStored(display, label, timeZone)
                  : label
            };
    } else if (column.type === 'file') {
      row[column.name] = value === null ? null : { uri: String(value) };
    } else {
      row[column.name] = value;
    }
  }
  row.created_at = zoned(String(raw.created_at), timeZone);
  row.updated_at = zoned(String(raw.updated_at), timeZone);
  if (!caller.restricted && raw.version !== undefined) {
    row.version = Number(raw.version);
  }
  return row;
};

const SCOPE_NOTE =
  "only this customer's own rows; other customers' rows are not visible";

// describe

export const describe = (
  runner: SqlRunner,
  schema: DataSchema,
  caller: DataCaller,
  rawArgs: unknown = {}
) => {
  const args = tidyArgs(rawArgs);
  const tables =
    args.table !== undefined && args.table !== null
      ? [tableFor(schema, caller, args.table)]
      : visibleTables(schema, caller);
  return {
    tables: tables.map(table => {
      // A scoped bot counts only its customer's rows (served by the
      // participant index), never the table's size.
      const scoped = isScoped(caller, table);
      const estimate = scoped ? 0 : estimateRows(runner, table);
      const rows = scoped
        ? Number(
            first(
              runner,
              `SELECT count(*) AS n FROM ${q(table.name)} WHERE participant_id = ?`,
              [participantOf(caller)]
            )?.n ?? 0
          )
        : estimate <= DATA_LARGE_TABLE_ROWS
          ? Number(
              first(runner, `SELECT count(*) AS n FROM ${q(table.name)}`)?.n ?? 0
            )
          : undefined;
      return {
        name: table.name,
        ...(table.label ? { label: table.label } : {}),
        description: table.description,
        access: accessOf(caller, table),
        ...(isScoped(caller, table) ? { onlyThisCustomersRows: true } : {}),
        ...(rows === undefined ? { rowsAbout: estimate } : { rows }),
        displayColumn: table.displayColumn ?? 'id',
        searchable: searchableColumns(table).map(c => c.name),
        columns: [
          { name: 'id', type: 'integer' },
          ...table.columns.map(column => ({
            name: column.name,
            type: column.type,
            ...(column.label ? { label: column.label } : {}),
            ...(column.required ? { required: true } : {}),
            ...(column.unique ? { unique: true } : {}),
            ...(column.values ? { values: column.values } : {}),
            ...(column.type === 'relation' ? { references: column.table } : {}),
            ...(column.default !== undefined ? { default: column.default } : {}),
            ...(column.min !== null ? { min: column.min } : {}),
            ...(column.description ? { description: column.description } : {})
          })),
          { name: 'created_at', type: 'datetime' },
          { name: 'updated_at', type: 'datetime' }
        ],
        referencedBy: visibleTables(schema, caller).flatMap(other =>
          other.columns
            .filter(c => c.type === 'relation' && c.table === table.name)
            .map(c => `${other.name}.${c.name}`)
        )
      };
    })
  };
};

// query

const searchJoinSql = (table: DataTable) => {
  const fts = q(ftsTableName(table));
  return `JOIN (SELECT rowid AS _r, bm25(${fts}) AS _rank FROM ${fts} WHERE ${fts} MATCH ?) s ON s._r = t.id`;
};

export const query = (
  runner: SqlRunner,
  schema: DataSchema,
  caller: DataCaller,
  rawArgs: unknown
) => {
  if (!isPlainObject(rawArgs)) throw new DataError('Arguments are an object.');
  const args = tidyArgs(rawArgs);
  const table = tableFor(schema, caller, args.table);
  const ctx: CompileContext = {
    schema,
    caller,
    table,
    joins: new Map(),
    params: [],
    filtered: new Set()
  };
  // What this query read, noted for index advice once it has its rows.
  const readBefore = runner.usageSoFar?.().rowsRead ?? 0;
  const sorted: string[] = [];
  const noteShape = (returned: number) =>
    runner.noteQuery?.({
      table: table.name,
      filtered: [...(ctx.filtered ?? [])],
      sorted,
      rowsRead: (runner.usageSoFar?.().rowsRead ?? 0) - readBefore,
      returned
    });
  const indexed = new Set<string>();
  const where = compileWhere(ctx, args.where, indexed);
  if (isScoped(caller, table)) {
    where.push('t.participant_id = ?');
    ctx.params.push(participantOf(caller));
  }
  const searching =
    args.search !== undefined && args.search !== null && args.search !== '';
  if (searching && searchableColumns(table).length === 0) {
    throw new DataError(
      `"${table.name}" has no searchable columns; filter with "where" instead (e.g. { "name": { "contains": "..." } }).`
    );
  }

  if (args.aggregate !== undefined && args.aggregate !== null) {
    const result = aggregate(runner, ctx, args, where, searching, indexed.size > 0);
    const groups = (result as { groups?: unknown }).groups;
    noteShape(Array.isArray(groups) ? groups.length : 1);
    return result;
  }

  const limit = args.limit === undefined || args.limit === null ? DATA_DEFAULT_PAGE : args.limit;
  if (typeof limit !== 'number' || !Number.isInteger(limit) || limit < 1 || limit > DATA_MAX_PAGE) {
    throw new DataError(`"limit" is 1 to ${DATA_MAX_PAGE}.`);
  }

  const sortList =
    args.sort === undefined || args.sort === null
      ? []
      : Array.isArray(args.sort)
        ? args.sort
        : [args.sort];
  if (sortList.length > DATA_MAX_SORT_KEYS) {
    throw new DataError(`"sort" takes up to ${DATA_MAX_SORT_KEYS} columns.`);
  }
  const keys: (SortKey & { unindexed?: string })[] = [];
  let endsUnique = false;
  for (const entry of sortList) {
    if (typeof entry !== 'string' || entry === '' || entry === '-') {
      throw new DataError(
        '"sort" is a list of column names; prefix with "-" for descending, e.g. ["-created_at"].'
      );
    }
    const descending = entry.startsWith('-');
    const resolved = resolvePath(ctx, descending ? entry.slice(1) : entry);
    if (resolved.column.type === 'json') {
      throw new DataError(`${resolved.column.name} is json and can't be sorted.`);
    }
    const servedByIndex =
      resolved.own &&
      (resolved.column.name === 'id' ||
        (!isSystemColumn(resolved.column) && isIndexedColumn(resolved.column)));
    keys.push({
      sql: resolved.sql,
      descending,
      ...(servedByIndex ? {} : { unindexed: resolved.column.name })
    });
    if (resolved.own && resolved.column.name !== 'id') sorted.push(resolved.column.name);
    if (resolved.own && resolved.column.name === 'id') {
      endsUnique = true;
      break;
    }
  }
  if (keys.length === 0 && searching) keys.push({ sql: 's._rank', descending: false });
  if (!endsUnique) keys.push({ sql: 't.id', descending: false });

  const unindexedSort = keys.find(k => k.unindexed);
  if (unindexedSort && indexed.size === 0 && !searching) {
    assertBounded(runner, table, 'sorting it', unindexedSort.unindexed);
  }

  const signature = JSON.stringify([
    table.name,
    keys.map(k => `${k.descending ? '-' : ''}${k.sql}`)
  ]);
  const cursor =
    args.cursor !== undefined && args.cursor !== null && args.cursor !== ''
      ? decodeCursor(args.cursor, signature)
      : null;
  if (cursor && cursor.v.length !== keys.length) {
    throw new DataError('"cursor" is not one this query returned.');
  }

  const labelJoins = new Map<string, SqlJoin>();
  const select = selectList(schema, caller, table, labelJoins);
  keys.forEach((key, i) => select.push(`${key.sql} AS ${q(`__s${i}`)}`));

  // Rows are read one at a time and the page stops at 1 MB, so a page of
  // large rows is never held in memory whole.
  const run = (match: string | null) => {
    const fromParams: SqlValue[] = match ? [match] : [];
    const searchJoin = match ? searchJoinSql(table) : '';
    const conditions = [...where];
    const countSql = `SELECT count(*) AS n FROM ${q(table.name)} t ${searchJoin} ${joinsSql(ctx.joins)} ${
      conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''
    }`;
    const pageParams: SqlValue[] = [];
    if (cursor) conditions.push(keysetCondition(keys, cursor.v, pageParams));
    const joins = new Map([...ctx.joins, ...labelJoins]);
    const rowsSql = `SELECT ${select.join(', ')} FROM ${q(table.name)} t ${searchJoin} ${joinsSql(joins)} ${
      conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''
    } ORDER BY ${keys.map(k => `${k.sql} ${k.descending ? 'DESC' : 'ASC'}`).join(', ')} LIMIT ?`;
    const params = [
      ...fromParams,
      ...joinsParams(joins),
      ...ctx.params,
      ...pageParams,
      limit + 1
    ];
    assertParamCount(params);
    const rows: ShapedRow[] = [];
    let bytes = 0;
    let last: SqlRow | undefined;
    let more = false;
    for (const raw of runner.iterate(rowsSql, params)) {
      if (rows.length === limit) {
        more = true;
        break;
      }
      const row = shapeRow(schema, table, raw, caller);
      const size = JSON.stringify(row).length;
      if (rows.length > 0 && bytes + size > DATA_MAX_RESULT_BYTES) {
        more = true;
        break;
      }
      bytes += size;
      rows.push(row);
      last = raw;
    }
    const countParams = [...fromParams, ...joinsParams(ctx.joins), ...ctx.params];
    const total = cursor
      ? undefined
      : Number(first(runner, countSql, countParams)?.n ?? 0);
    return { rows, bytes, last, more, total };
  };

  let matched: 'all words' | 'any word' | undefined;
  let result: ReturnType<typeof run>;
  try {
    if (searching) {
      const any = cursor?.m === 'any';
      result = run(ftsMatch(args.search, any));
      matched = any ? 'any word' : 'all words';
      if (!cursor && result.rows.length === 0) {
        result = run(ftsMatch(args.search, true));
        matched = 'any word';
      }
    } else {
      result = run(null);
    }
  } catch (error) {
    throw translateSqliteError(schema, table, error);
  }

  const { rows: out, last, more } = result;
  noteShape(out.length);
  const includeTruncated =
    args.include !== undefined && args.include !== null
      ? includeRelations(
          runner,
          schema,
          caller,
          table,
          out,
          args.include,
          DATA_MAX_RESULT_BYTES - result.bytes
        )
      : false;
  const fileFields = fileFieldPaths(schema, table, args.include);
  return {
    table: table.name,
    ...(isScoped(caller, table) ? { scope: SCOPE_NOTE } : {}),
    ...(result.total !== undefined ? { total: result.total } : {}),
    ...(matched ? { searchMatched: matched } : {}),
    ...(fileFields.length ? { fileFields } : {}),
    rows: out,
    ...(includeTruncated
      ? {
          includeTruncated:
            'some related rows were left as { id, label } to keep the result under 1 MB; ask for fewer rows'
        }
      : {}),
    ...(more && last
      ? {
          nextCursor: encodeCursor({
            k: signature,
            v: keys.map((_, i) => last[`__s${i}`] ?? null),
            ...(matched === 'any word' ? { m: 'any' as const } : {})
          })
        }
      : {})
  };
};

// Where a query's rows hold file values, as key paths within each row: the
// table's file columns, and those of each included relation. The workers
// fill those in from knowledge and drop this before answering; a json
// column holding { "uri": … } is never mistaken for one.
const fileFieldPaths = (
  schema: DataSchema,
  table: DataTable,
  include: unknown
): string[][] => {
  const own = table.columns
    .filter(column => column.type === 'file')
    .map(column => [column.name]);
  const included = (Array.isArray(include) ? include : []).flatMap(name => {
    const column = typeof name === 'string' ? columnFor(table, name) : undefined;
    if (!column || isSystemColumn(column) || column.type !== 'relation') return [];
    const target = schema.tables.find(t => t.name === column.table);
    return (target?.columns ?? [])
      .filter(c => c.type === 'file')
      .map(c => [name as string, c.name]);
  });
  return [...own, ...included];
};

// Replaces each relation in `rows` named in `include` with the related row,
// read as the caller may see it, within `budget` bytes. Returns whether any
// was left as { id, label } to stay inside it.
const includeRelations = (
  runner: SqlRunner,
  schema: DataSchema,
  caller: DataCaller,
  table: DataTable,
  rows: ShapedRow[],
  include: unknown,
  budget: number
): boolean => {
  if (!Array.isArray(include)) {
    throw new DataError('"include" is a list of relation columns, e.g. ["customer"].');
  }
  let truncated = false;
  for (const name of include) {
    const column = typeof name === 'string' ? columnFor(table, name) : undefined;
    if (!column) throw unknownColumn(table, String(name));
    if (isSystemColumn(column) || column.type !== 'relation' || !column.table) {
      throw new DataError(
        `"${name}" is not a relation column; include takes relation columns.`
      );
    }
    const target = tableFor(schema, caller, column.table);
    const ids = [
      ...new Set(
        rows
          .map(r => (r[name] as { id?: number } | null)?.id)
          .filter((id): id is number => typeof id === 'number')
      )
    ];
    if (ids.length === 0) continue;
    const scoped = isScoped(caller, target);
    const joins = new Map<string, SqlJoin>();
    const select = selectList(schema, caller, target, joins);
    const fixed = [...joinsParams(joins), ...(scoped ? [participantOf(caller)] : [])];
    // Up to 500 ids, so they go in pieces that each stay under 100 values.
    const size = DATA_MAX_PARAMS - fixed.length;
    const byId = new Map<number, ShapedRow>();
    let spent = 0;
    fetch: for (let i = 0; i < ids.length; i += size) {
      const slice = ids.slice(i, i + size);
      const params = [...joinsParams(joins), ...slice, ...(scoped ? [participantOf(caller)] : [])];
      assertParamCount(params);
      for (const raw of runner.iterate(
        `SELECT ${select.join(', ')} FROM ${q(target.name)} t ${joinsSql(joins)} WHERE t.id IN (${slice
          .map(() => '?')
          .join(', ')})${scoped ? ' AND t.participant_id = ?' : ''}`,
        params
      )) {
        const related = shapeRow(schema, target, raw, caller);
        spent += JSON.stringify(related).length;
        if (spent > budget) {
          truncated = true;
          break fetch;
        }
        byId.set(related.id, related);
      }
    }
    for (const row of rows) {
      const ref = row[name] as { id?: number } | null;
      if (ref?.id === undefined) continue;
      const related = byId.get(ref.id);
      if (!related) continue;
      const cost = JSON.stringify(related).length;
      if (cost > budget) {
        truncated = true;
        continue;
      }
      budget -= cost;
      row[name] = related;
    }
  }
  return truncated;
};

const AGGREGATE_FUNCTIONS = ['count', 'sum', 'avg', 'min', 'max'] as const;

const aggregate = (
  runner: SqlRunner,
  ctx: CompileContext,
  args: Record<string, unknown>,
  where: string[],
  searching: boolean,
  indexedFilter: boolean
) => {
  const { schema, caller, table } = ctx;
  const list = Array.isArray(args.aggregate) ? args.aggregate : [args.aggregate];
  if (list.length === 0 || list.length > DATA_MAX_AGGREGATES) {
    throw new DataError(
      `"aggregate" is a list of 1 to ${DATA_MAX_AGGREGATES} { "fn": ..., "column": ... }.`
    );
  }
  const selects: string[] = [];
  const names: string[] = [];
  for (const item of list) {
    if (
      !isPlainObject(item) ||
      !(AGGREGATE_FUNCTIONS as readonly unknown[]).includes(item.fn)
    ) {
      throw new DataError(
        `Each aggregate is { "fn": one of ${AGGREGATE_FUNCTIONS.join(', ')}, "column": ... }.`
      );
    }
    const fn = item.fn as string;
    if (fn === 'count' && !item.column) {
      selects.push('count(*)');
      names.push('count');
      continue;
    }
    if (typeof item.column !== 'string') {
      throw new DataError(`"${fn}" needs a "column".`);
    }
    const resolved = resolvePath(ctx, item.column);
    if (
      fn !== 'count' &&
      fn !== 'min' &&
      fn !== 'max' &&
      !NUMERIC_TYPES.has(resolved.column.type)
    ) {
      throw new DataError(
        `${fn} needs a number column; "${item.column}" is ${resolved.column.type}.`
      );
    }
    // { "fn": "sum", "column": "stock", "times": "unit_cost" }: the sum of a
    // product, e.g. stock value, which rows alone can't give in one call.
    if (item.times !== undefined && item.times !== null) {
      const other = resolvePath(ctx, item.times);
      if (
        !NUMERIC_TYPES.has(resolved.column.type) ||
        !NUMERIC_TYPES.has(other.column.type)
      ) {
        throw new DataError('"times" multiplies two number columns.');
      }
      selects.push(`${fn}(${resolved.sql} * ${other.sql})`);
      names.push(
        `${fn}_${item.column.replace('.', '_')}_times_${String(item.times).replace('.', '_')}`
      );
      continue;
    }
    selects.push(`${fn}(${resolved.sql})`);
    names.push(`${fn}_${item.column.replace('.', '_')}`);
  }
  const groupBy =
    args.groupBy === undefined || args.groupBy === null
      ? []
      : Array.isArray(args.groupBy)
        ? args.groupBy
        : [args.groupBy];
  if (groupBy.length > DATA_MAX_GROUP_BY) {
    throw new DataError(`"groupBy" takes up to ${DATA_MAX_GROUP_BY} columns.`);
  }
  const groups = groupBy.map(path => ({
    path: String(path),
    ...resolvePath(ctx, path)
  }));
  if (!indexedFilter && !searching) {
    assertBounded(
      runner,
      table,
      'an aggregate over it',
      groups.find(g => g.own && !isSystemColumn(g.column))?.column.name
    );
  }
  const groupSelects: string[] = [];
  groups.forEach((g, i) => {
    groupSelects.push(`${g.sql} AS ${q(`__g${i}`)}`);
    if (g.column.type === 'relation' && !isSystemColumn(g.column) && g.column.table) {
      const target = schema.tables.find(t => t.name === (g.column as DataColumn).table);
      if (target && canRead(caller, target)) {
        const alias = `g_${i}`;
        ctx.joins.set(alias, relationJoin(caller, target, alias, g.sql));
        groupSelects.push(
          `${alias}.${q(target.displayColumn ?? 'id')} AS ${q(`__gl${i}`)}`
        );
      }
    }
  });
  const match = searching ? ftsMatch(args.search, false) : null;
  const from = `FROM ${q(table.name)} t ${match ? searchJoinSql(table) : ''} ${joinsSql(ctx.joins)}`;
  const params = [...(match ? [match] : []), ...joinsParams(ctx.joins), ...ctx.params];
  assertParamCount(params);
  const sql = `SELECT ${[
    ...groupSelects,
    ...selects.map((s, i) => `${s} AS ${q(`__a${i}`)}`)
  ].join(', ')} ${from} ${where.length ? `WHERE ${where.join(' AND ')}` : ''}${
    groups.length
      ? ` GROUP BY ${groups.map((_, i) => q(`__g${i}`)).join(', ')} ORDER BY ${q('__a0')} DESC`
      : ''
  } LIMIT ${DATA_MAX_GROUPS + 1}`;
  let raw: SqlRow[];
  try {
    raw = runner.all(sql, params);
  } catch (error) {
    throw translateSqliteError(schema, table, error);
  }
  const truncated = raw.length > DATA_MAX_GROUPS;
  const rows = raw.slice(0, DATA_MAX_GROUPS).map(r => {
    const out: Record<string, unknown> = {};
    groups.forEach((g, i) => {
      const value = fromStored(g.column, r[`__g${i}`], caller.timeZone);
      out[g.path] =
        g.column.type === 'relation' && value !== null
          ? { id: value, label: r[`__gl${i}`] ?? null }
          : value;
    });
    names.forEach((name, i) => {
      const value = r[`__a${i}`];
      out[name] =
        typeof value === 'number' ? Math.round(value * 100) / 100 : value;
    });
    return out;
  });
  return {
    table: table.name,
    ...(isScoped(caller, table) ? { scope: SCOPE_NOTE } : {}),
    ...(groups.length ? { groups: rows } : (rows[0] ?? {})),
    ...(truncated
      ? {
          groupsTruncated: `only the ${DATA_MAX_GROUPS} largest groups by the first aggregate; filter to see the rest`
        }
      : {})
  };
};

// write

const ACTOR_PATTERN =
  /^(user|cli|mcp|channel|function|trigger|system):[^\s]{1,200}$/;

export const assertActor = (caller: DataCaller) => {
  if (typeof caller?.actor !== 'string' || !ACTOR_PATTERN.test(caller.actor)) {
    throw new DataError(
      'A write needs an actor (user:, cli:, mcp:, channel:, function:, trigger: or system: followed by an id).',
      'forbidden'
    );
  }
};

export const assertWritable = (
  runner: SqlRunner,
  caller: DataCaller,
  addsData: boolean
) => {
  assertActor(caller);
  if (caller.limits?.readOnly) {
    throw new DataError(
      "This organization's plan no longer includes Data, so the database is read-only. Upgrade to Pro to change it.",
      'read_only'
    );
  }
  const max = caller.limits?.maxBytes;
  if (addsData && typeof max === 'number' && runner.databaseSize() >= max) {
    throw new DataError(
      'The database is full: delete or archive rows to make room. Reads, deletes and exports still work.',
      'full',
      { size: runner.databaseSize(), limit: max }
    );
  }
};

// A table synced from a sheet takes its rows from the sheet alone, whoever
// writes: the dashboard, the API, the CLI, functions and the assistant.
export const assertNotSynced = (table: DataTable) => {
  if (!table.source) return;
  const from = table.source.title || table.source.uri;
  throw new DataError(
    `${table.name} is synced from "${from}"; change the sheet, or stop syncing it.`,
    'read_only',
    { source: table.source }
  );
};

// Every write names its actor here first, so row history (kept by triggers)
// records who made each change, cascades included.
const setContextActor = (runner: SqlRunner, actor: string) => {
  runner.all(
    'INSERT INTO _ganju_context (id, actor) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET actor = excluded.actor WHERE actor IS NOT excluded.actor',
    [actor]
  );
};

type WriteResult =
  | { op: 'insert'; table: string; id: number }
  | { op: 'insert'; table: string; ids: number[] }
  | { op: 'update' | 'delete'; table: string; changed: number };

const resolveRefs = (
  value: unknown,
  results: readonly WriteResult[],
  index: number
): unknown => {
  if (isPlainObject(value) && Object.keys(value).length === 1 && '$ref' in value) {
    const ref = value.$ref;
    const target =
      typeof ref === 'number' && Number.isInteger(ref) && ref >= 0 && ref < index
        ? results[ref]
        : undefined;
    if (!target || target.op !== 'insert' || !('id' in target)) {
      throw new DataError(
        `{ "$ref": ${JSON.stringify(ref)} } must point at an earlier single-row insert in this list (0-based).`
      );
    }
    return target.id;
  }
  return value;
};

const insertValues = (
  table: DataTable,
  values: unknown,
  results: readonly WriteResult[],
  index: number,
  timeZone?: string
): Map<string, SqlValue> => {
  if (!isPlainObject(values)) {
    throw new DataError('An insert takes "values", an object of column: value.');
  }
  const out = new Map<string, SqlValue>();
  for (const [name, raw] of Object.entries(values)) {
    if (name === 'id' || name === 'created_at' || name === 'updated_at') {
      throw new DataError(`${table.name}.${name} is set by the database; leave it out.`);
    }
    const column = table.columns.find(c => c.name === name);
    if (!column) throw unknownColumn(table, name);
    out.set(name, toStored(table, column, resolveRefs(raw, results, index), timeZone));
  }
  const missing = table.columns.filter(
    c =>
      c.required &&
      (c.default === undefined || c.default === null) &&
      !out.has(c.name)
  );
  if (missing.length) {
    throw new DataError(
      `Insert into ${table.name} is missing required ${missing.map(c => c.name).join(', ')}.`
    );
  }
  return out;
};

// A bot may only point a relation at a row it could read: none in a table
// hidden from it, and only its own customer's in a scoped one. Otherwise it
// could link an order to another customer and read their name back as the
// label. A caller held to some tables (a function's `data.tables`) may not
// point outside them either.
const assertRelationsVisible = (
  runner: SqlRunner,
  schema: DataSchema,
  caller: DataCaller,
  table: DataTable,
  values: Map<string, SqlValue>
) => {
  if (!caller.restricted && !caller.tables && !caller.participantId) return;
  for (const [name, value] of values) {
    if (value === null) continue;
    const column = table.columns.find(c => c.name === name);
    if (column?.type !== 'relation' || !column.table) continue;
    const target = schema.tables.find(t => t.name === column.table);
    if (!target) continue;
    if (!canRead(caller, target)) {
      throw new DataError(
        caller.restricted
          ? `${table.name}.${name} points at a table the assistant can't use.`
          : `${table.name}.${name} points at ${target.name}, which isn't one of this caller's tables.`,
        'forbidden'
      );
    }
    if (!isScoped(caller, target)) continue;
    const found = first(
      runner,
      `SELECT 1 AS found FROM ${q(target.name)} WHERE id = ? AND participant_id = ?`,
      [value, participantOf(caller)]
    );
    if (!found) {
      throw new DataError(
        `${table.name}.${name}: there is no row ${value} in ${target.name}.`,
        'not_found'
      );
    }
  }
};

const targetWhere = (
  ctx: CompileContext,
  op: Record<string, unknown>
): string => {
  const { table, caller } = ctx;
  if (op.id === undefined && op.where === undefined) {
    throw new DataError(`${op.op} on ${table.name} needs "id" or "where".`);
  }
  const clauses: string[] = [];
  if (op.id !== undefined) {
    if (typeof op.id !== 'number' || !Number.isInteger(op.id)) {
      throw new DataError('"id" is a whole number.');
    }
    clauses.push('t.id = ?');
    ctx.params.push(op.id);
  }
  clauses.push(...compileWhere(ctx, op.where));
  if (clauses.length === 0) {
    throw new DataError(`${op.op} on ${table.name} needs a non-empty "where".`);
  }
  if (ctx.joins.size > 0) {
    throw new DataError(
      `${op.op}: "where" on a write can't use relation paths; filter on this table's own columns.`
    );
  }
  if (op.version !== undefined) {
    if (typeof op.version !== 'number' || !Number.isInteger(op.version)) {
      throw new DataError('"version" is the whole number the row was read with.');
    }
    clauses.push('t.version = ?');
    ctx.params.push(op.version);
  }
  if (isScoped(caller, table)) {
    clauses.push('t.participant_id = ?');
    ctx.params.push(participantOf(caller));
  }
  return clauses.join(' AND ');
};

// The current values of the columns a guard named, for the row an id named,
// so "not enough stock" says how much there is.
const explainGuard = (
  runner: SqlRunner,
  ctx: CompileContext,
  op: Record<string, unknown>,
  names: string[]
): string => {
  if (typeof op.id !== 'number') return '';
  const { table, caller } = ctx;
  const scoped = isScoped(caller, table);
  const row = first(
    runner,
    `SELECT * FROM ${q(table.name)} WHERE id = ?${scoped ? ' AND participant_id = ?' : ''}`,
    [op.id, ...(scoped ? [participantOf(caller)] : [])]
  );
  if (!row) return ` Row ${op.id} doesn't exist in ${table.name}.`;
  const shown = names.filter(n => n in row && table.columns.some(c => c.name === n));
  if (shown.length === 0) return '';
  return ` Current values: ${shown.map(n => `${n} = ${JSON.stringify(row[n])}`).join(', ')}.`;
};

const versionConflict = (
  runner: SqlRunner,
  schema: DataSchema,
  ctx: CompileContext,
  op: Record<string, unknown>
): DataError | null => {
  if (op.version === undefined || typeof op.id !== 'number') return null;
  const { table, caller } = ctx;
  // The row as this caller may read it: a bot sending a stale version for
  // another customer's id learns nothing.
  const scoped = isScoped(caller, table);
  const joins = new Map<string, SqlJoin>();
  const select = selectList(schema, caller, table, joins);
  const row = first(
    runner,
    `SELECT ${select.join(', ')}, t.updated_by FROM ${q(table.name)} t ${joinsSql(joins)} WHERE t.id = ?${
      scoped ? ' AND t.participant_id = ?' : ''
    }`,
    [...joinsParams(joins), op.id, ...(scoped ? [participantOf(caller)] : [])]
  );
  if (!row || Number(row.version) === op.version) return null;
  return new DataError(
    `Row ${op.id} in ${table.name} was changed since it was read (now version ${row.version}).`,
    'conflict',
    {
      current: shapeRow(schema, table, row, caller),
      version: Number(row.version),
      updatedBy: row.updated_by
    }
  );
};

const runOperation = (
  runner: SqlRunner,
  schema: DataSchema,
  caller: DataCaller,
  rawOp: unknown,
  index: number,
  results: WriteResult[]
): WriteResult => {
  if (!isPlainObject(rawOp)) throw new DataError('An operation is an object.');
  const kind = rawOp.op;
  if (kind !== 'insert' && kind !== 'update' && kind !== 'delete') {
    throw new DataError('"op" is insert, update or delete.');
  }
  // An update or delete can name a row inserted earlier in the same write,
  // into the same table. In values a $ref fills a relation to another table;
  // as the row's own id, another table's id would quietly hit an unrelated
  // row.
  let op = rawOp;
  if (kind !== 'insert' && rawOp.id !== undefined) {
    const id = resolveRefs(rawOp.id, results, index);
    if (id !== rawOp.id) {
      const source = results[(rawOp.id as { $ref: number }).$ref];
      if (source.table !== rawOp.table) {
        throw new DataError(
          `"id": { "$ref": ${(rawOp.id as { $ref: number }).$ref} } points at a row inserted into ${source.table}; a $ref as the id must name an insert into ${String(rawOp.table)}.`
        );
      }
    }
    op = { ...rawOp, id };
  }
  const table = tableFor(schema, caller, op.table, kind === 'insert' ? 'add' : 'full');
  assertNotSynced(table);
  const actor = caller.actor;
  const scoped = isScoped(caller, table);

  if (kind === 'insert') {
    const stamped = stampsCustomer(caller, table);
    const many = op.rows !== undefined;
    if (many && op.values !== undefined) {
      throw new DataError('An insert takes "values" (one row) or "rows" (a list), not both.');
    }
    const list = many ? op.rows : [op.values];
    if (!Array.isArray(list) || list.length === 0 || list.length > DATA_MAX_INSERT_ROWS) {
      throw new DataError(`"rows" is a list of 1 to ${DATA_MAX_INSERT_ROWS} rows.`);
    }
    const prepared = list.map((values, i) => {
      try {
        const stored = insertValues(table, values, results, index, caller.timeZone);
        assertRelationsVisible(runner, schema, caller, table, stored);
        return stored;
      } catch (error) {
        if (many && error instanceof DataError) {
          throw new DataError(`Row ${i}: ${error.message}`, error.code, error.details);
        }
        throw error;
      }
    });
    // One column list for the whole batch, so rows that leave a column out
    // get NULL there rather than its default only when another row sets it.
    const names = [...new Set(prepared.flatMap(values => [...values.keys()]))];
    const columns = ['id', ...names, 'created_by', 'updated_by', ...(stamped ? ['participant_id'] : [])];
    const ids: number[] = [];
    let nextId = nextRowId(runner, table);
    try {
      for (const chunk of chunkRows(prepared, columns.length)) {
        const usesDefaults = chunk.some(values => names.some(n => !values.has(n)));
        if (usesDefaults && chunk.length > 1) {
          // Rows with different columns go one by one, so each missing
          // column takes its default.
          for (const values of chunk) ids.push(insertOne(runner, table, values, actor, stamped, caller, nextId++));
          continue;
        }
        const params: SqlValue[] = [];
        for (const values of chunk) {
          params.push(nextId++);
          for (const name of names) params.push(values.get(name) ?? null);
          params.push(actor, actor);
          if (stamped) params.push(participantOf(caller));
        }
        const rows = runner.all(
          `INSERT INTO ${q(table.name)} (${columns.map(q).join(', ')}) VALUES ${chunk
            .map(() => `(${columns.map(() => '?').join(', ')})`)
            .join(', ')} RETURNING id`,
          params
        );
        ids.push(...rows.map(r => Number(r.id)));
      }
    } catch (error) {
      throw translateSqliteError(schema, table, error);
    }
    return many
      ? { op: 'insert', table: table.name, ids }
      : { op: 'insert', table: table.name, id: ids[0] };
  }

  const ctx: CompileContext = { schema, caller, table, joins: new Map(), params: [] };
  const where = targetWhere(ctx, op);
  const expect =
    op.expect === undefined ? (op.id !== undefined ? 1 : undefined) : op.expect;
  if (
    expect !== undefined &&
    (typeof expect !== 'number' || !Number.isInteger(expect) || expect < 0)
  ) {
    throw new DataError('"expect" is the number of rows that must change.');
  }

  // An update or delete by "where" counts what it would touch first, so a
  // runaway one is refused before it writes (and bills) anything.
  const assertBoundedTarget = () => {
    if (op.id !== undefined) return [] as number[];
    assertParamCount(ctx.params);
    const ids = runner
      .all(`SELECT t.id FROM ${q(table.name)} t WHERE ${where} LIMIT ${DATA_MAX_ROWS_PER_WRITE + 1}`, ctx.params)
      .map(r => Number(r.id));
    if (ids.length > DATA_MAX_ROWS_PER_WRITE) {
      throw new DataError(
        `This ${kind} would ${kind === 'update' ? 'change' : 'remove'} more than ${DATA_MAX_ROWS_PER_WRITE.toLocaleString('en-US')} rows; narrow the "where".`,
        'too_large'
      );
    }
    return ids;
  };

  let changed: number;
  if (kind === 'update') {
    if (!isPlainObject(op.set) || Object.keys(op.set).length === 0) {
      throw new DataError('An update takes "set", an object of column: value.');
    }
    const sets: string[] = [];
    const setParams: SqlValue[] = [];
    const absolute = new Map<string, SqlValue>();
    for (const [name, raw] of Object.entries(op.set)) {
      const column = table.columns.find(c => c.name === name);
      if (!column) {
        throw columnFor(table, name)
          ? new DataError(`${table.name}.${name} is set by the database.`)
          : unknownColumn(table, name);
      }
      const value = resolveRefs(raw, results, index);
      if (isPlainObject(value) && column.type !== 'json') {
        const entries = Object.entries(value);
        const [how, amount] = entries[0] ?? [];
        if (entries.length !== 1 || (how !== 'increment' && how !== 'decrement')) {
          throw new DataError(
            `${table.name}.${name}: set a value, or { "increment": n } / { "decrement": n }.`
          );
        }
        if (!NUMERIC_TYPES.has(column.type) || typeof amount !== 'number' || !Number.isFinite(amount)) {
          throw new DataError(`${how} needs a number column and a number.`);
        }
        if (column.type === 'integer' && !Number.isInteger(amount)) {
          throw new DataError(`${table.name}.${name} is a whole number; ${how} by a whole number.`);
        }
        sets.push(`${q(name)} = ${q(name)} ${how === 'increment' ? '+' : '-'} ?`);
        setParams.push(amount);
      } else {
        const stored = toStored(table, column, value, caller.timeZone);
        sets.push(`${q(name)} = ?`);
        setParams.push(stored);
        absolute.set(name, stored);
      }
    }
    assertRelationsVisible(runner, schema, caller, table, absolute);
    assertBoundedTarget();
    sets.push('version = version + 1', `updated_at = ${DATA_NOW_SQL}`, 'updated_by = ?');
    setParams.push(caller.actor);
    const params = [...setParams, ...ctx.params];
    assertParamCount(params);
    try {
      changed = runner.all(
        `UPDATE ${q(table.name)} AS t SET ${sets.join(', ')} WHERE ${where} RETURNING id`,
        params
      ).length;
    } catch (error) {
      const translated = translateSqliteError(schema, table, error);
      if (translated.message.includes("can't go below")) {
        throw new DataError(
          `${translated.message}${explainGuard(runner, ctx, op, Object.keys(op.set))}`,
          'guard'
        );
      }
      throw translated;
    }
  } else {
    assertParamCount(ctx.params);
    const ids =
      op.id !== undefined
        ? runner
            .all(`SELECT t.id FROM ${q(table.name)} t WHERE ${where}`, ctx.params)
            .map(r => Number(r.id))
        : assertBoundedTarget();
    // A delete here mustn't change a synced table's rows behind its sheet,
    // through a cascade or a set null.
    for (const other of schema.tables) {
      if (!other.source || other.name === table.name || ids.length === 0) continue;
      for (const c of other.columns) {
        if (c.type !== 'relation' || c.table !== table.name) continue;
        if ((c.onDelete ?? 'restrict') === 'restrict') continue;
        let n = 0;
        for (let i = 0; i < ids.length; i += DATA_MAX_PARAMS) {
          const slice = ids.slice(i, i + DATA_MAX_PARAMS);
          n += Number(
            first(
              runner,
              `SELECT count(*) AS n FROM ${q(other.name)} WHERE ${q(c.name)} IN (${slice.map(() => '?').join(', ')})`,
              slice
            )?.n ?? 0
          );
        }
        if (n > 0) {
          throw new DataError(
            `Can't delete: it would change ${n === 1 ? 'a row' : `${n} rows`} of ${other.name} (${other.name}.${c.name}), which is synced from "${other.source.title || other.source.uri}"; change the sheet first, or stop syncing it.`,
            'read_only',
            { table: other.name, column: c.name, count: n }
          );
        }
      }
    }
    // A readable "3 rows in order_lines still point at this order" before
    // SQLite's bare foreign key error. A row of the same table counts even
    // when this delete removes it too: SQLite checks a restrict as each row
    // goes, so a child still there when its parent is deleted refuses it.
    for (const other of schema.tables) {
      for (const c of other.columns) {
        if (c.type !== 'relation' || c.table !== table.name) continue;
        if ((c.onDelete ?? 'restrict') !== 'restrict' || ids.length === 0) continue;
        let n = 0;
        for (let i = 0; i < ids.length; i += DATA_MAX_PARAMS) {
          const slice = ids.slice(i, i + DATA_MAX_PARAMS);
          n += Number(
            first(
              runner,
              `SELECT count(*) AS n FROM ${q(other.name)} WHERE ${q(c.name)} IN (${slice.map(() => '?').join(', ')})`,
              slice
            )?.n ?? 0
          );
        }
        if (n > 0) {
          throw new DataError(
            `Can't delete: ${n} row${n === 1 ? '' : 's'} in ${other.name} still point${n === 1 ? 's' : ''} at ${
              ids.length === 1 ? 'this row' : 'these rows'
            } (${other.name}.${c.name}).`,
            'constraint',
            { table: other.name, column: c.name, count: n }
          );
        }
      }
    }
    try {
      changed = runner.all(
        `DELETE FROM ${q(table.name)} AS t WHERE ${where} RETURNING id`,
        ctx.params
      ).length;
    } catch (error) {
      throw translateSqliteError(schema, table, error);
    }
  }

  if (kind === 'update' && changed > DATA_MAX_ROWS_PER_WRITE) {
    throw new DataError(
      `This update would change more than ${DATA_MAX_ROWS_PER_WRITE.toLocaleString('en-US')} rows; narrow the "where".`,
      'too_large'
    );
  }
  if (expect !== undefined && changed !== expect) {
    const conflict = versionConflict(runner, schema, ctx, op);
    if (conflict) throw conflict;
    throw new DataError(
      `${kind} on ${table.name} changed ${changed} row${changed === 1 ? '' : 's'}, expected ${expect}; nothing was written.${explainGuard(
        runner,
        ctx,
        op,
        Object.keys(isPlainObject(op.where) ? op.where : {})
      )}`,
      'guard'
    );
  }
  return { op: kind, table: table.name, changed };
};

// The id the table's next row gets. Tables have no AUTOINCREMENT, so SQLite
// would hand out the highest id again once that row is deleted, and the
// deleted row's history would read as the new one's. Above both, instead.
const nextRowId = (runner: SqlRunner, table: DataTable): number =>
  Number(
    first(
      runner,
      `SELECT max(
         coalesce((SELECT max(id) FROM ${q(table.name)}), 0),
         coalesce((SELECT max(row_id) FROM _ganju_row_log WHERE table_id = ?), 0)
       ) + 1 AS id`,
      [table.id]
    )?.id ?? 1
  );

const insertOne = (
  runner: SqlRunner,
  table: DataTable,
  values: Map<string, SqlValue>,
  actor: string,
  scoped: boolean,
  caller: DataCaller,
  id: number
): number => {
  const names = ['id', ...values.keys(), 'created_by', 'updated_by', ...(scoped ? ['participant_id'] : [])];
  const params = [id, ...values.values(), actor, actor, ...(scoped ? [participantOf(caller)] : [])];
  return Number(
    runner.all(
      `INSERT INTO ${q(table.name)} (${names.map(q).join(', ')}) VALUES (${names.map(() => '?').join(', ')}) RETURNING id`,
      params
    )[0]?.id
  );
};

// A list of inserts, updates and deletes across tables, applied together or
// not at all. A guard that fails rolls every operation back.
export const write = (
  runner: SqlRunner,
  schema: DataSchema,
  caller: DataCaller,
  rawArgs: unknown
) => {
  const operations = tidyArgs(rawArgs).operations;
  if (
    !Array.isArray(operations) ||
    operations.length === 0 ||
    operations.length > DATA_MAX_WRITE_OPERATIONS
  ) {
    throw new DataError(
      `"operations" is a list of 1 to ${DATA_MAX_WRITE_OPERATIONS} insert, update or delete operations.`
    );
  }
  const addsData = operations.some(
    op => !isPlainObject(op) || op.op !== 'delete'
  );
  assertWritable(runner, caller, addsData);
  return runner.transaction(() => {
    setContextActor(runner, caller.actor);
    // Rows left by a change that wasn't a write (a schema change) fire nothing.
    runner.all('DELETE FROM _ganju_changes');
    const results: WriteResult[] = [];
    operations.forEach((op, index) => {
      try {
        const before = runner.usageSoFar?.().rowsWritten ?? 0;
        results.push(runOperation(runner, schema, caller, op, index, results));
        runner.noteWrite?.({
          table: results[results.length - 1].table,
          rowsWritten: (runner.usageSoFar?.().rowsWritten ?? 0) - before
        });
      } catch (error) {
        if (error instanceof DataError) {
          const label = isPlainObject(op) ? `${String(op.op)} ${String(op.table)}` : '?';
          throw new DataError(
            `Operation ${index} (${label}): ${error.message}`,
            error.code,
            { ...error.details, operation: index }
          );
        }
        throw error;
      }
    });
    collectTriggerEvents(runner, schema, caller);
    return { ok: true as const, results };
  });
};

// Sheet sync

export interface SheetSyncArgs {
  table: string;
  // The table's columns the sheet has, matched from its headers.
  columns: string[];
  // Each line of the sheet as column: value, read the way an import reads
  // it; a column left out is empty in that line.
  rows: Record<string, unknown>[];
  // Each row's line in the sheet, for messages.
  lines?: number[];
  // The file's name now, for the read-only message.
  title?: string | null;
  // The file's version (when it was stored). One older than the rows were
  // last made from is skipped.
  version?: string | null;
}

// Whether `version` is older than what the table's rows were last made from.
const staleVersion = (table: DataTable, version: string | null | undefined) =>
  typeof version === 'string' && !!table.sync?.version && version < table.sync.version;

// The same JSON with its keys in order, so a sheet that writes it another
// way round isn't a change.
const canonicalJson = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(canonicalJson)
    : isPlainObject(value)
      ? Object.fromEntries(Object.keys(value).sort().map(k => [k, canonicalJson(value[k])]))
      : value;
const sameStored = (column: DataColumn, a: SqlValue, b: SqlValue) => {
  if (a === b) return true;
  if (column.type !== 'json' || typeof a !== 'string' || typeof b !== 'string') return false;
  try {
    return JSON.stringify(canonicalJson(JSON.parse(a))) === JSON.stringify(canonicalJson(JSON.parse(b)));
  } catch {
    return false;
  }
};

const nowStamp = () => new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');

// A refusal about one line of the sheet.
const atLine = (line: number, error: DataError) =>
  new DataError(`Line ${line}: ${error.message}`, error.code, error.details);

const saveSyncState = (
  runner: SqlRunner,
  table: DataTable,
  state: DataTableSync,
  title?: string | null
) => {
  const source =
    table.source && typeof title === 'string' && title.trim()
      ? { ...table.source, title: title.trim().slice(0, 200) }
      : table.source;
  runner.all('UPDATE _ganju_tables SET sync_state = ?, source = ? WHERE id = ?', [
    JSON.stringify(state),
    source ? JSON.stringify(source) : null,
    table.id
  ]);
};

// Makes a synced table's rows what the sheet says, in one transaction: new
// keys are inserted, rows whose values differ updated, rows whose key is
// gone deleted. Unchanged rows aren't written. Anything that doesn't fit
// refuses the whole sync, and the table keeps its rows.
export const syncRows = (
  runner: SqlRunner,
  schema: DataSchema,
  caller: DataCaller,
  args: SheetSyncArgs
): DataTableSync => {
  assertWritable(runner, caller, true);
  const table = tableNamed(schema, args?.table);
  const source = table.source;
  if (!source) {
    throw new DataError(`${table.name} isn't synced from a sheet.`, 'conflict');
  }
  const keyColumn = columnNamed(table, source.key);
  if (!Array.isArray(args.columns) || !Array.isArray(args.rows)) {
    throw new DataError('A sync takes "columns" and "rows".');
  }
  const columns = [...new Set(args.columns)].map(name => columnNamed(table, name));
  if (!columns.includes(keyColumn)) {
    throw new DataError(
      `The sheet has no column for ${table.name}'s key, ${keyColumn.name}.`
    );
  }
  const unfilled = table.columns.filter(
    c => c.required && (c.default === undefined || c.default === null) && !columns.includes(c)
  );
  if (unfilled.length) {
    throw new DataError(
      `The sheet has no column for ${unfilled.map(c => `${table.name}.${c.name}`).join(', ')}, which ${unfilled.length === 1 ? 'is' : 'are'} required.`
    );
  }
  if (args.rows.length > DATA_SHEET_MAX_ROWS) {
    throw new DataError(
      `The sheet has ${args.rows.length.toLocaleString('en-US')} rows; a synced table takes up to ${DATA_SHEET_MAX_ROWS.toLocaleString('en-US')}.`,
      'too_large'
    );
  }

  // Every line as it will be stored, checked before anything is written.
  const keyOf = (value: SqlValue) => JSON.stringify(value);
  const wanted = new Map<string, { line: number; values: Map<string, SqlValue> }>();
  args.rows.forEach((row, i) => {
    const line = args.lines?.[i] ?? i + 2;
    if (!isPlainObject(row)) throw atLine(line, new DataError('A row is an object of column: value.'));
    const values = new Map<string, SqlValue>();
    for (const column of columns) {
      const raw = row[column.name];
      let stored: SqlValue;
      try {
        stored = raw === undefined || raw === null ? null : toStored(table, column, raw, caller.timeZone);
      } catch (error) {
        if (error instanceof DataError) throw atLine(line, error);
        throw error;
      }
      if (stored === null && column.required) {
        throw atLine(line, new DataError(`${table.name}.${column.name} is required.`));
      }
      if (column.min !== null && typeof stored === 'number' && stored < column.min) {
        throw atLine(line, new DataError(`${table.name}.${column.name} can't go below ${column.min}.`));
      }
      values.set(column.name, stored);
    }
    const key = values.get(keyColumn.name) ?? null;
    if (key === null) {
      throw atLine(line, new DataError(`The key, ${keyColumn.name}, is empty.`));
    }
    const seen = wanted.get(keyOf(key));
    if (seen) {
      throw atLine(
        line,
        new DataError(
          `${keyColumn.name} ${JSON.stringify(key)} is already on line ${seen.line}; each line of the sheet needs its own key.`,
          'constraint',
          { key, lines: [seen.line, line] }
        )
      );
    }
    wanted.set(keyOf(key), { line, values });
  });

  // Two syncs that overlap: the one that read the older file changes nothing.
  if (staleVersion(table, args.version)) {
    return { ...table.sync!, inserted: 0, updated: 0, deleted: 0, unchanged: 0, stale: true };
  }

  return runner.transaction(() => {
    setContextActor(runner, caller.actor);
    runner.all('DELETE FROM _ganju_changes');
    const before = runner.usageSoFar?.().rowsWritten ?? 0;
    const names = columns.map(c => c.name);
    const existing = new Map<string, SqlRow>();
    const stale: number[] = [];
    let nextId = nextRowId(runner, table);
    for (const row of runner.all(
      `SELECT id, ${names.map(n => q(n)).join(', ')} FROM ${q(table.name)}`
    )) {
      const key = row[keyColumn.name] ?? null;
      if (key !== null && wanted.has(keyOf(key))) existing.set(keyOf(key), row);
      else stale.push(Number(row.id));
    }
    const counts = { inserted: 0, updated: 0, deleted: 0, unchanged: 0 };

    // Rows the sheet no longer has go first, so a key that moved to a new
    // line isn't taken twice. A row another table still points at with
    // restrict stops the sync.
    for (const other of schema.tables) {
      for (const c of other.columns) {
        if (c.type !== 'relation' || c.table !== table.name) continue;
        if ((c.onDelete ?? 'restrict') !== 'restrict' || stale.length === 0) continue;
        let n = 0;
        for (let i = 0; i < stale.length; i += DATA_MAX_PARAMS) {
          const slice = stale.slice(i, i + DATA_MAX_PARAMS);
          n += Number(
            first(
              runner,
              `SELECT count(*) AS n FROM ${q(other.name)} WHERE ${q(c.name)} IN (${slice.map(() => '?').join(', ')})`,
              slice
            )?.n ?? 0
          );
        }
        if (n > 0) {
          throw new DataError(
            `Rows in ${other.name} still point at ${n === 1 ? 'a row' : `${n} rows`} the sheet no longer has (${other.name}.${c.name}); put them back in the sheet, or change those rows first.`,
            'constraint',
            { table: other.name, column: c.name, count: n }
          );
        }
      }
    }
    try {
      for (let i = 0; i < stale.length; i += DATA_MAX_PARAMS) {
        const slice = stale.slice(i, i + DATA_MAX_PARAMS);
        counts.deleted += runner.all(
          `DELETE FROM ${q(table.name)} WHERE id IN (${slice.map(() => '?').join(', ')}) RETURNING id`,
          slice
        ).length;
      }
      for (const [key, { line, values }] of wanted) {
        const current = existing.get(key);
        try {
          if (!current) {
            insertOne(runner, table, values, caller.actor, false, caller, nextId++);
            counts.inserted++;
            continue;
          }
          const changed = columns
            .filter(c => !sameStored(c, current[c.name] ?? null, values.get(c.name) ?? null))
            .map(c => c.name);
          if (changed.length === 0) {
            counts.unchanged++;
            continue;
          }
          runner.all(
            `UPDATE ${q(table.name)} SET ${changed.map(n => `${q(n)} = ?`).join(', ')}, version = version + 1, updated_at = ${DATA_NOW_SQL}, updated_by = ? WHERE id = ?`,
            [...changed.map(n => values.get(n) ?? null), caller.actor, Number(current.id)]
          );
          counts.updated++;
        } catch (error) {
          throw atLine(line, translateSqliteError(schema, table, error));
        }
      }
    } catch (error) {
      throw translateSqliteError(schema, table, error);
    }
    runner.noteWrite?.({
      table: table.name,
      rowsWritten: (runner.usageSoFar?.().rowsWritten ?? 0) - before
    });
    collectTriggerEvents(runner, schema, caller);
    const state: DataTableSync = {
      at: nowStamp(),
      status: 'ok',
      ...counts,
      error: null,
      version: typeof args.version === 'string' ? args.version : (table.sync?.version ?? null)
    };
    saveSyncState(runner, table, state, args.title);
    return state;
  });
};

// Keeps why a sync was refused on the table, where the owner sees it. The
// rows are as they were.
export const recordSyncFailure = (
  runner: SqlRunner,
  schema: DataSchema,
  args: { table: string; error: string; title?: string | null; version?: string | null }
): DataTableSync | null => {
  const table = schema.tables.find(t => t.name === args?.table);
  if (!table?.source) return null;
  // An older file's problem says nothing about the rows now.
  if (staleVersion(table, args.version)) return table.sync ?? null;
  const state: DataTableSync = {
    at: nowStamp(),
    status: 'failed',
    inserted: 0,
    updated: 0,
    deleted: 0,
    unchanged: 0,
    error: String(args.error ?? '').slice(0, 1000) || 'The sync failed.',
    // The rows are still from the last file applied.
    version: table.sync?.version ?? null
  };
  saveSyncState(runner, table, state, args.title);
  return state;
};

// Delete preview

// What deleting `ids` of a table, or all its rows, would do to the rows that
// point at them, counted the way SQLite applies it: cascades are followed to
// the end in one recursive query, which stops at DATA_IMPACT_MAX_ROWS rows.
// Without ids the table's own rows are never read: every non-empty relation
// to it points at a deleted row, and the cascades start from those. `rows`
// is then an estimate. For the owner: a bot's deletes go through the
// confirmation rules instead.
export const deleteImpact = (
  runner: SqlRunner,
  schema: DataSchema,
  caller: DataCaller,
  rawArgs: unknown
): DataDeleteImpact => {
  assertActor(caller);
  if (caller.restricted) {
    throw new DataError('A delete preview is for the owner.', 'forbidden');
  }
  const args = tidyArgs(rawArgs);
  const table = tableFor(schema, caller, args.table);
  let ids: number[] | null = null;
  if (args.ids !== undefined && args.ids !== null) {
    if (
      !Array.isArray(args.ids) ||
      !args.ids.every(id => Number.isSafeInteger(id) && (id as number) > 0)
    ) {
      throw new DataError('"ids" lists row ids; leave it out for every row.');
    }
    if (args.ids.length > DATA_IMPACT_MAX_IDS) {
      throw new DataError(`A delete preview takes up to ${DATA_IMPACT_MAX_IDS} ids.`, 'too_large');
    }
    ids = [...new Set(args.ids as number[])];
  }
  const incoming = (name: string) =>
    schema.tables.flatMap(other =>
      other.columns
        .filter(c => c.type === 'relation' && c.table === name)
        .map(column => ({ other, column, onDelete: column.onDelete ?? 'restrict' }))
    );

  // The tables a cascade reaches, each at its nearest depth.
  const depth = new Map<number, number>([[table.id, 0]]);
  const reached = [table];
  for (let i = 0; i < reached.length; i++) {
    for (const edge of incoming(reached[i].name)) {
      if (edge.onDelete !== 'cascade' || depth.has(edge.other.id)) continue;
      depth.set(edge.other.id, depth.get(reached[i].id)! + 1);
      reached.push(edge.other);
    }
  }
  const doomedIn = (t: DataTable) => `(SELECT id FROM doomed WHERE t = ${t.id})`;
  // The rows of `other` whose `column` points at a deleted row of `parent`.
  const pointing = (parent: DataTable, column: DataColumn) =>
    !ids && parent.id === table.id
      ? `c.${q(column.name)} IS NOT NULL`
      : `c.${q(column.name)} IN ${doomedIn(parent)}`;
  const base = ids
    ? [`SELECT ${table.id}, id FROM ${q(table.name)} WHERE id IN (SELECT value FROM json_each(?))`]
    : incoming(table.name)
        .filter(edge => edge.onDelete === 'cascade' && edge.other.id !== table.id)
        .map(
          ({ other, column }) =>
            `SELECT ${other.id}, c.id FROM ${q(other.name)} c WHERE ${pointing(table, column)}`
        );
  const recursive = reached.flatMap(parent =>
    incoming(parent.name)
      .filter(edge => edge.onDelete === 'cascade')
      .map(
        ({ other, column }) =>
          `SELECT ${other.id}, c.id FROM ${q(other.name)} c JOIN doomed d ON d.t = ${parent.id} AND c.${q(column.name)} = d.id`
      )
  );
  // Without ids, a cascade or a set null on the table's own rows doesn't
  // matter: they all go. A restrict to itself still refuses the delete.
  const edges = reached.flatMap(parent =>
    incoming(parent.name)
      .filter(edge => ids || edge.other.id !== table.id || edge.onDelete === 'restrict')
      .map(edge => ({ ...edge, parent }))
  );
  const counts = [
    `SELECT -1 AS k, count(*) AS n FROM doomed`,
    `SELECT -2 AS k, count(*) AS n FROM doomed WHERE t = ${table.id}`,
    ...edges.map(
      ({ other, column, onDelete, parent }, i) =>
        `SELECT ${i} AS k, count(*) AS n FROM ${q(other.name)} c WHERE ${pointing(parent, column)}${
          // A cleared row that is deleted anyway isn't cleared. A restrict
          // counts every row, even one the same delete removes: SQLite
          // checks it as each row goes, before the rest are gone.
          onDelete === 'set_null' ? ` AND c.id NOT IN ${doomedIn(other)}` : ''
        }`
    )
  ];
  const sql = `WITH RECURSIVE doomed(t, id) AS MATERIALIZED (
    ${base.length ? base.join('\n    UNION ') : 'SELECT 0, 0 WHERE 0'}
    ${recursive.map(s => `UNION ${s}`).join('\n    ')}
    LIMIT ${DATA_IMPACT_MAX_ROWS}
  )
  ${counts.join('\nUNION ALL ')}`;
  const n = new Map(
    runner.all(sql, ids ? [JSON.stringify(ids)] : []).map(row => [Number(row.k), Number(row.n)])
  );
  const effects = edges
    .map(({ other, column, onDelete, parent }, i) => ({
      table: other.name,
      column: column.name,
      onDelete,
      rows: n.get(i) ?? 0,
      depth: depth.get(parent.id)!
    }))
    .filter(effect => effect.rows > 0)
    .sort((a, b) => a.depth - b.depth);
  return {
    table: table.name,
    rows: ids ? (n.get(-2) ?? 0) : estimateRows(runner, table),
    effects,
    blocked: effects.some(e => e.onDelete === 'restrict'),
    truncated: (n.get(-1) ?? 0) >= DATA_IMPACT_MAX_ROWS
  };
};

// File links

const fileColumns = (schema: DataSchema) =>
  schema.tables.flatMap(table =>
    table.columns
      .filter(column => column.type === 'file')
      .map(column => ({ table, column }))
  );

const fileUriList = (value: unknown): string[] => {
  if (
    !Array.isArray(value) ||
    value.length === 0 ||
    value.length > DATA_FILE_LINKS_MAX_URIS
  ) {
    throw new DataError(
      `"uris" lists 1 to ${DATA_FILE_LINKS_MAX_URIS} knowledge item uris.`
    );
  }
  return [...new Set(value.map(uri => fileUriOf(uri, 'uris')))];
};

// The rows whose file columns point at `uris`, per column: knowledge asks
// before it deletes an item. Each file column is indexed.
export const fileLinks = (
  runner: SqlRunner,
  schema: DataSchema,
  caller: DataCaller,
  rawArgs: unknown
): DataFileLinks => {
  assertActor(caller);
  if (caller.restricted) {
    throw new DataError('File links are for the owner.', 'forbidden');
  }
  const uris = JSON.stringify(fileUriList(tidyArgs(rawArgs).uris));
  const links: DataFileLinks['links'] = [];
  for (const { table, column } of fileColumns(schema)) {
    const rows = Number(
      first(
        runner,
        `SELECT count(*) AS n FROM ${q(table.name)} WHERE ${q(column.name)} IN (SELECT value FROM json_each(?))`,
        [uris]
      )?.n ?? 0
    );
    if (rows === 0) continue;
    links.push({
      table: table.name,
      tableLabel: table.label,
      column: column.name,
      columnLabel: column.label,
      required: column.required,
      rows
    });
  }
  return { links };
};

// Points the links at `from` to `to`, or clears them (`to: null`) once the
// item is gone. A required column keeps its link, which then reads as
// missing. Recorded in row history; triggers don't see it.
export const replaceFileLinks = (
  runner: SqlRunner,
  schema: DataSchema,
  caller: DataCaller,
  rawArgs: unknown
): DataFileLinksReplaced => {
  assertActor(caller);
  if (caller.restricted) {
    throw new DataError('File links are for the owner.', 'forbidden');
  }
  const raw = tidyArgs(rawArgs).changes;
  if (
    !Array.isArray(raw) ||
    raw.length === 0 ||
    raw.length > DATA_FILE_LINKS_MAX_URIS
  ) {
    throw new DataError(
      `"changes" lists 1 to ${DATA_FILE_LINKS_MAX_URIS} { from, to } pairs.`
    );
  }
  const changes: DataFileLinkChange[] = raw.map(change => {
    if (!isPlainObject(change)) {
      throw new DataError('Each change is { from, to }; to is null to clear.');
    }
    return {
      from: fileUriOf(change.from, 'from'),
      to: change.to === null ? null : fileUriOf(change.to, 'to')
    };
  });
  const columns = fileColumns(schema);
  if (columns.length === 0) return { updated: 0, kept: [] };
  assertWritable(runner, caller, changes.some(change => change.to !== null));
  return runner.transaction(() => {
    setContextActor(runner, caller.actor);
    runner.all('DELETE FROM _ganju_changes');
    let updated = 0;
    const kept: DataFileLinksReplaced['kept'] = [];
    for (const { table, column } of columns) {
      for (const change of changes) {
        if (change.to === null && column.required) {
          const rows = Number(
            first(
              runner,
              `SELECT count(*) AS n FROM ${q(table.name)} WHERE ${q(column.name)} = ?`,
              [change.from]
            )?.n ?? 0
          );
          if (rows > 0) kept.push({ table: table.name, column: column.name, rows });
          continue;
        }
        updated += runner.all(
          `UPDATE ${q(table.name)} SET ${q(column.name)} = ?, version = version + 1, updated_at = ${DATA_NOW_SQL}, updated_by = ? WHERE ${q(column.name)} = ? RETURNING id`,
          [change.to, caller.actor, change.from]
        ).length;
      }
    }
    // Tidying links after a knowledge change isn't the owner's edit: it
    // stays in row history but fires no trigger.
    runner.all('DELETE FROM _ganju_changes');
    return { updated, kept };
  });
};

// Row history

export const rowHistory = (
  runner: SqlRunner,
  schema: DataSchema,
  caller: DataCaller,
  args: { table: string; id: number; limit?: number; cursor?: number }
) => {
  const table = tableFor(schema, caller, args.table);
  if (!Number.isInteger(args.id)) throw new DataError('"id" is a whole number.');
  // A bot reads the history of its own customer's rows only, and of rows
  // that still exist: a deleted row's owner can't be told apart.
  if (
    isScoped(caller, table) &&
    !first(
      runner,
      `SELECT 1 AS found FROM ${q(table.name)} WHERE id = ? AND participant_id = ?`,
      [args.id, participantOf(caller)]
    )
  ) {
    throw new DataError(`There is no row ${args.id} in ${table.name}.`, 'not_found');
  }
  const limit = Math.min(Math.max(args.limit ?? 50, 1), 100);
  const entries = runner.all(
    `SELECT id, op, actor, at, changes FROM _ganju_row_log WHERE table_id = ? AND row_id = ?${
      args.cursor ? ' AND id < ?' : ''
    } ORDER BY id DESC LIMIT ?`,
    [table.id, args.id, ...(args.cursor ? [args.cursor] : []), limit + 1]
  );
  const page = entries.slice(0, limit);
  return {
    table: table.name,
    id: args.id,
    entries: page.map(e => ({
      op: e.op,
      actor: e.actor,
      at: zoned(String(e.at), caller.timeZone),
      changes: parseJson<Record<string, [unknown, unknown]>>(e.changes) ?? {}
    })),
    ...(entries.length > limit ? { nextCursor: Number(page[page.length - 1].id) } : {})
  };
};

// Deletes history older than the retention window, a bounded batch at a
// time. Returns how many entries went, so the caller knows whether to go on.
export const pruneHistory = (
  runner: SqlRunner,
  now: Date = new Date(),
  batch = 5_000
): number => {
  const cutoff = new Date(now.getTime() - DATA_HISTORY_DAYS * 86_400_000)
    .toISOString()
    .replace(/\.\d{3}Z$/, 'Z');
  return runner.all(
    'DELETE FROM _ganju_row_log WHERE id IN (SELECT id FROM _ganju_row_log WHERE at < ? ORDER BY id LIMIT ?) RETURNING id',
    [cutoff, batch]
  ).length;
};

// Schema changes

const insertColumnMeta = (
  runner: SqlRunner,
  schema: DataSchema,
  tableId: number,
  tableName: string,
  column: ColumnDraft,
  position: number,
  selfId: number
): number => {
  const relationTableId =
    column.type === 'relation'
      ? column.table === tableName
        ? selfId
        : (schema.tables.find(t => t.name === column.table)?.id ?? null)
      : null;
  return Number(
    runner.all(
      `INSERT INTO _ganju_columns (table_id, name, label, description, type, required, is_unique, filterable, searchable, personal, enum_values, relation_table_id, on_delete, min, default_value, position)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
      [
        tableId,
        column.name,
        column.label,
        column.description,
        column.type,
        column.required ? 1 : 0,
        column.unique ? 1 : 0,
        column.filterable ? 1 : 0,
        column.searchable ? 1 : 0,
        column.personal ? 1 : 0,
        column.values ? JSON.stringify(column.values) : null,
        relationTableId,
        column.onDelete,
        column.min,
        column.default === undefined ? null : JSON.stringify({ v: column.default }),
        position
      ]
    )[0].id
  );
};

const updateColumnMeta = (
  runner: SqlRunner,
  schema: DataSchema,
  table: DataTable,
  id: number,
  column: ColumnDraft
) => {
  const relationTableId =
    column.type === 'relation'
      ? column.table === table.name
        ? table.id
        : (schema.tables.find(t => t.name === column.table)?.id ?? null)
      : null;
  runner.all(
    `UPDATE _ganju_columns SET name = ?, label = ?, description = ?, type = ?, required = ?, is_unique = ?, filterable = ?, searchable = ?, personal = ?, enum_values = ?, relation_table_id = ?, on_delete = ?, min = ?, default_value = ?, updated_at = ${DATA_NOW_SQL} WHERE id = ?`,
    [
      column.name,
      column.label,
      column.description,
      column.type,
      column.required ? 1 : 0,
      column.unique ? 1 : 0,
      column.filterable ? 1 : 0,
      column.searchable ? 1 : 0,
      column.personal ? 1 : 0,
      column.values ? JSON.stringify(column.values) : null,
      relationTableId,
      column.onDelete,
      column.min,
      column.default === undefined ? null : JSON.stringify({ v: column.default }),
      id
    ]
  );
};

const touchTable = (runner: SqlRunner, tableId: number) =>
  runner.all(`UPDATE _ganju_tables SET updated_at = ${DATA_NOW_SQL} WHERE id = ?`, [tableId]);

const setDisplayColumn = (
  runner: SqlRunner,
  tableId: number,
  name: string | null
) => {
  runner.all(
    'UPDATE _ganju_tables SET display_column_id = (SELECT id FROM _ganju_columns WHERE table_id = ? AND name = ?) WHERE id = ?',
    [tableId, name, tableId]
  );
};

const reload = (runner: SqlRunner, name: string) =>
  tableNamed(loadSchema(runner), name);

const assertDdlAllowed = (caller: DataCaller) => {
  assertActor(caller);
  if (caller.limits?.readOnly) {
    throw new DataError(
      "This organization's plan no longer includes Data, so the database is read-only. Upgrade to Pro to change it.",
      'read_only'
    );
  }
};

export const createTable = (
  runner: SqlRunner,
  schema: DataSchema,
  caller: DataCaller,
  input: unknown
): DataTable => {
  assertDdlAllowed(caller);
  if (!isPlainObject(input)) throw new DataError('A table is an object: { "name", "columns" }.');
  const nameIssue = identifierIssue(input.name, 'table');
  if (nameIssue) throw new DataError(nameIssue);
  const name = input.name as string;
  if (schema.tables.some(t => t.name === name)) {
    throw new DataError(`There is already a table "${name}".`, 'conflict');
  }
  const maxTables = Math.min(caller.limits?.maxTables ?? DATA_MAX_TABLES, DATA_MAX_TABLES);
  if (schema.tables.length >= maxTables) {
    throw new DataError(`A database holds up to ${maxTables} tables.`, 'too_large', {
      limit: maxTables
    });
  }
  if (!Array.isArray(input.columns) || input.columns.length === 0) {
    throw new DataError(`${name}: "columns" lists at least one column.`);
  }
  if (input.columns.length > DATA_MAX_COLUMNS) {
    throw new DataError(`A table has up to ${DATA_MAX_COLUMNS} columns.`, 'too_large');
  }
  const columns = input.columns.map(c => normaliseColumn(c, schema, name));
  const names = new Set<string>();
  for (const c of columns) {
    if (names.has(c.name)) throw new DataError(`${name}.${c.name} is listed twice.`);
    names.add(c.name);
  }
  // "id" is what a table without a display column shows anyway. Left out,
  // it is the first text column, so relations to the table show "Margherita"
  // rather than an id; null keeps the id.
  const displayColumn =
    input.displayColumn === 'id'
      ? null
      : input.displayColumn === undefined
        ? (columns.find(c => c.type === 'text')?.name ?? null)
        : input.displayColumn;
  if (displayColumn !== null && !names.has(String(displayColumn))) {
    throw new DataError(`"displayColumn" is one of ${name}'s columns.`);
  }
  // Hidden from channel bots until the owner opens it: a table left at the
  // default must not show every customer's rows to whoever asks.
  const access = normaliseAccess(input.access, 'none');
  const customerScoped = flag(input.customerScoped, 'customerScoped');
  const history = input.history === undefined ? true : flag(input.history, 'history');
  const source = normaliseSource(input.source, name, columns, customerScoped);

  return runner.transaction(() => {
    const position = Number(
      first(runner, 'SELECT coalesce(max(position), -1) + 1 AS p FROM _ganju_tables')?.p ?? 0
    );
    // Never an id a dropped table had: its row history stays in the log
    // (a restore to the drop's bookmark brings both back), and a new table
    // reusing the id would show that history as its own.
    const nextId = Number(
      first(
        runner,
        `SELECT max(
           coalesce((SELECT max(id) FROM _ganju_tables), 0),
           coalesce((SELECT max(table_id) FROM _ganju_row_log), 0)
         ) + 1 AS id`
      )?.id ?? 1
    );
    const tableId = Number(
      runner.all(
        'INSERT INTO _ganju_tables (id, name, label, description, access, customer_scoped, history, position, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id',
        [
          nextId,
          name,
          cleanText(input.label, DATA_MAX_LABEL, `${name} label`),
          cleanText(input.description, DATA_MAX_DESCRIPTION, `${name} description`),
          access,
          customerScoped ? 1 : 0,
          history ? 1 : 0,
          position,
          source ? JSON.stringify(source) : null
        ]
      )[0].id
    );
    const stored: DataColumn[] = columns.map((c, i) => ({
      ...c,
      id: insertColumnMeta(runner, schema, tableId, name, c, i, tableId),
      position: i
    }));
    if (displayColumn !== null) setDisplayColumn(runner, tableId, String(displayColumn));
    runner.all(createTableSql(name, stored));
    const table = reload(runner, name);
    syncTableObjects(runner, table);
    return table;
  });
};

export const updateTable = (
  runner: SqlRunner,
  schema: DataSchema,
  caller: DataCaller,
  name: string,
  patch: unknown
): DataTable => {
  assertDdlAllowed(caller);
  const table = tableNamed(schema, name);
  if (!isPlainObject(patch)) throw new DataError('The change is an object.');
  const allowed = ['name', 'label', 'description', 'displayColumn', 'access', 'customerScoped', 'history', 'source'];
  for (const key of Object.keys(patch)) {
    if (!allowed.includes(key)) {
      throw new DataError(`"${key}" can't be changed here; tables take ${allowed.join(', ')}.`);
    }
  }
  return runner.transaction(() => {
    let current = table.name;
    if (patch.name !== undefined && patch.name !== table.name) {
      const issue = identifierIssue(patch.name, 'table');
      if (issue) throw new DataError(issue);
      if (schema.tables.some(t => t.name === patch.name)) {
        throw new DataError(`There is already a table "${String(patch.name)}".`, 'conflict');
      }
      dropTriggers(runner, table);
      runner.all(`DROP TABLE IF EXISTS ${q(ftsTableName(table))}`);
      runner.all(`ALTER TABLE ${q(table.name)} RENAME TO ${q(patch.name as string)}`);
      runner.all('UPDATE _ganju_tables SET name = ? WHERE id = ?', [patch.name as string, table.id]);
      current = patch.name as string;
    }
    const sets: string[] = [];
    const params: SqlValue[] = [];
    if ('label' in patch) {
      sets.push('label = ?');
      params.push(cleanText(patch.label, DATA_MAX_LABEL, 'label'));
    }
    if ('description' in patch) {
      sets.push('description = ?');
      params.push(cleanText(patch.description, DATA_MAX_DESCRIPTION, 'description'));
    }
    if ('access' in patch) {
      sets.push('access = ?');
      params.push(normaliseAccess(patch.access, table.access));
    }
    if ('customerScoped' in patch) {
      const keepsSource = 'source' in patch ? patch.source !== null && patch.source !== undefined : !!table.source;
      if (patch.customerScoped === true && keepsSource) throw syncedScopedError(table.name);
      sets.push('customer_scoped = ?');
      params.push(flag(patch.customerScoped, 'customerScoped') ? 1 : 0);
    }
    if ('history' in patch) {
      sets.push('history = ?');
      params.push(flag(patch.history, 'history') ? 1 : 0);
    }
    if ('source' in patch) {
      const scoped = 'customerScoped' in patch ? patch.customerScoped === true : table.customerScoped;
      const source = normaliseSource(patch.source, current, table.columns, scoped);
      sets.push('source = ?');
      params.push(source ? JSON.stringify(source) : null);
      // A new file, sheet or key starts over: the last sync was of another.
      if (!sameSource(table.source, source)) sets.push('sync_state = NULL');
    }
    if (sets.length) {
      runner.all(`UPDATE _ganju_tables SET ${sets.join(', ')} WHERE id = ?`, [...params, table.id]);
    }
    if ('displayColumn' in patch) {
      const display = patch.displayColumn === 'id' ? null : patch.displayColumn;
      if (display !== null && !table.columns.some(c => c.name === display)) {
        throw new DataError(`"displayColumn" is one of ${table.name}'s columns.`);
      }
      setDisplayColumn(runner, table.id, display === null ? null : String(display));
    }
    touchTable(runner, table.id);
    const updated = reload(runner, current);
    syncTableObjects(runner, updated, table.name);
    return updated;
  });
};

export const dropTable = (
  runner: SqlRunner,
  schema: DataSchema,
  caller: DataCaller,
  name: string
): { dropped: string } => {
  assertDdlAllowed(caller);
  const table = tableNamed(schema, name);
  const referencedBy = schema.tables.flatMap(other =>
    other.name === table.name
      ? []
      : other.columns
          .filter(c => c.type === 'relation' && c.table === table.name)
          .map(c => `${other.name}.${c.name}`)
  );
  if (referencedBy.length) {
    throw new DataError(
      `${table.name} can't be dropped while ${referencedBy.join(', ')} point${referencedBy.length === 1 ? 's' : ''} at it; drop or change those columns first.`,
      'constraint',
      { referencedBy }
    );
  }
  runner.transaction(() => {
    dropTriggers(runner, table);
    runner.all(`DROP TABLE IF EXISTS ${q(ftsTableName(table))}`);
    runner.all(`DROP TABLE ${q(table.name)}`);
    // Its triggers go with it; a later table of the same name starts with none.
    runner.all('DELETE FROM _ganju_triggers WHERE table_id = ?', [table.id]);
    runner.all('UPDATE _ganju_tables SET display_column_id = NULL WHERE id = ?', [table.id]);
    runner.all('DELETE FROM _ganju_columns WHERE table_id = ?', [table.id]);
    runner.all('DELETE FROM _ganju_tables WHERE id = ?', [table.id]);
  });
  return { dropped: table.name };
};

export const addColumn = (
  runner: SqlRunner,
  schema: DataSchema,
  caller: DataCaller,
  tableName: string,
  input: unknown
): DataTable => {
  assertDdlAllowed(caller);
  const table = tableNamed(schema, tableName);
  if (table.columns.length >= DATA_MAX_COLUMNS) {
    throw new DataError(`A table has up to ${DATA_MAX_COLUMNS} columns.`, 'too_large');
  }
  const column = normaliseColumn(input, schema, table.name);
  if (table.columns.some(c => c.name === column.name)) {
    throw new DataError(`${table.name} already has a column "${column.name}".`, 'conflict');
  }
  if (column.required && (column.default === undefined || column.default === null)) {
    throw new DataError(
      `${table.name}.${column.name} is required, so existing rows need a value: give it a default, or add it optional, fill it in and then make it required.`
    );
  }
  return runner.transaction(() => {
    const position = table.columns.length
      ? Math.max(...table.columns.map(c => c.position)) + 1
      : 0;
    const id = insertColumnMeta(runner, schema, table.id, table.name, column, position, table.id);
    runner.all(
      `ALTER TABLE ${q(table.name)} ADD COLUMN ${columnDefinitionSql({ ...column, id, position })}`
    );
    touchTable(runner, table.id);
    const updated = reload(runner, table.name);
    syncTableObjects(runner, updated);
    return updated;
  });
};

const REBUILD_KEYS = ['type', 'required', 'values', 'min', 'default', 'table', 'onDelete'] as const;

// Whether a column change copies the table. The database object asks before
// running it: a copy has to switch foreign keys off first, at the start of
// its own request.
export const columnChangeNeedsRebuild = (
  schema: DataSchema,
  tableName: string,
  columnName: string,
  patch: unknown
): boolean => {
  const table = schema.tables.find(t => t.name === tableName);
  const column = table?.columns.find(c => c.name === columnName);
  if (!column || !isPlainObject(patch)) return false;
  return REBUILD_KEYS.some(key => {
    if (!(key in patch)) return false;
    const next = patch[key];
    const now = column[key as keyof DataColumn];
    return JSON.stringify(next ?? null) !== JSON.stringify(now ?? null);
  });
};

export const dropColumnNeedsRebuild = (
  schema: DataSchema,
  tableName: string,
  columnName: string
): boolean => {
  const column = schema.tables
    .find(t => t.name === tableName)
    ?.columns.find(c => c.name === columnName);
  return column?.type === 'relation';
};

// A table copy: `columns` are the table's columns as they will be, each
// converted from the column with the same id as it is now. The copy goes into
// `<table>__new`, which then replaces the table. The metadata changes only at
// that swap, so until then the table reads as it was.
interface CopyColumn {
  draft: ColumnDraft;
  id: number;
}

// A copy too large for one request, kept in `_ganju_meta` while the object's
// alarm runs it a step at a time.
interface CopyJob extends DataTableCopy {
  tableId: number;
  columns: CopyColumn[];
  droppedId: number | null;
  afterId: number;
  // Failed attempts at the current step: a step killed for running too long
  // never reaches its catch, so the next one counts it.
  attempts: number;
}

const COPY_KEY = 'table_copy';
const COPY_MAX_ATTEMPTS = 3;

const copyTemp = (table: Pick<DataTable, 'name'>) => `${table.name}__new`;

const COPIED_SYSTEM_COLUMNS = ['created_at', 'updated_at', 'version', 'created_by', 'updated_by', 'participant_id'];

const copyColumns = (table: DataTable, columns: CopyColumn[]): DataColumn[] =>
  columns.map((c, position) => ({ ...c.draft, id: c.id, position }));

// The INSERT … SELECT that copies the rows matching `where` into the copy.
const copyRowsSql = (table: DataTable, columns: CopyColumn[], where = '') => {
  const stored = copyColumns(table, columns);
  const targets = ['id', ...stored.map(c => c.name), ...COPIED_SYSTEM_COLUMNS];
  const sources = [
    't.id',
    ...columns.map((c, i) => {
      const from = table.columns.find(col => col.id === c.id)!;
      return conversionSql(from.type, stored[i], `t.${q(from.name)}`);
    }),
    ...COPIED_SYSTEM_COLUMNS.map(name => `t.${name}`)
  ];
  return `INSERT INTO ${q(copyTemp(table))} (${targets.map(q).join(', ')}) SELECT ${sources.join(', ')} FROM ${q(table.name)} t${where}`;
};

// Any row that wouldn't survive the conversion stops the change before
// anything is written.
const assertRowsConvert = (runner: SqlRunner, table: DataTable, columns: CopyColumn[]) => {
  const rules = (c: ColumnDraft) =>
    JSON.stringify([c.type, c.required, c.values, c.min, c.table]);
  for (const c of columns) {
    const from = table.columns.find(col => col.id === c.id)!;
    if (rules(from) === rules(c.draft)) continue;
    const to: DataColumn = { ...c.draft, id: c.id, position: 0 };
    const src = `t.${q(from.name)}`;
    const converted = conversionSql(from.type, to, src);
    const bad = runner.all(
      `SELECT t.id, ${src} AS value FROM ${q(table.name)} t WHERE ${invalidAfterConversionSql(to, src, converted)} LIMIT 10`
    );
    if (bad.length) {
      throw new DataError(
        `${table.name}.${from.name} can't become ${to.type}${to.required ? ', required' : ''}: ${bad.length === 10 ? 'these rows (and maybe more)' : 'these rows'} don't fit: ${bad
          .map(r => `id ${r.id} = ${JSON.stringify(r.value)}`)
          .join(', ')}. Nothing was changed.`,
        'constraint',
        { rows: bad.map(r => ({ id: r.id, value: r.value })) }
      );
    }
  }
};

// Replaces the table with its full copy and moves the metadata to match. Runs
// inside the caller's transaction, with foreign keys off for the request
// (dropping the table would otherwise cascade into the rows pointing at it);
// a broken relation found after the swap throws, rolling it back.
const swapInCopy = (
  runner: SqlRunner,
  schema: DataSchema,
  table: DataTable,
  columns: CopyColumn[],
  droppedId: number | null
): DataTable => {
  dropTriggers(runner, table);
  runner.all(`DROP TABLE IF EXISTS ${q(ftsTableName(table))}`);
  if (droppedId !== null) {
    const dropped = table.columns.find(c => c.id === droppedId);
    if (dropped && table.displayColumn === dropped.name) setDisplayColumn(runner, table.id, null);
    runner.all('DELETE FROM _ganju_columns WHERE id = ?', [droppedId]);
  }
  columns.forEach((c, position) => {
    updateColumnMeta(runner, schema, table, c.id, c.draft);
    runner.all('UPDATE _ganju_columns SET position = ? WHERE id = ?', [position, c.id]);
  });
  runner.all(`DROP TABLE ${q(table.name)}`);
  runner.all(`ALTER TABLE ${q(copyTemp(table))} RENAME TO ${q(table.name)}`);
  touchTable(runner, table.id);
  const updated = reload(runner, table.name);
  syncTableObjects(runner, updated);
  const checked = [
    updated.name,
    ...schema.tables
      .filter(t => t.name !== updated.name && t.columns.some(c => c.type === 'relation' && c.table === updated.name))
      .map(t => t.name)
  ];
  for (const name of checked) {
    const violations = runner.all(`PRAGMA foreign_key_check(${q(name)})`);
    if (violations.length) {
      throw new DataError(
        `The change would leave ${violations.length} row${violations.length === 1 ? '' : 's'} in ${name} pointing at nothing; nothing was changed.`,
        'constraint'
      );
    }
  }
  return updated;
};

// Copies the table with its columns changed to `columns`; the caller has
// switched foreign keys off for this request. Up to DATA_REBUILD_MAX_ROWS rows
// it is one transaction. A larger table only gets its empty copy here, and
// the job is left for copyTableStep: the table stays as it is until the
// swap, and readTableCopy says how far it got.
const rebuildTable = (
  runner: SqlRunner,
  schema: DataSchema,
  caller: DataCaller,
  table: DataTable,
  columns: CopyColumn[],
  change: { column: string; kind: DataTableCopy['kind'] },
  droppedId: number | null = null
): DataTable => {
  const rows = Number(first(runner, `SELECT count(*) AS n FROM ${q(table.name)}`)?.n ?? 0);
  assertRowsConvert(runner, table, columns);
  const temp = copyTemp(table);
  if (rows <= DATA_REBUILD_MAX_ROWS) {
    return runner.transaction(() => {
      runner.all(`DROP TABLE IF EXISTS ${q(temp)}`);
      runner.all(createTableSql(temp, copyColumns(table, columns)));
      runner.all(copyRowsSql(table, columns));
      return swapInCopy(runner, schema, table, columns, droppedId);
    });
  }
  return runner.transaction(() => {
    runner.all(`DROP TABLE IF EXISTS ${q(temp)}`);
    runner.all(createTableSql(temp, copyColumns(table, columns)));
    const job: CopyJob = {
      table: table.name,
      column: change.column,
      kind: change.kind,
      rows,
      copied: 0,
      startedAt: new Date().toISOString(),
      actor: caller.actor,
      status: 'running',
      error: null,
      tableId: table.id,
      columns,
      droppedId,
      afterId: 0,
      attempts: 0
    };
    setMeta(runner, COPY_KEY, JSON.stringify(job));
    return table;
  });
};

const readCopyJob = (runner: SqlRunner): CopyJob | null => {
  const raw = getMeta(runner, COPY_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as CopyJob;
  } catch {
    return null;
  }
};

// The background table copy, running or failed, if there is one.
export const readTableCopy = (runner: SqlRunner): DataTableCopy | null => {
  const job = readCopyJob(runner);
  if (!job) return null;
  return {
    table: job.table,
    column: job.column,
    kind: job.kind,
    rows: job.rows,
    copied: job.copied,
    startedAt: job.startedAt,
    actor: job.actor,
    status: job.status,
    error: job.error
  };
};

// Whether a write would change rows of the table being copied, which the
// copy would then miss: an insert, update or delete on it, or a delete in a
// table it points at with cascade or set null, directly or through a chain of
// cascades. Only those wait for the copy. Every other write goes on: row ids
// survive the copy, so a relation pointing into the table stays valid.
export const writeReachesCopy = (
  schema: DataSchema,
  copy: Pick<DataTableCopy, 'table'>,
  rawArgs: unknown
): boolean => {
  const reaching = new Set([copy.table]);
  const queue = [copy.table];
  while (queue.length) {
    const name = queue.shift()!;
    const table = schema.tables.find(t => t.name === name);
    for (const column of table?.columns ?? []) {
      if (column.type !== 'relation' || !column.table) continue;
      const onDelete = column.onDelete ?? 'restrict';
      // A cleared relation changes the copied table's own rows only.
      const reaches =
        onDelete === 'cascade' || (onDelete === 'set_null' && name === copy.table);
      if (reaches && !reaching.has(column.table)) {
        reaching.add(column.table);
        queue.push(column.table);
      }
    }
  }
  let operations: unknown;
  try {
    operations = tidyArgs(rawArgs).operations;
  } catch {
    return false;
  }
  if (!Array.isArray(operations)) return false;
  return operations.some(
    op =>
      isPlainObject(op) &&
      (op.table === copy.table || (op.op === 'delete' && reaching.has(String(op.table))))
  );
};

// Forgets a failed copy once the owner has seen it, or a new change starts.
export const clearFailedTableCopy = (runner: SqlRunner): void => {
  if (readCopyJob(runner)?.status === 'failed') setMeta(runner, COPY_KEY, null);
};

// One step of the background copy: DATA_COPY_STEP_ROWS rows, or the swap
// once every row is across. Foreign keys are off for the request, as for
// the inline copy. A step that fails ends the job: the copy is dropped, the
// table is left as it was, and readTableCopy carries the reason.
export const copyTableStep = (
  runner: SqlRunner,
  schema: DataSchema
): 'more' | 'done' | 'failed' | 'idle' => {
  const job = readCopyJob(runner);
  if (!job || job.status !== 'running') return 'idle';
  const fail = (message: string) => {
    runner.transaction(() => {
      runner.all(`DROP TABLE IF EXISTS ${q(copyTemp({ name: job.table }))}`);
      setMeta(
        runner,
        COPY_KEY,
        JSON.stringify({ ...job, status: 'failed', error: message })
      );
    });
    return 'failed' as const;
  };
  const table = schema.tables.find(t => t.id === job.tableId);
  if (!table) return fail(`${job.table} is gone.`);
  if (job.attempts >= COPY_MAX_ATTEMPTS) {
    return fail(`Copying ${table.name} stopped ${job.attempts} times at the same point. Nothing was changed.`);
  }
  setMeta(runner, COPY_KEY, JSON.stringify({ ...job, attempts: job.attempts + 1 }));
  try {
    const next = first(
      runner,
      `SELECT max(id) AS upper, count(*) AS n FROM (SELECT id FROM ${q(table.name)} WHERE id > ? ORDER BY id LIMIT ?)`,
      [job.afterId, DATA_COPY_STEP_ROWS]
    );
    const n = Number(next?.n ?? 0);
    if (n === 0) {
      runner.transaction(() => {
        swapInCopy(runner, schema, table, job.columns, job.droppedId);
        setMeta(runner, COPY_KEY, null);
      });
      return 'done';
    }
    const upper = Number(next!.upper);
    runner.transaction(() => {
      runner.all(copyRowsSql(table, job.columns, ' WHERE t.id > ? AND t.id <= ?'), [
        job.afterId,
        upper
      ]);
      setMeta(
        runner,
        COPY_KEY,
        JSON.stringify({ ...job, afterId: upper, copied: job.copied + n, attempts: 0 })
      );
    });
    return 'more';
  } catch (error) {
    return fail(translateSqliteError(schema, table, error).message);
  }
};

// Triggers name columns in their conditions and texts, checked only when
// saved: a column one of them uses can't be dropped under it.
const assertNoTriggerUses = (runner: SqlRunner, table: DataTable, column: string) => {
  const triggers = triggersUsingColumn(runner, table.id, column);
  if (triggers.length === 0) return;
  throw new DataError(
    triggers.length === 1
      ? `${table.name}.${column} can't be dropped while the trigger ${triggers[0]} uses it; change or delete that trigger first.`
      : `${table.name}.${column} can't be dropped while the triggers ${triggers.join(', ')} use it; change or delete those triggers first.`,
    'constraint',
    { triggers }
  );
};

export const updateColumn = (
  runner: SqlRunner,
  schema: DataSchema,
  caller: DataCaller,
  tableName: string,
  columnName: string,
  patch: unknown
): DataTable => {
  assertDdlAllowed(caller);
  const table = tableNamed(schema, tableName);
  const column = columnNamed(table, columnName);
  if (!isPlainObject(patch)) throw new DataError('The change is an object.');
  const merged = { ...toTableInput(table).columns.find(c => c.name === column.name)!, ...patch };
  for (const key of Object.keys(merged)) {
    if ((merged as Record<string, unknown>)[key] === null) delete (merged as Record<string, unknown>)[key];
  }
  if (merged.type !== 'enum') delete merged.values;
  if (merged.type !== 'relation') {
    delete merged.table;
    delete merged.onDelete;
  }
  if (!NUMERIC_TYPES.has(merged.type as DataColumnType)) delete merged.min;
  const draft = normaliseColumn(merged, schema, table.name);
  if (draft.name !== column.name && table.columns.some(c => c.name === draft.name)) {
    throw new DataError(`${table.name} already has a column "${draft.name}".`, 'conflict');
  }
  // A time trigger counts from a date or datetime; anything else has no time.
  if (draft.type !== 'date' && draft.type !== 'datetime') {
    const timed = timeTriggersCountingFrom(runner, table.id, column.name);
    if (timed.length) {
      throw new DataError(
        `${table.name}.${column.name} stays a date or datetime while time triggers count from it (${timed.join(', ')}); change or delete them first.`,
        'constraint',
        { triggers: timed }
      );
    }
  }
  const isSyncKey = table.source?.key === column.name;
  if (isSyncKey && !draft.unique) {
    throw new DataError(
      `${table.name}.${column.name} is the key the sheet sync matches rows by, so it stays unique.`,
      'constraint'
    );
  }

  if (columnChangeNeedsRebuild(schema, table.name, column.name, patch)) {
    if (isSyncKey && draft.name !== column.name) {
      throw new DataError(
        `${table.name}.${column.name} is the sheet sync's key: rename it on its own, then make the other changes.`,
        'constraint'
      );
    }
    // A rename renames the column in its triggers too; a copy can't, so the
    // two go one after the other.
    const triggers = draft.name !== column.name ? triggersUsingColumn(runner, table.id, column.name) : [];
    if (triggers.length) {
      throw new DataError(
        `${table.name}.${column.name} is used by triggers (${triggers.join(', ')}): rename it on its own, then make the other changes.`,
        'constraint',
        { triggers }
      );
    }
    return rebuildTable(
      runner,
      schema,
      caller,
      table,
      table.columns.map(c => ({ draft: c.id === column.id ? draft : c, id: c.id })),
      { column: column.name, kind: 'change' }
    );
  }

  return runner.transaction(() => {
    if (draft.name !== column.name) {
      dropTriggers(runner, table);
      runner.all(`DROP TABLE IF EXISTS ${q(ftsTableName(table))}`);
      runner.all(
        `ALTER TABLE ${q(table.name)} RENAME COLUMN ${q(column.name)} TO ${q(draft.name)}`
      );
      renameColumnInTriggers(runner, table.id, column.name, draft.name);
      if (isSyncKey && table.source) {
        runner.all('UPDATE _ganju_tables SET source = ? WHERE id = ?', [
          JSON.stringify({ ...table.source, key: draft.name }),
          table.id
        ]);
      }
    }
    updateColumnMeta(runner, schema, table, column.id, draft);
    touchTable(runner, table.id);
    const updated = reload(runner, table.name);
    syncTableObjects(runner, updated);
    return updated;
  });
};

export const dropColumn = (
  runner: SqlRunner,
  schema: DataSchema,
  caller: DataCaller,
  tableName: string,
  columnName: string
): DataTable => {
  assertDdlAllowed(caller);
  const table = tableNamed(schema, tableName);
  const column = columnNamed(table, columnName);
  if (table.columns.length === 1) {
    throw new DataError(`${table.name} needs at least one column; drop the table instead.`);
  }
  assertNoTriggerUses(runner, table, column.name);
  if (table.source?.key === column.name) {
    throw new DataError(
      `${table.name}.${column.name} is the key the sheet sync matches rows by; stop syncing the table, or pick another key, first.`,
      'constraint'
    );
  }
  if (dropColumnNeedsRebuild(schema, table.name, column.name)) {
    return rebuildTable(
      runner,
      schema,
      caller,
      table,
      table.columns.filter(c => c.id !== column.id).map(c => ({ draft: c, id: c.id })),
      { column: column.name, kind: 'drop' },
      column.id
    );
  }

  return runner.transaction(() => {
    dropTriggers(runner, table);
    runner.all(`DROP TABLE IF EXISTS ${q(ftsTableName(table))}`);
    for (const index of tableObjects(runner, 'index', table.name)) {
      if (index.name.endsWith(`_${column.id}`) && (index.name.startsWith('ix_') || index.name.startsWith('ux_'))) {
        runner.all(`DROP INDEX IF EXISTS ${q(index.name)}`);
      }
    }
    runner.all(`ALTER TABLE ${q(table.name)} DROP COLUMN ${q(column.name)}`);
    if (table.displayColumn === column.name) setDisplayColumn(runner, table.id, null);
    runner.all('DELETE FROM _ganju_columns WHERE id = ?', [column.id]);
    touchTable(runner, table.id);
    const updated = reload(runner, table.name);
    syncTableObjects(runner, updated);
    return updated;
  });
};

// Export

// A table's rows as stored, every column included, from after `afterId`,
// one at a time: an export stops reading once it has a step's worth.
export const exportRows = (
  runner: SqlRunner,
  table: DataTable,
  afterId: number
): Iterable<SqlRow> =>
  runner.iterate(`SELECT * FROM ${q(table.name)} WHERE id > ? ORDER BY id`, [
    afterId
  ]);
