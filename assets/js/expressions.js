// Stage 3b: the skull's expressions. An expression is six brow amounts in mm, applied by the BROW code in
// skull-shaders.js: [inner drop, inner forward, outer drop] for the subject's left, then the same for the right.
// Negative drops lift. No three.js here, and the DOM only in mountExpressions, so the presets run under node.

export const DEFAULT_EXPRESSION = 'angry';
export const EXPRESSIONS = {
  angry: { brow: [9, 5, 0, 9, 5, 0], label: 'an angry brow' }, // the furrow that used to be baked into the model
  neutral: { brow: [0, 0, 0, 0, 0, 0], label: 'a neutral brow' },
  sad: { brow: [-9, 2, 7, -9, 2, 7], label: 'a sad brow' },
  confused: { brow: [-10, 1, 6, 3, 1, -9], label: 'a confused, crooked brow' },
  suspicious: { brow: [-3, 0, -10, 10, 5, 4], label: 'one brow raised, suspicious' },
};

const STIFFNESS = 120, DAMPING = 15;

// One spring step of `now` (velocities `v`) toward `to`, in place. False once everything is at rest on the target.
export function springFace(now, v, to, dt) {
  let moving = false;
  for (let i = 0; i < to.length; i++) {
    v[i] += (STIFFNESS * (to[i] - now[i]) - DAMPING * v[i]) * dt;
    now[i] += v[i] * dt;
    if (Math.abs(to[i] - now[i]) < 0.01 && Math.abs(v[i]) < 0.05) { now[i] = to[i]; v[i] = 0; }
    else moving = true;
  }
  return moving;
}

// What the skull's label calls it in the current look; the face comes after it.
export const skullName = () => (document.documentElement.dataset.look === 'blueprint' ? 'a drawing of a skull from above, the front and the side,' : 'a chrome skull');

// Wires the radios in index.html. setFace(brow) comes from hero.js. Returns a function that goes back to the default.
export function mountExpressions({ picker, view, setFace }) {
  const pick = () => {
    const e = EXPRESSIONS[picker.querySelector('input:checked')?.value];
    if (!e) return;
    setFace(e.brow);
    view.setAttribute('aria-label', `${skullName()} with vampire fangs and ${e.label}`);
  };
  picker.addEventListener('change', pick);
  pick(); // a choice made before the skull was live, or one the browser kept across a reload
  return () => {
    picker.querySelector(`input[value="${DEFAULT_EXPRESSION}"]`).checked = true;
    pick();
  };
}
