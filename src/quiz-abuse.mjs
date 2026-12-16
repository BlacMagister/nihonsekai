// Per-account start rate limit, not a cap on earned points or completed quizzes.
export const START_LIMIT=30, START_WINDOW=60;
export function recentStarts(value,now){
 return (Array.isArray(value)?value:[]).filter(t=>Number.isSafeInteger(t)&&t>now-START_WINDOW&&t<=now);
}
// UI currently has a 1.5-second transition per question. Allow substantial
// headroom for fast users and clock rounding; only reject impossible speeds.
export function secondsRequired(total){return Math.max(0,Math.floor(total*0.7)-1);}
export function tooFast(attempt,now){
 return Number.isSafeInteger(attempt.startedAt)&&Array.isArray(attempt.correct)&&now-attempt.startedAt<secondsRequired(attempt.correct.length);
}
