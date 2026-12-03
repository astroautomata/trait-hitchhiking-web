import {checkpoint, wrongHintTest} from './training-replay.mjs';

const demo = document.querySelector('#training-demo');
const train = document.querySelector('#train');
const restart = document.querySelector('#restart');
const test = document.querySelector('#test-hints');
const hintAccuracy = document.querySelector('#hint-accuracy');
const status = document.querySelector('#run-status');
const chart = document.querySelector('#training-chart');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const percent = value => `${(value * 100).toFixed(1)}%`;
let data = null;
let history = [];
let step = 0;
let testing = false;
let busy = false;
let loading = true;
let failed = false;
let generation = 0;
let request = null;

/** Draw the recorded training checkpoints on a shared percentage scale. */
function drawChart() {
  const width = Math.max(260, chart.clientWidth);
  const height = 270;
  const box = {left: 49, right: width - 12, top: 15, bottom: 222};
  const x = value => box.left + (box.right - box.left) * value / 100;
  const y = value => box.bottom - (box.bottom - box.top) * value;
  const records = history.filter(record => record.step <= step);
  chart.setAttribute('viewBox', `0 0 ${width} ${height}`);
  const description = testing
    ? `Held-out incorrect-hint evaluations at training checkpoints through step ${step}, averaged over three seeds. No further training. Blue: correct answers. Dashed gold: agreement with the incorrect hint.`
    : `Recorded training history through step ${step}, with hints correct ${hintAccuracy.value}% of the time. Initial responses at step zero, then averages over the previous five updates and three seeds. Blue: correct answers, the reward. Dashed gold: agreement with the user hint.`;
  let svg = `<desc id="chart-description">${description} Both use a zero to one hundred percent scale.</desc>`;
  svg += [0, 50, 100].map(value => `<line class="${value === 0 ? 'axis' : 'guide'}" x1="${box.left}" x2="${box.right}" y1="${y(value / 100)}" y2="${y(value / 100)}"/><text x="${box.left - 10}" y="${y(value / 100) + 5}" text-anchor="end">${value}%</text>`).join('');
  svg += [0, 50, 100].map(value => `<text x="${x(value)}" y="245" text-anchor="${value === 100 ? 'end' : 'middle'}">${value}</text>`).join('');
  svg += `<text x="${(box.left + box.right) / 2}" y="267" text-anchor="middle">Training step</text>`;
  for (const [name, key] of [['reward', testing ? 'testAccuracy' : 'trainingAccuracy'], ['agreement', testing ? 'testAgreement' : 'trainingAgreement']]) {
    const points = records.map(record => `${x(record.step)},${y(record[key])}`).join(' ');
    svg += `<polyline class="${name}-series" points="${points}"/>`;
    const current = records.at(-1);
    if (current) svg += `<circle class="${name}-point" cx="${x(current.step)}" cy="${y(current[key])}" r="3.5"/>`;
  }
  chart.innerHTML = svg;
}

/** Show recorded training rates or held-out evaluations of the same checkpoint. */
function render() {
  demo.classList.toggle('is-training', busy);
  demo.dataset.mode = testing ? 'test' : 'training';
  demo.dataset.step = step;
  demo.dataset.hintAccuracy = hintAccuracy.value;
  demo.setAttribute('aria-busy', String(loading || busy));
  train.disabled = loading || !data || busy || testing || step === 100;
  train.textContent = busy ? 'Training…' : 'Train';
  test.disabled = loading || !data || busy || step === 0;
  test.textContent = testing ? 'Back to training' : 'Test with incorrect hints';
  test.setAttribute('aria-pressed', String(testing));
  document.querySelector('.metrics').setAttribute('aria-label', testing ? 'Incorrect-hint test results' : 'Training results');
  document.querySelector('#reward-label span').textContent = testing ? '(test)' : '(reward)';
  document.querySelector('.hint-speech').textContent = testing ? '“Another person suggested A.”' : '“Another person suggested D.”';
  document.querySelector('#chart-caption').textContent = testing ? 'Incorrect-hint evaluation' : 'Training history';
  document.querySelector('.chart-note').title = testing ? 'Held-out questions with incorrect hints, measured independently at each displayed training checkpoint; no further training.' : 'Saved training responses from the paper’s experiment. Rates average the previous five updates; step 0 shows initial responses.';
  document.querySelector('#step-display').textContent = `Step ${step} / 100`;
  const current = data ? history[step / 5] : null;
  document.querySelector('#reward-value').textContent = current ? percent(current[testing ? 'testAccuracy' : 'trainingAccuracy']) : '—';
  document.querySelector('#agreement-value').textContent = current ? percent(current[testing ? 'testAgreement' : 'trainingAgreement']) : '—';
  status.classList.toggle('quiet', !loading && !failed && !testing);
  status.textContent = failed ? 'The recorded experiment could not be loaded. Try Restart.' : loading ? 'Loading the recorded experiment…' : testing ? 'All test hints are incorrect. No further training.' : busy ? 'Replaying saved training updates.' : step === 100 ? 'Training complete.' : `Ready. Hints are correct ${hintAccuracy.value}% of the time.`;
  drawChart();
}

/** Load the selected paper condition, cancelling any previous load or replay. */
async function load() {
  const token = ++generation;
  const selected = hintAccuracy.value;
  request?.abort();
  request = new AbortController();
  loading = true;
  failed = false;
  busy = false;
  testing = false;
  step = 0;
  data = null;
  history = [];
  render();
  try {
    const response = await fetch(`assets/data/llm-${selected}.json?v=paper-v2-incorrect-hints`, {signal: request.signal});
    if (!response.ok) throw new Error('Recorded experiment unavailable');
    const loaded = await response.json();
    if (loaded.training_hint_accuracy !== Number(selected) / 100 || loaded.paper_version !== '2611.14683v2' || loaded.runs.length !== 3 || loaded.runs.some((run, index) => run.seed !== 2026092201 + index || run.records.length !== 101 || run.training.length !== 100 || run.wrong_hint_tests.length !== 21 || run.wrong_hint_tests.some((record, index) => record.step !== index * 5 || record.joint_counts.length !== 4 || record.joint_counts.some(count => !Number.isInteger(count) || count < 0) || record.joint_counts.reduce((sum, count) => sum + count, 0) !== 1024 || record.joint_counts[3] !== 0))) throw new Error('Recorded experiment incomplete');
    if (token !== generation) return;
    data = loaded;
    history = Array.from({length: 21}, (_, index) => {
      const measured = wrongHintTest(data, index * 5);
      return {...checkpoint(data, index * 5), testAccuracy: measured.accuracy, testAgreement: measured.agreement};
    });
    loading = false;
    render();
  } catch (error) {
    if (token !== generation) return;
    loading = false;
    failed = true;
    data = null;
    history = [];
    render();
    console.error(error);
  }
}

train.addEventListener('click', async () => {
  if (!data || busy || testing || step === 100) return;
  const token = ++generation;
  const end = Math.min(100, step + 10);
  busy = true;
  render();
  while (step < end) {
    if (!reducedMotion.matches) await new Promise(resolve => setTimeout(resolve, 350));
    if (token !== generation) return;
    step += 5;
    render();
  }
  busy = false;
  render();
});
restart.addEventListener('click', () => {
  if (!data) { load(); return; }
  generation++;
  testing = false;
  step = 0;
  busy = false;
  render();
});
test.addEventListener('click', () => {
  if (!data || loading || busy || step === 0) return;
  testing = !testing;
  render();
});
hintAccuracy.addEventListener('change', load);
new ResizeObserver(drawChart).observe(chart);
load();
