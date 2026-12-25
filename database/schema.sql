CREATE TABLE IF NOT EXISTS auereo_store (
  bucket VARCHAR(32) NOT NULL,
  entry_key VARCHAR(191) NOT NULL,
  payload JSON NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (bucket, entry_key),
  KEY idx_auereo_store_updated (updated_at)
) ENGINE=InnoDB
  DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_unicode_ci;
