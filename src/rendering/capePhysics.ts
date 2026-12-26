import * as THREE from 'three';

/**
 * Runtime state for a 2-segment (upper + lower hem) second-order spring-damper cape.
 * All angles are measured in positive "outward flare away from the character's back" radians.
 */
export interface CapeSpringState {
  upperAngle: number;
  upperVel: number;
  lowerAngle: number;
  lowerVel: number;
  upperLen: number;
  lowerLen: number;
  backOffset: number;
  baseFlare: number;
  /** Offset distance outward at the seam where the lower segment connects */
  seamCurveOut: number;
  /** +1 for heroes (face -Z, back +Z), -1 for enemies (face +Z, back -Z) */
  facingSign: 1 | -1;
}

export interface TwoSegmentCapeResult {
  capePivot: THREE.Group;
  capeLowerPivot: THREE.Group;
  capeMesh: THREE.Mesh;
  capeLowerMesh: THREE.Mesh;
  capeSpring: CapeSpringState;
  capeFacing: 1 | -1;
}

export interface CapeBuildOptions {
  /** +1 for heroes facing -Z (cape flares toward +Z), -1 for enemies facing +Z (cape flares toward -Z) */
  facingSign: 1 | -1;
  widthTop: number;
  widthMid: number;
  widthBot: number;
  upperLen: number;
  lowerLen: number;
  mountPos: [number, number, number];
  /** Horizontal distance from torso centerline to backplate/spine (used by leg collision envelope) */
  backOffset: number;
  baseFlare?: number;
  tattered?: boolean;
  material: THREE.Material;
  trimMaterial?: THREE.Material;
}

/**
 * Builds a monotonically outward-flaring draped cloth segment geometry.
 * Guaranteed NEVER to curve inward toward the legs (sign strictly matches facingSign).
 */
export function createOutwardCapeSegmentGeo(
  widthTop: number,
  widthBottom: number,
  length: number,
  facingSign: 1 | -1,
  curveBase: number,
  curveOut: number,
  tattered = false,
): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(1, length, 8, 6);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i); // -0.5 .. +0.5
    const y = pos.getY(i); // +length/2 (top) .. -length/2 (bottom)
    const t = Math.max(0, Math.min(1, (length * 0.5 - y) / length));

    const width = THREE.MathUtils.lerp(widthTop, widthBottom, t);
    let x = u * width;
    let outZ = curveBase + t * curveOut + t * t * 0.035;
    // Soft vertical pleats strictly pushed outward so folds never clip inward
    const pleat = (0.5 + 0.5 * Math.cos(u * Math.PI * 5.0)) * 0.028 * t;
    outZ += pleat;

    let newY = y;
    if (tattered && t > 0.65) {
      const edgeT = (t - 0.65) / 0.35;
      const notch = Math.pow(Math.abs(Math.sin(u * Math.PI * 4.5 + 0.6)), 1.3) * 0.14 * edgeT;
      newY += notch;
      x *= 1 + Math.sin(u * Math.PI * 6) * 0.04 * edgeT;
    }

    pos.setXYZ(i, x, newY, facingSign * outZ);
  }
  geo.translate(0, -length * 0.5, 0); // pivot cleanly at top edge
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds an articulated 2-segment cape (upper back drape + lower trailing hem) with
 * outward-only geometry and optional woven/gilded bottom trim.
 */
export function buildTwoSegmentCape(opts: CapeBuildOptions): TwoSegmentCapeResult {
  const seamCurveOut = 0.065;
  const upperGeo = createOutwardCapeSegmentGeo(
    opts.widthTop,
    opts.widthMid,
    opts.upperLen,
    opts.facingSign,
    0.015,
    seamCurveOut,
    false,
  );
  const lowerGeo = createOutwardCapeSegmentGeo(
    opts.widthMid * 0.99,
    opts.widthBot,
    opts.lowerLen,
    opts.facingSign,
    0.0,
    0.085,
    Boolean(opts.tattered),
  );

  const baseFlare = opts.baseFlare ?? 0.24;

  const capePivot = new THREE.Group();
  capePivot.position.set(opts.mountPos[0], opts.mountPos[1], opts.mountPos[2]);
  capePivot.rotation.x = -opts.facingSign * baseFlare;

  const capeMesh = new THREE.Mesh(upperGeo, opts.material);
  capeMesh.castShadow = true;
  capeMesh.receiveShadow = true;
  capePivot.add(capeMesh);

  // Subtle shoulder clasp/bar anchoring upper cape visually to armor
  if (opts.trimMaterial) {
    const claspGeo = new THREE.BoxGeometry(opts.widthTop * 1.02, 0.036, 0.036);
    const clasp = new THREE.Mesh(claspGeo, opts.trimMaterial);
    clasp.position.set(0, -0.012, opts.facingSign * 0.018);
    capePivot.add(clasp);
  }

  // Lower hinged hem segment mounted right at the bottom outer edge of upper segment
  const capeLowerPivot = new THREE.Group();
  capeLowerPivot.position.set(0, -opts.upperLen + 0.015, opts.facingSign * (0.015 + seamCurveOut + 0.035));
  capeLowerPivot.rotation.x = -opts.facingSign * 0.08;

  const capeLowerMesh = new THREE.Mesh(lowerGeo, opts.material);
  capeLowerMesh.castShadow = true;
  capeLowerMesh.receiveShadow = true;
  capeLowerPivot.add(capeLowerMesh);

  if (opts.trimMaterial && !opts.tattered) {
    const hemGeo = new THREE.BoxGeometry(opts.widthBot * 0.98, 0.028, 0.022);
    const hem = new THREE.Mesh(hemGeo, opts.trimMaterial);
    hem.position.set(0, -opts.lowerLen + 0.016, opts.facingSign * 0.125);
    capeLowerPivot.add(hem);
  }

  capePivot.add(capeLowerPivot);

  return {
    capePivot,
    capeLowerPivot,
    capeMesh,
    capeLowerMesh,
    capeFacing: opts.facingSign,
    capeSpring: {
      upperAngle: baseFlare,
      upperVel: 0,
      lowerAngle: baseFlare + 0.08,
      lowerVel: 0,
      upperLen: opts.upperLen,
      lowerLen: opts.lowerLen,
      backOffset: opts.backOffset,
      baseFlare,
      seamCurveOut: seamCurveOut + 0.05,
      facingSign: opts.facingSign,
    },
  };
}

export interface CapeStepInput {
  dt: number;
  elapsed: number;
  phaseOffset: number;
  legLRotX: number;
  legRRotX: number;
  /** Positive when moving/lunge-advancing forward toward enemy */
  forwardSpeedFactor: number;
  /** 0..1 attack swing impulse */
  swing: number;
  reducedMotion: boolean;
}

/**
 * Advances the 2-segment spring-damper cape and enforces strict analytical leg/heel collision.
 * Zero allocations — updates pivot rotations in place.
 */
export function stepCapeSpring(
  spring: CapeSpringState,
  capePivot: THREE.Group,
  capeLowerPivot: THREE.Group | undefined,
  inp: CapeStepInput,
): void {
  const f = spring.facingSign; // +1 hero (-Z fwd), -1 enemy (+Z fwd)
  const dt = Math.min(0.05, Math.max(0.001, inp.dt));

  // Detect whichever leg swings furthest BACK toward the cape (positive regardless of hero/enemy)
  const legBackAngle = Math.max(0, -f * inp.legLRotX, -f * inp.legRRotX);

  // Analytical minimum angle so upper segment clears glutes/tassets/upper thighs
  const hipEnvelope = 0.24 + Math.sin(legBackAngle) * 0.36;
  const hipClearNeeded = Math.max(0, hipEnvelope - spring.backOffset + 0.055);
  const minUpperAngle = Math.max(
    spring.baseFlare * 0.85,
    Math.asin(Math.min(0.92, hipClearNeeded / Math.max(0.25, spring.upperLen))) + 0.06,
  );

  // Compute safe static pose when prefers-reduced-motion is active
  if (inp.reducedMotion) {
    const safeU = Math.max(minUpperAngle, spring.baseFlare + 0.04);
    const legMaxZ = Math.sin(legBackAngle) * 0.78 + 0.16;
    const xAtSeam = spring.backOffset + spring.upperLen * Math.sin(safeU) + spring.seamCurveOut;
    const lowerNeed = Math.max(0, legMaxZ - xAtSeam + 0.06);
    const minLower = Math.max(safeU + 0.04, Math.asin(Math.min(0.94, lowerNeed / Math.max(0.25, spring.lowerLen))));
    spring.upperAngle = safeU;
    spring.upperVel = 0;
    spring.lowerAngle = minLower;
    spring.lowerVel = 0;
    capePivot.rotation.x = -f * safeU;
    capePivot.rotation.z = 0;
    if (capeLowerPivot) {
      capeLowerPivot.rotation.x = -f * (minLower - safeU);
      capeLowerPivot.rotation.z = 0;
    }
    return;
  }

  // Natural wind + movement lift + attack billow targets
  const wind = Math.sin(inp.elapsed * 2.4 + inp.phaseOffset) * 0.055;
  const wind2 = Math.sin(inp.elapsed * 3.1 + inp.phaseOffset - 0.85) * 0.085;
  const moveLift = inp.forwardSpeedFactor * 0.36 + inp.swing * 0.28;

  const targetUpper = THREE.MathUtils.clamp(
    spring.baseFlare + moveLift + wind,
    minUpperAngle,
    1.12,
  );

  // Upper spring-damper integration
  const kUpper = 72;
  const cUpper = 9.8;
  const accUpper = (targetUpper - spring.upperAngle) * kUpper - spring.upperVel * cUpper;
  spring.upperVel += accUpper * dt;
  spring.upperAngle += spring.upperVel * dt;

  // Hard collision barrier + elastic bounce off thighs/glutes
  if (spring.upperAngle < minUpperAngle) {
    spring.upperAngle = minUpperAngle;
    if (spring.upperVel < 0) {
      spring.upperVel = -spring.upperVel * 0.28 + 0.32;
    }
  } else if (spring.upperAngle > 1.18) {
    spring.upperAngle = 1.18;
    if (spring.upperVel > 0) spring.upperVel *= -0.15;
  }

  // Analytical minimum angle so lower hem clears calves & heels completely
  const xAtSeam =
    spring.backOffset +
    spring.upperLen * Math.sin(spring.upperAngle) +
    spring.seamCurveOut;
  const legCalfMaxZ = Math.sin(legBackAngle) * 0.80 + 0.17;
  const lowerClearNeeded = Math.max(0, legCalfMaxZ - xAtSeam + 0.07);
  const minLowerAngle = Math.max(
    spring.upperAngle + 0.02,
    Math.asin(Math.min(0.95, lowerClearNeeded / Math.max(0.25, spring.lowerLen))),
  );

  // Lower hem lags gracefully behind upper angle with ripple
  const targetLower = THREE.MathUtils.clamp(
    spring.upperAngle + 0.09 + moveLift * 0.35 + wind2,
    minLowerAngle,
    1.36,
  );

  const kLower = 54;
  const cLower = 7.6;
  const accLower = (targetLower - spring.lowerAngle) * kLower - spring.lowerVel * cLower;
  spring.lowerVel += accLower * dt;
  spring.lowerAngle += spring.lowerVel * dt;

  // Hard collision barrier + soft fabric rebound off calves/heels
  if (spring.lowerAngle < minLowerAngle) {
    spring.lowerAngle = minLowerAngle;
    if (spring.lowerVel < 0) {
      spring.lowerVel = -spring.lowerVel * 0.34 + 0.42;
    }
  } else if (spring.lowerAngle > 1.42) {
    spring.lowerAngle = 1.42;
    if (spring.lowerVel > 0) spring.lowerVel *= -0.15;
  }

  // Apply rotations: right-hand rule keeps outward flare strictly backward away from legs
  const swayZ = Math.sin(inp.elapsed * 1.9 + inp.phaseOffset) * (0.032 + inp.forwardSpeedFactor * 0.03);
  capePivot.rotation.x = -f * spring.upperAngle;
  capePivot.rotation.z = swayZ;
  if (capeLowerPivot) {
    // Relative angle to parent upper segment
    const relLower = Math.max(0.02, spring.lowerAngle - spring.upperAngle);
    capeLowerPivot.rotation.x = -f * relLower;
    capeLowerPivot.rotation.z = Math.sin(inp.elapsed * 2.5 + inp.phaseOffset - 0.7) * 0.04;
  }
}
