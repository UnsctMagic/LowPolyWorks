-- Cover the three low-volume event kinds that the Activity report reads by pathname.
CREATE INDEX events_special_by_kind_date ON events (kind, date, pathname, recorded_at)
WHERE kind IN ('shredder','update','tutorial');
