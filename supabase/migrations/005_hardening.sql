-- Safe to run more than once. Adds nothing that changes existing rows.

-- Columns the app uses that earlier migrations never recorded.
ALTER TABLE verification_reports
  ADD COLUMN IF NOT EXISTS request_tier TEXT DEFAULT 'instant',
  ADD COLUMN IF NOT EXISTS owner_name TEXT,
  ADD COLUMN IF NOT EXISTS location_label TEXT,
  ADD COLUMN IF NOT EXISTS manual_status TEXT DEFAULT 'not_required',
  ADD COLUMN IF NOT EXISTS manual_court_finding TEXT,
  ADD COLUMN IF NOT EXISTS manual_luc_finding TEXT,
  ADD COLUMN IF NOT EXISTS manual_completed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS manual_completed_by TEXT;

-- Shared counter for rate limits.
CREATE TABLE IF NOT EXISTS rate_limits (
  key        TEXT PRIMARY KEY,
  hits       INTEGER NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE OR REPLACE FUNCTION hit_rate_limit(p_key TEXT, p_window_seconds INTEGER)
RETURNS INTEGER LANGUAGE sql AS $$
  INSERT INTO rate_limits AS r (key, hits, expires_at)
  VALUES (p_key, 1, now() + make_interval(secs => p_window_seconds))
  ON CONFLICT (key) DO UPDATE SET
    hits       = CASE WHEN r.expires_at < now() THEN 1 ELSE r.hits + 1 END,
    expires_at = CASE WHEN r.expires_at < now() THEN EXCLUDED.expires_at ELSE r.expires_at END
  RETURNING hits;
$$;

-- The site reads and writes through the service role only, which skips row
-- security. Turning it on closes these tables to the public API key.
ALTER TABLE rate_limits          ENABLE ROW LEVEL SECURITY;
ALTER TABLE verification_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE gazette_acquisitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE flood_risk_zones     ENABLE ROW LEVEL SECURITY;
ALTER TABLE fraud_zones          ENABLE ROW LEVEL SECURITY;
ALTER TABLE court_cases          ENABLE ROW LEVEL SECURITY;
ALTER TABLE luc_records          ENABLE ROW LEVEL SECURITY;
