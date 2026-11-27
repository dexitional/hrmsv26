-- Admin sessions are signed tokens; each carries the account's session_version
-- from when it was issued. Bumping the version (password change or reset,
-- "Sign out everywhere") ends every session issued before it.
ALTER TABLE hrms_users ADD COLUMN session_version INT UNSIGNED NOT NULL DEFAULT 0;
