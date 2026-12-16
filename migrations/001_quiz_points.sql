-- Approved additive migration: quiz lifetime points and durable idempotency receipts.
-- Apply only after confirming a recoverable D1 backup/Time Travel bookmark.
-- Does not modify or copy existing users/progress rows. Existing best is the
-- initial balance until a member completes their first points-era quiz.
CREATE TABLE IF NOT EXISTS quiz_point_totals (
  email TEXT PRIMARY KEY REFERENCES users(email) ON DELETE CASCADE,
  points INTEGER NOT NULL CHECK(typeof(points) = 'integer' AND points BETWEEN 0 AND 9007199254740991),
  at INTEGER
);

CREATE TABLE IF NOT EXISTS quiz_point_receipts (
  attempt_id TEXT PRIMARY KEY,
  email TEXT NOT NULL REFERENCES users(email) ON DELETE CASCADE,
  score INTEGER NOT NULL CHECK(typeof(score) = 'integer' AND score BETWEEN 0 AND 613),
  question_count INTEGER NOT NULL CHECK(typeof(question_count) = 'integer' AND question_count BETWEEN 1 AND 613 AND score <= question_count)
);

CREATE INDEX IF NOT EXISTS quiz_point_receipts_email ON quiz_point_receipts(email);

-- One INSERT is atomic with the credit and high-score update. A duplicate
-- attempt_id never fires this trigger, even after a Durable Object restart.
CREATE TRIGGER IF NOT EXISTS quiz_point_credit_v1
AFTER INSERT ON quiz_point_receipts
BEGIN
  INSERT INTO quiz_point_totals(email, points, at)
  SELECT email, best + NEW.score, CASE WHEN NEW.score > 0 THEN unixepoch() ELSE at END
  FROM users WHERE email = NEW.email
  ON CONFLICT(email) DO UPDATE SET
    points = quiz_point_totals.points + NEW.score,
    at = CASE WHEN NEW.score > 0 THEN unixepoch() ELSE quiz_point_totals.at END;
  UPDATE users
  SET at = CASE WHEN NEW.score > best THEN unixepoch() ELSE at END,
      best = MAX(best, NEW.score)
  WHERE email = NEW.email;
END;
