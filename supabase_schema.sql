-- TruthLens – Supabase Schema
-- Run this in your Supabase SQL Editor (https://app.supabase.com → SQL Editor)

-- 1. Create the analyses table
CREATE TABLE IF NOT EXISTS analyses (
  id                 BIGSERIAL PRIMARY KEY,
  created_at         TIMESTAMPTZ DEFAULT NOW(),
  verdict            TEXT NOT NULL,
  credibility_score  INT  NOT NULL CHECK (credibility_score BETWEEN 0 AND 100),
  manipulation_score INT  DEFAULT 0,
  sentiment_positive INT  DEFAULT 0,
  sentiment_negative INT  DEFAULT 0,
  bias_label         TEXT DEFAULT 'Unknown',
  ml_used            BOOLEAN DEFAULT FALSE,
  text_length        INT  DEFAULT 0
  -- NOTE: No article content is stored. Privacy first.
);

-- 2. Allow anyone to INSERT (anonymous users can log their analysis)
ALTER TABLE analyses ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow anonymous inserts"
  ON analyses FOR INSERT
  TO anon
  WITH CHECK (true);

-- 3. Allow anyone to READ aggregate stats (SELECT)
CREATE POLICY "Allow public reads"
  ON analyses FOR SELECT
  TO anon
  USING (true);

-- 4. Useful views for the dashboard
CREATE OR REPLACE VIEW analysis_stats AS
SELECT
  COUNT(*)                                          AS total_analyses,
  COUNT(*) FILTER (WHERE credibility_score < 40)    AS fake_count,
  COUNT(*) FILTER (WHERE credibility_score >= 70)   AS real_count,
  COUNT(*) FILTER (WHERE credibility_score BETWEEN 40 AND 69) AS uncertain_count,
  ROUND(AVG(credibility_score), 1)                  AS avg_credibility,
  COUNT(*) FILTER (WHERE ml_used = TRUE)            AS ml_powered_count
FROM analyses;

-- Sample query to test:
-- SELECT * FROM analysis_stats;
