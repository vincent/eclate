// Worked example for the generator prompt: geometry for the drain-pump machine.
// Part names are the glTF node names; machine.json "mesh" must match them exactly.
import { box, cylinder, part, sphere, writeGlb } from './lib.mjs';

const out = process.argv[2];
writeGlb(out, [
  part('PumpMotor', [0, 0, 0], [cylinder({ radius: 0.06, height: 0.14, axis: 'x' })], { color: [0.35, 0.4, 0.5] }),
  part('Impeller', [-0.12, 0, 0], [cylinder({ radius: 0.04, height: 0.03, axis: 'x' })], { color: [0.8, 0.5, 0.2] }),
  part('PumpHousing', [-0.2, 0, 0], [cylinder({ radius: 0.07, height: 0.1, axis: 'x' }), box({ size: [0.1, 0.04, 0.04], at: [0, 0.06, 0] })], { color: [0.55, 0.6, 0.65] }),
  part('DebrisFilter', [-0.34, 0, 0], [cylinder({ radius: 0.03, height: 0.08, axis: 'x' })], { color: [0.7, 0.7, 0.3] }),
  part('SumpHose', [-0.2, 0.17, 0], [cylinder({ radius: 0.02, height: 0.2, axis: 'y' })], { color: [0.15, 0.15, 0.18] }),
  part('DrainHose', [-0.2, -0.17, 0], [cylinder({ radius: 0.02, height: 0.2, axis: 'y' })], { color: [0.15, 0.15, 0.18] }),
  part('ControlBoard', [0, 0.35, 0], [box({ size: [0.2, 0.02, 0.14] })], { color: [0.1, 0.5, 0.25] }),
  part('PressureSwitch', [0.3, 0.35, 0], [sphere({ radius: 0.035 })], { color: [0.7, 0.2, 0.2] }),
  part('PressureTube', [0.3, 0.2, 0], [cylinder({ radius: 0.01, height: 0.2, axis: 'y' })], { color: [0.8, 0.8, 0.85] }),
]);
