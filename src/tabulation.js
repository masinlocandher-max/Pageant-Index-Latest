// Local prototype computation only. Production requires server-side scoring.
export const scoreKey = (judge, candidate, criterion) => [judge, candidate, criterion].join(':');
const validCount = n => Number.isInteger(n) && n > 0 && n <= 100;
const validScore = n => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 100 && Math.abs(n * 100 - Math.round(n * 100)) < 1e-8;
export function normalizeRound(round) {
  if (round.scoringVersion === 1) return round;
  return { ...round, scoringVersion: 1, scores: {}, locked: false, certified: false,
    published: false, results: null, status: 'Draft' };
}
export function roundProgress(round) {
  const { criteria, judges, candidates, scores = {} } = round;
  const weightsValid = Array.isArray(criteria) && criteria.length > 0 &&
    criteria.every(c => c.name.trim() && Number.isInteger(c.weight) && c.weight > 0 && c.weight <= 100) &&
    new Set(criteria.map(c => c.name.trim().toLowerCase())).size === criteria.length &&
    criteria.reduce((total, c) => total + c.weight, 0) === 100;
  if (!validCount(judges) || !validCount(candidates) || !weightsValid)
    return { valid: false, complete: false, entered: 0, expected: 0, missing: 0 };
  const expected = judges * candidates * criteria.length;
  let entered = 0;
  for (let j = 0; j < judges; j++)
    for (let c = 0; c < candidates; c++)
      for (let k = 0; k < criteria.length; k++)
        if (validScore(scores[scoreKey(j, c, k)])) entered++;
  return { valid: true, complete: entered === expected, entered, expected, missing: expected - entered };
}
export function calculateResults(round) {
  if (!roundProgress(round).complete) throw new Error('All valid scores are required.');
  const rows = Array.from({ length: round.candidates }, (_, candidate) => {
    let units = 0;
    for (let judge = 0; judge < round.judges; judge++)
      round.criteria.forEach((criterion, index) => {
        units += Math.round(round.scores[scoreKey(judge, candidate, index)] * 100) * criterion.weight;
      });
    return { candidate, name: round.candidateNames?.[candidate]?.trim() || 'Candidate ' + (candidate + 1), units };
  }).sort((a, b) => b.units - a.units || a.candidate - b.candidate);
  return rows.map((row, index) => ({
    candidate: row.candidate, name: row.name,
    rank: rows.findIndex(other => other.units === row.units) + 1,
    score: row.units / (10000 * round.judges),
    tied: rows.some((other, i) => i !== index && other.units === row.units),
  }));
}
export function transitionRound(round, action) {
  const progress = roundProgress(round);
  if (action === 'open' && round.status === 'Draft' && progress.valid)
    return { ...round, status: 'Open for scoring' };
  if (action === 'lock' && round.status === 'Open for scoring' && progress.complete)
    return { ...round, locked: true, status: 'Locked', results: calculateResults(round) };
  if (action === 'unlock' && round.locked && !round.certified)
    return { ...round, locked: false, status: 'Open for scoring', results: null };
  if (action === 'certify' && round.locked && !round.certified && progress.complete && round.results?.length === round.candidates)
    return { ...round, certified: true, status: 'Certified' };
  if (action === 'publish' && round.certified && !round.published)
    return { ...round, published: true, status: 'Published' };
  return round;
}
export function recordScore(round, judge, candidate, criterion, value) {
  if (round.status !== 'Open for scoring' || round.locked || round.certified) return round;
  if (![judge, candidate, criterion].every(Number.isInteger) ||
      judge < 0 || judge >= round.judges || candidate < 0 || candidate >= round.candidates ||
      criterion < 0 || criterion >= round.criteria.length) return round;
  const key = scoreKey(judge, candidate, criterion);
  const scores = { ...round.scores };
  if (value === '') delete scores[key];
  else if (validScore(Number(value))) scores[key] = Number(value);
  else return round;
  return { ...round, scores };
}
