-- Job-alert emails already handled by the mail intake (so a restart never imports one twice).
CREATE TABLE mail_seen (
  message_id VARCHAR(255) PRIMARY KEY,
  job_id INT UNSIGNED NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
