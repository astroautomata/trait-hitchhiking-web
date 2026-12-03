const sequences = [...document.querySelectorAll('[data-scrolly]')].map(element => ({
  element,
  steps: [...element.querySelectorAll('.step')],
  scenes: [...element.querySelectorAll('.scene')],
  activeScene: '',
}));
let pending = false;

/** Show the figure paired with the nearest reading position within each scrolling sequence. */
function updateScenes() {
  pending = false;
  const readingPosition = innerHeight * (innerWidth <= 700 ? .7 : .5);
  sequences.forEach(sequence => {
    let nearest = sequence.steps[0];
    let distance = Infinity;
    sequence.steps.forEach(step => {
      const content = step.querySelector('[data-reading]') || step.querySelector('p');
      const rect = content.getBoundingClientRect();
      const offset = innerWidth <= 700 ? Math.min(rect.height / 2, innerHeight * .12) : rect.height / 2;
      const delta = Math.abs(rect.top + offset - readingPosition);
      if (delta < distance) {
        distance = delta;
        nearest = step;
      }
    });
    if (nearest.dataset.scene === sequence.activeScene) return;
    sequence.activeScene = nearest.dataset.scene;
    const selected = sequence.scenes.find(scene => scene.id === sequence.activeScene);
    sequence.element.classList.toggle('empty-scene-active', selected.classList.contains('blank-scene'));
    sequence.scenes.forEach(scene => {
      const active = scene.id === sequence.activeScene;
      scene.classList.toggle('active', active);
      scene.setAttribute('aria-hidden', String(!active));
      scene.inert = !active;
    });
  });
}
function scheduleUpdate() {
  if (pending) return;
  pending = true;
  requestAnimationFrame(updateScenes);
}
addEventListener('scroll', scheduleUpdate, { passive: true });
addEventListener('resize', scheduleUpdate);
document.fonts.ready.then(updateScenes);
updateScenes();
