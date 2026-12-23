CREATE TABLE users (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
 role TEXT NOT NULL CHECK(role IN ('admin','member')), active INTEGER NOT NULL DEFAULT 1,
 must_change INTEGER NOT NULL DEFAULT 1, password TEXT NOT NULL, last_seen INTEGER
);
CREATE UNIQUE INDEX unique_admin ON users(role) WHERE role='admin';
CREATE TABLE sessions (
 token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires INTEGER NOT NULL, seen INTEGER NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id, seen);
CREATE TABLE attempts (key TEXT PRIMARY KEY, window INTEGER NOT NULL, count INTEGER NOT NULL);
CREATE TABLE access_log (
 id INTEGER PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), action TEXT NOT NULL,
 at INTEGER NOT NULL, detail TEXT
);
CREATE TABLE orders (
 id TEXT PRIMARY KEY, code TEXT NOT NULL, title TEXT NOT NULL, due TEXT,
 owner TEXT REFERENCES users(id), status TEXT NOT NULL CHECK(status IN ('new','active','blocked','done','cancelled')),
 progress INTEGER CHECK(progress BETWEEN 0 AND 100), blockers TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '',
 stage TEXT NOT NULL DEFAULT '', source_person TEXT NOT NULL DEFAULT '', unit TEXT NOT NULL DEFAULT '',
 kind TEXT NOT NULL DEFAULT '', plan_year TEXT NOT NULL DEFAULT '', part TEXT NOT NULL DEFAULT '',
 plan_code TEXT NOT NULL DEFAULT '', request_code TEXT NOT NULL DEFAULT '', contract TEXT NOT NULL DEFAULT '',
 supplier TEXT NOT NULL DEFAULT '', details TEXT NOT NULL DEFAULT '{}',
 created INTEGER NOT NULL, updated INTEGER NOT NULL, actor TEXT NOT NULL REFERENCES users(id),
 version INTEGER NOT NULL DEFAULT 1, marker TEXT, event TEXT NOT NULL,
 CHECK(status <> 'done' OR (progress IS NOT NULL AND progress=100))
);
CREATE INDEX orders_owner ON orders(owner,updated);
CREATE INDEX orders_code ON orders(code);
CREATE TABLE history (
 order_id TEXT NOT NULL REFERENCES orders(id), version INTEGER NOT NULL, at INTEGER NOT NULL,
 actor TEXT NOT NULL REFERENCES users(id), event TEXT NOT NULL, snapshot TEXT NOT NULL,
 PRIMARY KEY(order_id,version)
);
CREATE INDEX history_date ON history(at,order_id);
CREATE TRIGGER order_insert AFTER INSERT ON orders BEGIN
 INSERT INTO history VALUES (NEW.id,NEW.version,NEW.updated,NEW.actor,NEW.event,json_object('id',NEW.id,'code',NEW.code,'title',NEW.title,'due',NEW.due,'owner',NEW.owner,'status',NEW.status,'progress',NEW.progress,'blockers',NEW.blockers,'note',NEW.note,'stage',NEW.stage,'source_person',NEW.source_person,'unit',NEW.unit,'kind',NEW.kind,'plan_year',NEW.plan_year,'part',NEW.part,'plan_code',NEW.plan_code,'request_code',NEW.request_code,'contract',NEW.contract,'supplier',NEW.supplier,'details',NEW.details,'created',NEW.created,'updated',NEW.updated,'actor',NEW.actor,'version',NEW.version));
END;
CREATE TRIGGER order_update AFTER UPDATE ON orders BEGIN
 INSERT INTO history VALUES (NEW.id,NEW.version,NEW.updated,NEW.actor,NEW.event,json_object('id',NEW.id,'code',NEW.code,'title',NEW.title,'due',NEW.due,'owner',NEW.owner,'status',NEW.status,'progress',NEW.progress,'blockers',NEW.blockers,'note',NEW.note,'stage',NEW.stage,'source_person',NEW.source_person,'unit',NEW.unit,'kind',NEW.kind,'plan_year',NEW.plan_year,'part',NEW.part,'plan_code',NEW.plan_code,'request_code',NEW.request_code,'contract',NEW.contract,'supplier',NEW.supplier,'details',NEW.details,'created',NEW.created,'updated',NEW.updated,'actor',NEW.actor,'version',NEW.version));
END;
CREATE TABLE imports (
 id TEXT PRIMARY KEY, actor TEXT NOT NULL REFERENCES users(id), created INTEGER NOT NULL,
 mode TEXT NOT NULL CHECK(mode IN ('insert','update')), label TEXT NOT NULL,
 expected_count INTEGER NOT NULL CHECK(expected_count BETWEEN 1 AND 5000)
);
CREATE TABLE import_rows (
 import_id TEXT NOT NULL REFERENCES imports(id), line INTEGER NOT NULL, order_id TEXT NOT NULL,
 data TEXT NOT NULL, expected INTEGER, diff TEXT NOT NULL DEFAULT '',
 state TEXT NOT NULL CHECK(state IN ('ready','applied','skipped','error','conflict')),
 message TEXT NOT NULL DEFAULT '', PRIMARY KEY(import_id,line)
);
CREATE INDEX import_order ON import_rows(import_id,order_id);
CREATE TABLE report_versions (
 week TEXT NOT NULL, version INTEGER NOT NULL, at INTEGER NOT NULL, actor TEXT NOT NULL REFERENCES users(id),
 reason TEXT NOT NULL DEFAULT '', since INTEGER, PRIMARY KEY(week,version)
);
CREATE TABLE report_rows (
 week TEXT NOT NULL, version INTEGER NOT NULL, order_id TEXT NOT NULL,
 snapshot TEXT NOT NULL, flags TEXT NOT NULL,
 PRIMARY KEY(week,version,order_id),
 FOREIGN KEY(week,version) REFERENCES report_versions(week,version)
);
