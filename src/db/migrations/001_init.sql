-- Phase 1 foundation schema. All money in USD. All timestamps UTC.

CREATE TABLE platforms (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(32) NOT NULL UNIQUE,
  name VARCHAR(100) NOT NULL,
  base_url VARCHAR(255) NULL,
  -- When TRUE, the Sales agent must flag AI-assisted work in proposals.
  ai_disclosure_required BOOLEAN NOT NULL DEFAULT FALSE,
  disclosure_note TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE profile (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  full_name VARCHAR(150) NOT NULL,
  headline VARCHAR(255) NULL,
  summary TEXT NULL,
  skills JSON NULL,
  services JSON NULL,
  links JSON NULL,
  languages JSON NULL,
  hourly_rate_usd DECIMAL(10,2) NULL,
  cv_text MEDIUMTEXT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE agents (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(32) NOT NULL UNIQUE,
  name VARCHAR(60) NOT NULL,
  role VARCHAR(100) NOT NULL,
  personality TEXT NULL,
  avatar_key VARCHAR(60) NULL,
  model_tier ENUM('light','smart') NOT NULL DEFAULT 'light',
  status ENUM('idle','working','waiting','offline') NOT NULL DEFAULT 'idle',
  current_job_id INT UNSIGNED NULL,
  current_activity VARCHAR(255) NULL,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  status_changed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE jobs (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  platform_id INT UNSIGNED NULL,
  source ENUM('manual','email','api') NOT NULL DEFAULT 'manual',
  external_url VARCHAR(500) NULL,
  title VARCHAR(255) NOT NULL,
  description MEDIUMTEXT NULL,
  raw_text MEDIUMTEXT NULL,
  client_name VARCHAR(150) NULL,
  client_country VARCHAR(80) NULL,
  budget_type ENUM('fixed','hourly','unknown') NOT NULL DEFAULT 'unknown',
  budget_min DECIMAL(12,2) NULL,
  budget_max DECIMAL(12,2) NULL,
  currency CHAR(3) NOT NULL DEFAULT 'USD',
  -- What the job actually paid / will pay, in USD, once known.
  agreed_price_usd DECIMAL(12,2) NULL,
  language VARCHAR(10) NULL,
  skills JSON NULL,
  status ENUM('new','parsed','scored','awaiting_approval','ready_to_send','submitted',
              'won','lost','in_progress','delivered','archived') NOT NULL DEFAULT 'new',
  fit_score TINYINT UNSIGNED NULL,
  fit_reason TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_jobs_status (status),
  KEY idx_jobs_created (created_at),
  CONSTRAINT fk_jobs_platform FOREIGN KEY (platform_id) REFERENCES platforms(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE agents
  ADD CONSTRAINT fk_agents_job FOREIGN KEY (current_job_id) REFERENCES jobs(id) ON DELETE SET NULL;

CREATE TABLE proposals (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  job_id INT UNSIGNED NOT NULL,
  version INT UNSIGNED NOT NULL DEFAULT 1,
  content MEDIUMTEXT NOT NULL,
  language VARCHAR(10) NULL,
  price_usd DECIMAL(12,2) NULL,
  estimated_days INT UNSIGNED NULL,
  ai_disclosure_needed BOOLEAN NOT NULL DEFAULT FALSE,
  ai_disclosure_text TEXT NULL,
  -- sent_manually = the owner pasted & sent it on the platform himself.
  status ENUM('draft','awaiting_approval','approved','rejected','sent_manually') NOT NULL DEFAULT 'draft',
  created_by_agent_id INT UNSIGNED NULL,
  approved_at TIMESTAMP NULL,
  sent_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_proposal_version (job_id, version),
  CONSTRAINT fk_proposals_job FOREIGN KEY (job_id) REFERENCES jobs(id) ON DELETE CASCADE,
  CONSTRAINT fk_proposals_agent FOREIGN KEY (created_by_agent_id) REFERENCES agents(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE tasks (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  job_id INT UNSIGNED NOT NULL,
  parent_task_id INT UNSIGNED NULL,
  title VARCHAR(255) NOT NULL,
  description TEXT NULL,
  assigned_agent_id INT UNSIGNED NULL,
  status ENUM('todo','in_progress','review','done','blocked') NOT NULL DEFAULT 'todo',
  estimate_hours DECIMAL(6,2) NULL,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_tasks_job (job_id, sort_order),
  CONSTRAINT fk_tasks_job FOREIGN KEY (job_id) REFERENCES jobs(id) ON DELETE CASCADE,
  CONSTRAINT fk_tasks_parent FOREIGN KEY (parent_task_id) REFERENCES tasks(id) ON DELETE CASCADE,
  CONSTRAINT fk_tasks_agent FOREIGN KEY (assigned_agent_id) REFERENCES agents(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The "Waiting for you" queue. Every binding action lands here first.
CREATE TABLE approvals (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  type ENUM('send_proposal','message_client','deliver_work','money','other') NOT NULL,
  job_id INT UNSIGNED NULL,
  entity_type VARCHAR(40) NULL,
  entity_id INT UNSIGNED NULL,
  title VARCHAR(255) NOT NULL,
  summary TEXT NULL,
  payload JSON NULL,
  status ENUM('pending','approved','rejected','cancelled') NOT NULL DEFAULT 'pending',
  requested_by_agent_id INT UNSIGNED NULL,
  decision_note TEXT NULL,
  decided_at TIMESTAMP NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_approvals_status (status, created_at),
  CONSTRAINT fk_approvals_job FOREIGN KEY (job_id) REFERENCES jobs(id) ON DELETE CASCADE,
  CONSTRAINT fk_approvals_agent FOREIGN KEY (requested_by_agent_id) REFERENCES agents(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Cost ledger: one row per AI call (including failed / budget-blocked ones).
CREATE TABLE ai_calls (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  job_id INT UNSIGNED NULL,
  agent_id INT UNSIGNED NULL,
  provider VARCHAR(20) NOT NULL,
  model VARCHAR(80) NOT NULL,
  purpose VARCHAR(80) NULL,
  input_tokens INT UNSIGNED NOT NULL DEFAULT 0,
  output_tokens INT UNSIGNED NOT NULL DEFAULT 0,
  cache_read_tokens INT UNSIGNED NOT NULL DEFAULT 0,
  cache_write_tokens INT UNSIGNED NOT NULL DEFAULT 0,
  cost_usd DECIMAL(12,6) NOT NULL DEFAULT 0,
  latency_ms INT UNSIGNED NULL,
  status ENUM('ok','error','blocked_budget') NOT NULL DEFAULT 'ok',
  error_message TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_ai_calls_created (created_at),
  KEY idx_ai_calls_job (job_id),
  CONSTRAINT fk_ai_calls_job FOREIGN KEY (job_id) REFERENCES jobs(id) ON DELETE SET NULL,
  CONSTRAINT fk_ai_calls_agent FOREIGN KEY (agent_id) REFERENCES agents(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Live feed for the office dashboard.
CREATE TABLE activity_log (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  agent_id INT UNSIGNED NULL,
  job_id INT UNSIGNED NULL,
  type VARCHAR(40) NOT NULL,
  message VARCHAR(500) NOT NULL,
  meta JSON NULL,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  KEY idx_activity_created (created_at),
  CONSTRAINT fk_activity_agent FOREIGN KEY (agent_id) REFERENCES agents(id) ON DELETE SET NULL,
  CONSTRAINT fk_activity_job FOREIGN KEY (job_id) REFERENCES jobs(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
