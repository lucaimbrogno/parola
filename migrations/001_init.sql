create table if not exists user_preferences (
  user_id text primary key,
  selected_levels jsonb not null default '["A1","A2"]'::jsonb,
  direction text not null default 'en-it',
  session_size integer not null default 20,
  auto_audio boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists word_lists (
  id text primary key,
  user_id text not null,
  name text not null,
  description text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists custom_words (
  id text primary key,
  list_id text not null references word_lists(id) on delete cascade,
  user_id text not null,
  word text not null,
  translation text not null,
  pos text not null default 'other',
  gender text,
  example_it text not null default '',
  example_en text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists card_progress (
  user_id text not null,
  card_key text not null,
  source text not null default 'wordbank',
  cefr_level text,
  reps integer not null default 0,
  lapses integer not null default 0,
  streak integer not null default 0,
  ease double precision not null default 2.5,
  interval_days double precision not null default 0,
  stability_days double precision not null default 0.5,
  last_rating integer not null default 0,
  problem_score double precision not null default 0,
  due_at timestamptz not null default now(),
  last_reviewed_at timestamptz not null default now(),
  primary key (user_id, card_key)
);

create table if not exists review_logs (
  id text primary key,
  user_id text not null,
  card_key text not null,
  rating integer not null check (rating between 1 and 5),
  direction text not null default 'en-it',
  mode text not null default 'srs',
  reviewed_at timestamptz not null default now()
);

create table if not exists excluded_words (
  user_id text not null,
  card_key text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, card_key)
);

create index if not exists idx_word_lists_user on word_lists(user_id);
create index if not exists idx_custom_words_list on custom_words(list_id);
create index if not exists idx_custom_words_user on custom_words(user_id);
create index if not exists idx_card_progress_user_due on card_progress(user_id, due_at);
create index if not exists idx_card_progress_user_problem on card_progress(user_id, problem_score desc);
create index if not exists idx_review_logs_user_date on review_logs(user_id, reviewed_at desc);
