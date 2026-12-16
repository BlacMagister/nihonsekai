// SQL helpers used only after the worker's existing session/expiry checks.
// A D1 trigger credits a receipt atomically; never increment directly on retry.
export const POINTS_JOIN = ' LEFT JOIN quiz_point_totals AS p ON p.email=u.email ';
export const POINTS_EXPR = 'COALESCE(p.points,u.best)';
export const POINTS_AT = 'CASE WHEN p.email IS NULL THEN u.at ELSE p.at END';
export async function quizPointsTotal(sql,email) {
  const row=await sql('SELECT '+POINTS_EXPR+' AS points FROM users u'+POINTS_JOIN+'WHERE u.email=? AND u.banned=0',email).first();
  return row?.points??null;
}
export async function quizReceipt(sql,email,id) {
  const row=await sql('SELECT r.score, r.question_count, '+POINTS_EXPR+' AS points FROM quiz_point_receipts r JOIN users u ON u.email=r.email'+POINTS_JOIN+'WHERE r.attempt_id=? AND r.email=? AND u.banned=0',id,email).first();
  return row?{score:row.score,total:row.question_count,pointsEarned:row.score,pointsTotal:row.points}:null;
}
export async function awardQuizPoints({sql,email,sid,isAdmin,id,score,total}) {
  if(!Number.isSafeInteger(score)||!Number.isSafeInteger(total)||total<1||total>613||score<0||score>total)throw Error('Invalid verified score');
  // Check the current member session again in the actual atomic write.
  // Admin sessions are verified in the existing per-account Durable Object.
  await sql(
    'INSERT INTO quiz_point_receipts(attempt_id,email,score,question_count) SELECT ?,email,?,? FROM users WHERE email=? AND banned=0 AND (sid=? OR ?=1) ON CONFLICT(attempt_id) DO NOTHING',
    id,score,total,email,sid,isAdmin===true?1:0
  ).run();
  return quizReceipt(sql,email,id);
}
export async function resetQuizPoints(db,email) {
  // Existing explicit admin reset remains effective for both score and points.
  // Receipts survive this operation so delayed retries cannot re-credit points.
  await db.batch([
    db.prepare('UPDATE users SET best=0 WHERE email=?').bind(email),
    db.prepare('INSERT INTO quiz_point_totals(email,points,at) SELECT email,0,NULL FROM users WHERE email=? ON CONFLICT(email) DO UPDATE SET points=0,at=NULL').bind(email)
  ]);
}

 // Read-only activation gate. Never create or migrate production tables from a request.
export async function pointsReady(sql) {
  const row=await sql("SELECT COUNT(*) AS n FROM sqlite_master WHERE (type='table' AND name IN ('quiz_point_totals','quiz_point_receipts')) OR (type='trigger' AND name='quiz_point_credit_v1')").first();
  return row?.n===3;
}
