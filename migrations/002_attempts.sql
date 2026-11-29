create table exam_creates (
  id text primary key,
  ip_hash text not null,
  created_at timestamptz not null default now()
);

create index exam_creates_ip_idx on exam_creates (ip_hash, created_at desc);

create table code_attempts (
  exam_id text not null references exams (id) on delete cascade,
  ip_hash text not null,
  fails integer not null,
  lock_until timestamptz,
  primary key (exam_id, ip_hash)
);
