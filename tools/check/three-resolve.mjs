// Node module hook for the tests: resolve the page's import map ("three", "three/addons/")
// to the vendored copies, so node can import assets/js/skull.js and the GLTF loader.
const VENDOR = new URL('../../assets/vendor/three/', import.meta.url);
export async function resolve(spec, ctx, next) {
  if (spec === 'three') return next(new URL('three.module.js', VENDOR).href, ctx);
  if (spec.startsWith('three/addons/')) return next(new URL(spec.slice('three/'.length), VENDOR).href, ctx);
  return next(spec, ctx);
}
