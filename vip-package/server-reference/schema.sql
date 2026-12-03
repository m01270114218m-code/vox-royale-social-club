-- Reference schema (PostgreSQL). Adapt names to your existing users / wallet tables.

-- One row per member who has ever bought VIP. A member is VIP while expires_at > now().
CREATE TABLE user_vip (
  user_id     BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  level       SMALLINT NOT NULL CHECK (level BETWEEN 1 AND 6),
  expires_at  TIMESTAMPTZ NOT NULL,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX user_vip_expires_idx ON user_vip (expires_at);

-- Every purchase, for support, refunds and the "VIP levels bought per month" metric.
CREATE TABLE vip_purchases (
  id              BIGSERIAL PRIMARY KEY,
  user_id         BIGINT NOT NULL REFERENCES users(id),
  level           SMALLINT NOT NULL CHECK (level BETWEEN 1 AND 6),
  kind            TEXT NOT NULL CHECK (kind IN ('buy', 'renew', 'upgrade')),
  price_coins     BIGINT NOT NULL CHECK (price_coins > 0),
  balance_after   BIGINT NOT NULL CHECK (balance_after >= 0),
  expires_at      TIMESTAMPTZ NOT NULL,
  idempotency_key TEXT UNIQUE,            -- stops a double tap or a retried request charging twice
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX vip_purchases_user_idx ON vip_purchases (user_id, created_at DESC);

-- If you do not already have a wallet: one balance per user, never negative.
-- CREATE TABLE wallets (user_id BIGINT PRIMARY KEY REFERENCES users(id), coins BIGINT NOT NULL DEFAULT 0 CHECK (coins >= 0));

-- Monthly metric:
-- SELECT date_trunc('month', created_at) AS month, level, count(*) FROM vip_purchases GROUP BY 1, 2 ORDER BY 1, 2;
