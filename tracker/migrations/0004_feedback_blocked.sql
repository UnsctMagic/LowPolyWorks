-- How many problem reports the private message rules have dropped. Only the number is kept, never the text.
ALTER TABLE feedback_settings ADD COLUMN blocked INTEGER NOT NULL DEFAULT 0;
