create table if not exists reports (
  id integer primary key autoincrement,
  at text not null default (datetime('now')),
  kind text not null,
  page text not null,
  text text not null
);
create index if not exists reports_at on reports (at);
