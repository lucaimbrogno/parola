alter table user_preferences
  add column if not exists max_interval_days integer not null default 90;
