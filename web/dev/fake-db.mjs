const UNIQUE_KEYS = {
  profiles: [["owner_id"]],
  review_sessions: [["id"]],
  session_messages: [["id"]],
  daily_cards: [
    ["id"],
    ["owner_id", "local_date"],
  ],
  learning_activities: [
    ["id"],
    ["owner_id", "external_key"],
  ],
  knowledge_nodes: [
    ["id"],
    ["owner_id", "kind", "normalized_name"],
  ],
  activity_knowledge: [["activity_id", "node_id"]],
  knowledge_relations: [["id"], ["activity_id", "source_id", "target_id", "relation_type"]],
  demo_seeds: [["owner_id"]],
  usage_events: [["id"]],
};

const FOREIGN_KEYS = {
  session_messages: [["session_id", "review_sessions", true]],
  daily_cards: [["source_session_id", "review_sessions", false]],
  learning_activities: [["card_id", "daily_cards", false]],
  activity_knowledge: [
    ["activity_id", "learning_activities", true],
    ["node_id", "knowledge_nodes", true],
  ],
  knowledge_relations: [
    ["activity_id", "learning_activities", true],
    ["source_id", "knowledge_nodes", true],
    ["target_id", "knowledge_nodes", true],
  ],
};

function keyOf(keys, row) {
  return keys.map((key) => String(row[key] ?? "\u0000")).join("\u0001");
}

function clone(row) {
  return JSON.parse(JSON.stringify(row));
}

function dbError(message, status = 500) {
  return { message, status };
}

export class FakeDatabase {
  constructor() {
    this.tables = new Map();
    for (const name of Object.keys({
      ...UNIQUE_KEYS,
      ...FOREIGN_KEYS,
    })) {
      this.tables.set(name, []);
    }
  }

  from(name) {
    if (!this.tables.has(name)) this.tables.set(name, []);
    return new Query(this, name);
  }

  rows(name) {
    return this.tables.get(name) ?? [];
  }

  count(name) {
    return this.rows(name).length;
  }

  ownerRows(name, ownerId) {
    return this.rows(name).filter((row) => row.owner_id === ownerId);
  }

  insertRows(name, values) {
    const rows = this.rows(name);
    const incoming = (Array.isArray(values) ? values : [values]).map(clone);
    const accepted = [];

    for (const row of incoming) {
      for (const [column, table, required] of FOREIGN_KEYS[name] ?? []) {
        const value = row[column];
        if (value === null || value === undefined) {
          if (required) return { error: dbError(`null value in column "${column}"`, 422) };
          continue;
        }
        if (!this.rows(table).some((target) => target.id === value)) {
          return { error: dbError(`foreign key ${column} not found`, 409) };
        }
      }

      for (const keys of UNIQUE_KEYS[name] ?? []) {
        if (keys.some((key) => row[key] === null || row[key] === undefined)) continue;
        const signature = keyOf(keys, row);
        if (rows.some((existing) => keyOf(keys, existing) === signature)) {
          return { error: dbError(`duplicate key on ${name}`, 409) };
        }
      }

      rows.push(row);
      accepted.push(clone(row));
    }

    return { data: accepted };
  }

  deleteRows(name, predicate) {
    const rows = this.rows(name);
    const removed = rows.filter(predicate);
    if (removed.length) {
      const removedIds = new Set(removed.map((row) => row.id).filter(Boolean));
      for (const [childTable, keys] of Object.entries(FOREIGN_KEYS)) {
        for (const [column, target, required] of keys) {
          if (target !== name) continue;
          const blocked = this.rows(childTable).find(
            (row) =>
              removedIds.has(row[column]) &&
              (required || row[column] !== null) &&
              !removed.includes(row),
          );
          if (blocked) {
            return { error: dbError(`${childTable}.${column} still references ${name}`, 409) };
          }
        }
      }
      this.tables.set(
        name,
        rows.filter((row) => !removed.includes(row)),
      );
    }
    return { data: removed.map(clone) };
  }
}

class Query {
  constructor(db, table) {
    this.db = db;
    this.table = table;
    this.action = "select";
    this.filters = [];
    this.orders = [];
    this.limitCount = null;
    this.columns = "*";
    this.payload = null;
    this.returning = false;
  }

  select(columns = "*") {
    this.columns = columns;
    this.returning = true;
    return this;
  }

  insert(values) {
    this.action = "insert";
    this.payload = values;
    return this;
  }

  update(values) {
    this.action = "update";
    this.payload = values;
    return this;
  }

  delete() {
    this.action = "delete";
    return this;
  }

  eq(column, value) {
    this.filters.push((row) => row[column] === value);
    return this;
  }

  in(column, values) {
    const accepted = new Set(values);
    this.filters.push((row) => accepted.has(row[column]));
    return this;
  }

  gte(column, value) {
    this.filters.push((row) => row[column] >= value);
    return this;
  }

  lte(column, value) {
    this.filters.push((row) => row[column] <= value);
    return this;
  }

  order(column, options = {}) {
    this.orders.push({ column, ascending: options.ascending !== false });
    return this;
  }

  limit(count) {
    this.limitCount = count;
    return this;
  }

  project(rows) {
    if (this.columns === "*") return rows.map(clone);
    const columns = this.columns
      .split(",")
      .map((column) => column.trim())
      .filter(Boolean);
    return rows.map((row) =>
      Object.fromEntries(columns.map((column) => [column, clone(row[column])])),
    );
  }

  selected(rows) {
    return this.returning ? { data: this.project(rows), error: null } : { data: null, error: null };
  }

  execute() {
    if (this.action === "insert") {
      const result = this.db.insertRows(this.table, this.payload);
      if (result.error) return result;
      return this.returning ? { data: this.project(result.data), error: null } : { data: null, error: null };
    }

    let rows = this.db.rows(this.table).filter((row) =>
      this.filters.every((filter) => filter(row)),
    );

    if (this.action === "delete") {
      const result = this.db.deleteRows(this.table, (row) => rows.includes(row));
      if (result.error) return result;
      return this.selected(result.data);
    }

    if (this.action === "update") {
      for (const row of rows) Object.assign(row, clone(this.payload));
      return this.selected(rows);
    }

    for (const { column, ascending } of [...this.orders].reverse()) {
      rows = [...rows].sort((left, right) => {
        const a = left[column];
        const b = right[column];
        const compared = a === b ? 0 : a > b ? 1 : -1;
        return ascending ? compared : -compared;
      });
    }
    if (this.limitCount !== null) rows = rows.slice(0, this.limitCount);
    return this.selected(rows);
  }

  then(resolve, reject) {
    return Promise.resolve()
      .then(() => this.execute())
      .then(resolve, reject);
  }
}