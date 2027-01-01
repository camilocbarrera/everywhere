import * as THREE from "three";
import { FRAME } from "../view.ts";
import { add, cross, dot, scale, unit, type Vec3 } from "../geo.ts";
import type { Lens, Vec4 } from "./lens.ts";

const PAINT = { white: 0xf7f9fc, blue: 0x4f8df5, grey: 0xc9d1db, dark: 0x27303c };

/** An airliner one unit long: nose at +x, left wing at +y, up at +z. */
function airliner() {
  const plane = new THREE.Group();
  const part = (shape: THREE.BufferGeometry, color: keyof typeof PAINT) => {
    const mesh = new THREE.Mesh(
      shape,
      new THREE.MeshLambertMaterial({ color: PAINT[color], side: THREE.DoubleSide }),
    );
    mesh.frustumCulled = false;
    plane.add(mesh);
    return mesh;
  };
  const tube = (profile: [x: number, radius: number][], color: keyof typeof PAINT) => {
    const points = profile.map(([x, radius]) => new THREE.Vector2(radius, x));
    part(new THREE.LatheGeometry(points, 28), color).rotation.z = -Math.PI / 2;
  };
  const slab = (outline: [x: number, y: number][], depth: number, color: keyof typeof PAINT) => {
    const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
    const bevel = { bevelSize: 0.003, bevelThickness: 0.003, bevelSegments: 2 };
    return part(new THREE.ExtrudeGeometry(shape, { depth, ...bevel }), color);
  };

  tube(
    [
      [-0.5, 0.006],
      [-0.42, 0.026],
      [-0.3, 0.05],
      [-0.16, 0.06],
      [0.3, 0.06],
    ],
    "white",
  );
  tube(
    [
      [0.3, 0.06],
      [0.38, 0.056],
      [0.44, 0.044],
      [0.48, 0.026],
      [0.5, 0.002],
    ],
    "blue",
  );

  for (const s of [1, -1]) {
    slab(
      [
        [0.13, 0.03 * s],
        [-0.09, 0.03 * s],
        [-0.17, 0.47 * s],
        [-0.115, 0.47 * s],
      ],
      0.009,
      "white",
    ).position.z = -0.026;
    slab(
      [
        [-0.115, 0.47 * s],
        [-0.17, 0.47 * s],
        [-0.18, 0.5 * s],
        [-0.145, 0.5 * s],
      ],
      0.012,
      "blue",
    ).position.z = -0.026;
    slab(
      [
        [-0.36, 0.01 * s],
        [-0.455, 0.01 * s],
        [-0.5, 0.18 * s],
        [-0.45, 0.18 * s],
      ],
      0.007,
      "grey",
    ).position.z = 0.018;

    const engine = part(new THREE.CylinderGeometry(0.03, 0.024, 0.12, 20), "grey");
    engine.rotation.z = -Math.PI / 2;
    engine.position.set(0.06, 0.165 * s, -0.052);
    const intake = part(new THREE.CylinderGeometry(0.023, 0.023, 0.004, 20), "dark");
    intake.rotation.z = -Math.PI / 2;
    intake.position.set(0.122, 0.165 * s, -0.052);
    const window = part(new THREE.BoxGeometry(0.03, 0.036, 0.014), "dark");
    window.position.set(0.415, 0.024 * s, 0.04);
    window.rotation.set(-0.5 * s, 0.55, 0);
  }
  const fin = slab(
    [
      [-0.33, 0.03],
      [-0.46, 0.03],
      [-0.52, 0.2],
      [-0.455, 0.2],
    ],
    0.009,
    "blue",
  );
  fin.rotation.x = Math.PI / 2;
  fin.position.y = 0.0045;
  return plane;
}

export type Pose = { at: Vec3; ahead: Vec3; roll: number; size: number };

export function createPlane() {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(FRAME.width, FRAME.height, false);
  const sky = new THREE.HemisphereLight(0xffffff, 0xb9c6d6, 3);
  const sun = new THREE.DirectionalLight(0xffffff, 2.4);
  const scene = new THREE.Scene().add(airliner(), sky, sun);
  const camera = new THREE.Camera();

  /**
   * The plane is so small next to the planet that the lens is straight around it. Projecting a step
   * along each of its axes gives its whole matrix, whatever mix of globe and flat map is on screen.
   */
  return ({ at, ahead, roll, size }: Pose, lens: Lens) => {
    const up = unit(at);
    const nose = unit(add(ahead, at, -1));
    const level = unit(cross(up, nose));
    const top = cross(nose, level);
    const left = add(scale(level, Math.cos(roll)), top, Math.sin(roll));
    const roof = cross(nose, left);

    const origin = lens.clip(at);
    const axes = [nose, left, roof].map((axis) => {
      const tip = lens.clip(add(at, axis, size));
      return tip.map((v, i) => v - origin[i]!) as Vec4;
    });
    const depth = axes.map(([, , z, w]) => z - (origin[2] / origin[3]) * w);
    const fit = (0.8 * origin[3]) / depth.reduce((a, z) => a + Math.abs(z), 0);
    const columns = axes.map(([x, y, , w], i) => [x, y, depth[i]! * fit, w]);

    camera.projectionMatrix.fromArray([...columns.flat(), origin[0], origin[1], 0, origin[3]]);
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    const facing = (v: Vec3) => [dot(v, nose), dot(v, left), dot(v, roof)] as const;
    const south = unit(add(scale(up, up[2]), [0, 0, 1], -1));
    sky.position.set(...facing(up));
    sun.position.set(...facing(add(up, south, 0.6)));
    renderer.render(scene, camera);
    return renderer.domElement;
  };
}
