import type { Pool, PoolClient } from "pg";
import {
  MAX_BOARD_NAME_LENGTH,
  MAX_MONITOR_GROUP_NAME_LENGTH,
  MAX_MONITOR_HOST_LENGTH,
  MAX_MONITOR_NAME_LENGTH,
  MAX_MONITOR_URL_LENGTH,
  MAX_PROBE_ERROR_MESSAGE_LENGTH,
  MAX_USERNAME_LENGTH
} from "./limits.js";

type Queryable = Pool | PoolClient;

export async function ensurePostgresSchema(client: Queryable): Promise<void> {
  await client.query(`
    CREATE TABLE IF NOT EXISTS monitors (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL DEFAULT 'http',
      name TEXT NOT NULL,
      normalized_name TEXT NOT NULL UNIQUE,
      group_name TEXT NOT NULL,
      enabled BOOLEAN NOT NULL DEFAULT TRUE,
      url TEXT NOT NULL,
      host TEXT,
      port INTEGER,
      method TEXT NOT NULL,
      follow_redirects BOOLEAN NOT NULL DEFAULT FALSE,
      latency_warning_threshold_ms INTEGER,
      interval_seconds INTEGER NOT NULL,
      timeout_ms INTEGER NOT NULL,
      headers_json TEXT,
      body TEXT,
      expected_status_codes_json TEXT NOT NULL,
      response_assertions_json TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS probe_results (
      id TEXT PRIMARY KEY,
      monitor_id TEXT NOT NULL REFERENCES monitors(id) ON DELETE CASCADE,
      started_at TIMESTAMPTZ NOT NULL,
      duration_ms INTEGER NOT NULL,
      status TEXT NOT NULL,
      status_code INTEGER,
      error_message TEXT,
      assertion_results_json TEXT
    );

    CREATE TABLE IF NOT EXISTS boards (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      display_order INTEGER,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS board_items (
      id TEXT PRIMARY KEY,
      board_id TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
      source_json TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS board_probe_results (
      id TEXT PRIMARY KEY,
      board_item_id TEXT NOT NULL REFERENCES board_items(id) ON DELETE CASCADE,
      started_at TIMESTAMPTZ NOT NULL,
      duration_ms INTEGER NOT NULL,
      status TEXT NOT NULL,
      status_code INTEGER,
      error_message TEXT,
      assertion_results_json TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL,
      normalized_username TEXT NOT NULL UNIQUE,
      password TEXT NOT NULL,
      role TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TIMESTAMPTZ NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
      last_seen_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      username TEXT,
      action TEXT NOT NULL,
      target TEXT,
      outcome TEXT NOT NULL,
      ip_address TEXT,
      details_json TEXT,
      created_at TIMESTAMPTZ NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS api_console_history (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      request_json TEXT NOT NULL,
      response_json TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
  `);

  await client.query(`
    ALTER TABLE monitors ADD COLUMN IF NOT EXISTS enabled BOOLEAN NOT NULL DEFAULT TRUE;
  `);

  await client.query(`
    CREATE INDEX IF NOT EXISTS probe_results_monitor_started_at_idx
      ON probe_results (monitor_id, started_at DESC, id DESC);

    CREATE INDEX IF NOT EXISTS board_probe_results_board_item_started_at_idx
      ON board_probe_results (board_item_id, started_at DESC, id DESC);
  `);

  await client.query(`
    ALTER TABLE monitors ADD COLUMN IF NOT EXISTS follow_redirects BOOLEAN NOT NULL DEFAULT FALSE;
  `);

  await client.query(`
    ALTER TABLE monitors ADD COLUMN IF NOT EXISTS latency_warning_threshold_ms INTEGER;
  `);

  await client.query(`
    ALTER TABLE boards ADD COLUMN IF NOT EXISTS display_order INTEGER;
  `);


  await client.query(`
    ALTER TABLE monitors DROP CONSTRAINT IF EXISTS monitors_name_length_check;
    ALTER TABLE monitors DROP CONSTRAINT IF EXISTS monitors_normalized_name_length_check;
    ALTER TABLE monitors DROP CONSTRAINT IF EXISTS monitors_group_name_length_check;
    ALTER TABLE monitors DROP CONSTRAINT IF EXISTS monitors_url_length_check;
    ALTER TABLE monitors DROP CONSTRAINT IF EXISTS monitors_host_length_check;
    ALTER TABLE probe_results DROP CONSTRAINT IF EXISTS probe_results_error_message_length_check;
    ALTER TABLE boards DROP CONSTRAINT IF EXISTS boards_name_length_check;
    ALTER TABLE board_probe_results DROP CONSTRAINT IF EXISTS board_probe_results_error_message_length_check;
    ALTER TABLE users DROP CONSTRAINT IF EXISTS users_username_length_check;
    ALTER TABLE users DROP CONSTRAINT IF EXISTS users_normalized_username_length_check;

    ALTER TABLE monitors
      ADD CONSTRAINT monitors_name_length_check CHECK (char_length(name) <= ${MAX_MONITOR_NAME_LENGTH}),
      ADD CONSTRAINT monitors_normalized_name_length_check CHECK (char_length(normalized_name) <= ${MAX_MONITOR_NAME_LENGTH}),
      ADD CONSTRAINT monitors_group_name_length_check CHECK (char_length(group_name) <= ${MAX_MONITOR_GROUP_NAME_LENGTH}),
      ADD CONSTRAINT monitors_url_length_check CHECK (char_length(url) <= ${MAX_MONITOR_URL_LENGTH}),
      ADD CONSTRAINT monitors_host_length_check CHECK (host IS NULL OR char_length(host) <= ${MAX_MONITOR_HOST_LENGTH});

    ALTER TABLE probe_results
      ADD CONSTRAINT probe_results_error_message_length_check CHECK (
        error_message IS NULL OR char_length(error_message) <= ${MAX_PROBE_ERROR_MESSAGE_LENGTH}
      );

    ALTER TABLE boards
      ADD CONSTRAINT boards_name_length_check CHECK (char_length(name) <= ${MAX_BOARD_NAME_LENGTH});

    ALTER TABLE board_probe_results
      ADD CONSTRAINT board_probe_results_error_message_length_check CHECK (
        error_message IS NULL OR char_length(error_message) <= ${MAX_PROBE_ERROR_MESSAGE_LENGTH}
      );

    ALTER TABLE users
      ADD CONSTRAINT users_username_length_check CHECK (char_length(username) <= ${MAX_USERNAME_LENGTH}),
      ADD CONSTRAINT users_normalized_username_length_check CHECK (char_length(normalized_username) <= ${MAX_USERNAME_LENGTH});
  `);
}
