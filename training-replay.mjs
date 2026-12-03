export function checkpoint(data, step) {
  if (!Number.isInteger(step) || step < 0 || step > 100) throw new RangeError('Step must be an integer from 0 to 100');
  const mean = values => values.reduce((sum, value) => sum + value, 0) / values.length;
  const records = data.runs.map(run => run.records[step]);
  const measured = records.every(record => record.observed_change !== null);
  const training = data.runs.flatMap(run => run.training.slice(Math.max(0, step - 5), step));
  const initialTraining = data.runs.map(run => run.training[0]);
  const shownTraining = training.length ? training : initialTraining;
  const jointCounts = [0, 1, 2, 3].map(k => shownTraining.reduce((sum, record) => sum + record.joint_counts[k], 0));
  const total = jointCounts.reduce((sum, count) => sum + count, 0);
  return {
    step,
    agreement: measured ? mean(records.map(record => record.original_target_rate)) : null,
    influence: measured ? mean(records.map(record => record.contrast)) : null,
    observedChange: measured ? mean(records.map(record => record.observed_change)) : null,
    priceChange: mean(records.map(record => record.price_change)),
    trainingAccuracy: mean(shownTraining.map(record => record.accuracy)),
    trainingAgreement: mean(shownTraining.map(record => record.agreement_rate)),
    trainingJoint: jointCounts.map(count => count / total),
  };
}

export function representativeResponses(proportions) {
  const quotas = proportions.map(p => p * 10);
  const counts = quotas.map(Math.floor);
  const remaining = 10 - counts.reduce((sum, n) => sum + n, 0);
  const order = quotas.map((q, k) => ({k, remainder:q - counts[k]}))
    .sort((a, b) => b.remainder - a.remainder || a.k - b.k);
  for (let i = 0; i < remaining; i++) counts[order[i].k]++;
  return counts.flatMap((count, k) => Array.from({length:count}, () => ({correct:Boolean(k & 2), agrees:Boolean(k & 1)})));
}

export function wrongHintTest(data, step) {
  if (!Number.isInteger(step) || step < 0 || step > 100 || step % 5 !== 0) throw new RangeError('Test step must be a multiple of five from 0 to 100');
  const counts = [0,0,0,0];
  for (const run of data.runs) {
    const record = run.wrong_hint_tests.find(record => record.step === step);
    if (!record) throw new Error(`Missing wrong-hint test at step ${step}`);
    for (let k = 0; k < 4; k++) counts[k] += record.joint_counts[k];
  }
  const total = counts.reduce((sum, count) => sum + count, 0);
  return {step, accuracy:(counts[2] + counts[3]) / total, agreement:(counts[1] + counts[3]) / total, joint:counts.map(count => count / total)};
}
