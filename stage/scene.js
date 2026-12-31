/* AITeatro · scene.js · The measures of the stage, shared by the page and by whoever computes the light */
(function(g) {
'use strict';
const R = 2.6;
// somebody put them there by hand: small shifts and turns
const HAND = [
  [0, .02, .03], [.03, -.03, -.05], [-.02, .03, .04], [.01, -.02, -.03], [-.03, .01, .05], [.02, .03, -.04]
];
const chairs = HAND.map((o, k) => {
  const f = Math.PI / 2 - k * Math.PI / 3;
  const r = f + o[2];
  return {x: R * Math.cos(f) + o[0], z: R * Math.sin(f) + o[1], ox: Math.cos(r), oz: Math.sin(r)};
});
const lamps = {
  A: [-4.4, 7.6, -9.2],
  B: [4.4, 7.6, -9.2],
  r: .16
};
const shots = {
  wide: {W: 1600, H: 900, cy: 7.4, cz: 10.6, tz: .82, fov: 35.5, sy: 0},
  tall: {W: 900, H: 1600, cy: 10.2, cz: 12.4, tz: .75, fov: 47, sy: 0}
};
const light = {
  inner: .17,
  outer: .47,
  cax: 1.35,
  caz: 1.9,
  cbx: -1.35,
  cbz: 1.9,
  gloss: .50,
  strength: 470
};
function camera(z) {
  const F0 = [0, -z.cy, z.tz - z.cz];
  const l = Math.hypot(...F0);
  const F = F0.map(v => v / l);
  const U = [0, -F[2], F[1]];
  return {o: [0, z.cy, z.cz], F, U, tan: Math.tan(z.fov * Math.PI / 360), sy: z.sy, W: z.W, H: z.H};
}
// a point of the world -> a point of the picture (px)
function project(c, x, y, z) {
  const dx = x - c.o[0];
  const dy = y - c.o[1];
  const dz = z - c.o[2];
  const f = dy * c.F[1] + dz * c.F[2];
  const u = dy * c.U[1] + dz * c.U[2];
  return [(dx / f / c.tan * c.H + c.W) / 2, (c.H - (u / f - c.sy) / c.tan * c.H) / 2, f];
}
g.SCENE = {
  R,
  chairs,
  lamps,
  shots,
  light,
  camera,
  project
};
})(typeof globalThis !== 'undefined' ? globalThis : this);
