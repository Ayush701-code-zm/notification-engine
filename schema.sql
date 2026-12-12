CREATE DATABASE IF NOT EXISTS notification_engine;
USE notification_engine;

CREATE TABLE IF NOT EXISTS notifications (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    recipient VARCHAR(255) NOT NULL,
    message_body TEXT NOT NULL,
    primary_channel ENUM('EMAIL', 'SMS') NOT NULL,
    fallback_channel ENUM('EMAIL', 'SMS') NULL,
    scheduled_at DATETIME(3) NOT NULL,
    status ENUM(
        'SCHEDULED',
        'PROCESSING',
        'DELIVERED',
        'FALLBACK_PENDING',
        'CANCELLED',
        'FAILED'
    ) NOT NULL DEFAULT 'SCHEDULED',
    bull_job_id VARCHAR(255) NULL,
    version INT UNSIGNED NOT NULL DEFAULT 1,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
        ON UPDATE CURRENT_TIMESTAMP(3),
    INDEX idx_notification_status_scheduled (status, scheduled_at),
    CONSTRAINT chk_distinct_channels CHECK (
        fallback_channel IS NULL OR fallback_channel <> primary_channel
    )
);

CREATE TABLE IF NOT EXISTS delivery_attempts (
    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    notification_id BIGINT UNSIGNED NOT NULL,
    channel ENUM('EMAIL', 'SMS') NOT NULL,
    attempt_number INT UNSIGNED NOT NULL,
    status ENUM('STARTED', 'DELIVERED', 'FAILED') NOT NULL,
    latency_ms INT UNSIGNED NULL,
    error_message TEXT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    completed_at DATETIME(3) NULL,
    CONSTRAINT fk_attempt_notification
        FOREIGN KEY (notification_id)
        REFERENCES notifications(id)
        ON DELETE CASCADE,
    CONSTRAINT uq_notification_channel_attempt
        UNIQUE (notification_id, channel, attempt_number),
    INDEX idx_attempts_notification (notification_id, created_at)
);

CREATE TABLE IF NOT EXISTS provider_modes (
    channel ENUM('EMAIL', 'SMS') PRIMARY KEY,
    mode ENUM('HEALTHY', 'SLOW', 'FAIL_503') NOT NULL DEFAULT 'HEALTHY',
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
        ON UPDATE CURRENT_TIMESTAMP(3)
);

INSERT INTO provider_modes (channel, mode)
VALUES ('EMAIL', 'HEALTHY'), ('SMS', 'HEALTHY')
ON DUPLICATE KEY UPDATE channel = VALUES(channel);
