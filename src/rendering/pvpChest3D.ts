import * as THREE from 'three';
import type {ProceduralTexturePack} from './textures';

export interface PvPChestRig {
  group: THREE.Group;
  update: (chestTimerSec: number, dt: number, elapsed: number, reducedMotion: boolean) => {
    lidLaunched: boolean;
    cardsReady: boolean;
    justBurst: boolean;
  };
  dispose: () => void;
}

/**
 * Ornate 3D purple-gold-quartz PvP victory treasure chest with sequenced opening animation:
 * 1. Subtle vibration -> 2. Escalating shake & energy buildup -> 3. Seam light leak
 * 4. Dramatic upward lid launch (pure visual transform) -> 5. Gold/purple/white light beams.
 */
export function buildPvPChest3D(textures: ProceduralTexturePack, isSoftwareGl: boolean): PvPChestRig {
  const group = new THREE.Group();
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];

  const g = <T extends THREE.BufferGeometry>(geo: T): T => {
    geos.push(geo);
    return geo;
  };
  const m = <T extends THREE.Material>(mat: T): T => {
    mats.push(mat);
    return mat;
  };

  const bodyMat = m(new THREE.MeshStandardMaterial({
    color: 0x3b1d5e,
    normalMap: textures.stoneNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: 0.42,
    metalness: 0.28,
  }));
  const goldMat = m(new THREE.MeshStandardMaterial({
    color: 0xe5b84b,
    normalMap: textures.metalNormal,
    roughnessMap: textures.metalRoughness,
    roughness: 0.22,
    metalness: 0.94,
  }));
  const quartzMat = m(new THREE.MeshPhysicalMaterial({
    color: 0xc084fc,
    emissive: 0x9d5cff,
    emissiveIntensity: 0.85,
    roughness: 0.12,
    metalness: 0.15,
    clearcoat: 1.0,
  }));
  const seamGlowMat = m(new THREE.MeshBasicMaterial({
    color: 0xfef08a,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }));

  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);

  // Pedestal base rim
  const basePlate = new THREE.Mesh(g(new THREE.BoxGeometry(2.38, 0.16, 1.56)), goldMat);
  basePlate.position.y = 0.08;
  bodyGroup.add(basePlate);

  // Main chest hull
  const hull = new THREE.Mesh(g(new THREE.BoxGeometry(2.16, 0.98, 1.38)), bodyMat);
  hull.position.y = 0.65;
  hull.castShadow = true;
  hull.receiveShadow = true;
  bodyGroup.add(hull);

  // Forged gold corner straps
  for (const sx of [-0.98, 0.98]) {
    const strap = new THREE.Mesh(g(new THREE.BoxGeometry(0.18, 1.04, 1.44)), goldMat);
    strap.position.set(sx, 0.65, 0);
    bodyGroup.add(strap);
  }
  const frontBand = new THREE.Mesh(g(new THREE.BoxGeometry(2.22, 0.12, 1.46)), goldMat);
  frontBand.position.y = 1.08;
  bodyGroup.add(frontBand);

  // Arcane quartz diamond clasp lock on front
  const clasp = new THREE.Mesh(g(new THREE.OctahedronGeometry(0.22, 0)), quartzMat);
  clasp.position.set(0, 1.02, 0.74);
  clasp.scale.set(0.85, 1.15, 0.5);
  bodyGroup.add(clasp);

  // Seam light leak plane inside chest top
  const innerGlow = new THREE.Mesh(g(new THREE.PlaneGeometry(2.0, 1.24)), seamGlowMat);
  innerGlow.rotation.x = -Math.PI / 2;
  innerGlow.position.set(0, 1.16, 0);
  bodyGroup.add(innerGlow);

  // Hinged lid pivot (rear edge z = -0.68)
  const lidPivot = new THREE.Group();
  lidPivot.position.set(0, 1.14, -0.68);
  bodyGroup.add(lidPivot);

  const lidBase = new THREE.Mesh(g(new THREE.CylinderGeometry(0.69, 0.69, 2.16, 16, 1, false, 0, Math.PI)), bodyMat);
  lidBase.rotation.z = Math.PI / 2;
  lidBase.rotation.y = Math.PI / 2;
  lidBase.position.set(0, 0, 0.68);
  lidBase.castShadow = true;
  lidPivot.add(lidBase);

  for (const sx of [-0.98, 0.98, 0]) {
    const band = new THREE.Mesh(g(new THREE.TorusGeometry(0.71, 0.055, 8, 22, Math.PI)), goldMat);
    band.rotation.y = Math.PI / 2;
    band.position.set(sx, 0, 0.68);
    lidPivot.add(band);
  }

  // Orbiting gold & purple energy motes
  const orbCount = 24;
  const orbPos = new Float32Array(orbCount * 3);
  const orbAngles = new Float32Array(orbCount);
  for (let i = 0; i < orbCount; i++) {
    orbAngles[i] = (i / orbCount) * Math.PI * 2;
  }
  const orbGeo = g(new THREE.BufferGeometry());
  orbGeo.setAttribute('position', new THREE.BufferAttribute(orbPos, 3));
  const orbMat = m(new THREE.PointsMaterial({
    color: 0xfacc15,
    size: 0.16,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }));
  const orbs = new THREE.Points(orbGeo, orbMat);
  group.add(orbs);

  // Soaring upward light beams revealed on lid launch
  const beamGroup = new THREE.Group();
  beamGroup.position.set(0, 1.15, 0);
  group.add(beamGroup);
  const beamConfigs = [
    {color: 0xfef08a, rTop: 1.55, rBot: 0.35, h: 7.2, rotZ: 0, rotX: 0},
    {color: 0xffffff, rTop: 0.9, rBot: 0.22, h: 7.8, rotZ: 0, rotX: 0},
    {color: 0xa855f7, rTop: 1.85, rBot: 0.4, h: 6.4, rotZ: -0.22, rotX: 0.08},
    {color: 0xd4af37, rTop: 1.6, rBot: 0.35, h: 6.6, rotZ: 0.22, rotX: -0.06},
  ];
  const beamMats: THREE.MeshBasicMaterial[] = [];
  for (const bc of beamConfigs) {
    const bm = m(new THREE.MeshBasicMaterial({
      color: bc.color,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }));
    beamMats.push(bm);
    const beam = new THREE.Mesh(g(new THREE.CylinderGeometry(bc.rTop, bc.rBot, bc.h, 14, 1, true)), bm);
    beam.position.y = bc.h * 0.5;
    beam.rotation.z = bc.rotZ;
    beam.rotation.x = bc.rotX;
    beamGroup.add(beam);
  }

  let burstFired = false;
  let innerLight: THREE.PointLight | null = null;
  if (!isSoftwareGl) {
    innerLight = new THREE.PointLight(0xfacc15, 1.2, 10, 1.6);
    innerLight.position.set(0, 1.45, 0.2);
    group.add(innerLight);
  }

  const update = (chestTimerSec: number, _dt: number, elapsed: number, reducedMotion: boolean) => {
    // Allow reduced motion to finish crisply in ~0.65s
    const t = reducedMotion ? chestTimerSec * 4.5 : chestTimerSec;
    let lidLaunched = false;
    let cardsReady = false;
    let justBurst = false;

    if (t < 0.01) {
      burstFired = false;
    }

    // Orbiting motes tighten inward as energy builds before the burst
    const buildup = Math.min(1, Math.max(0, (t - 0.5) / 1.15));
    const arr = orbGeo.attributes.position.array as Float32Array;
    for (let i = 0; i < orbCount; i++) {
      const a = orbAngles[i] + elapsed * (1.2 + buildup * 3.8);
      const radius = t >= 1.75
        ? 1.45 + Math.sin(elapsed * 2 + i) * 0.3 + Math.min(1.6, (t - 1.75) * 1.4)
        : 2.3 - buildup * 1.15;
      arr[i * 3] = Math.cos(a) * radius;
      arr[i * 3 + 1] = 0.6 + ((i % 5) * 0.32) + (t >= 1.75 ? Math.min(1.8, (t - 1.75) * 1.6) : Math.sin(a * 2) * 0.25);
      arr[i * 3 + 2] = Math.sin(a) * radius * 0.72;
    }
    orbGeo.attributes.position.needsUpdate = true;

    // Reset base transforms cleanly
    bodyGroup.position.set(0, 0, 0);
    bodyGroup.rotation.set(0, 0, 0);
    lidPivot.position.set(0, 1.14, -0.68);
    lidPivot.rotation.set(0, 0, 0);

    if (t < 0.65) {
      // Stage 1: subtle rumble vibration
      const amp = (t / 0.65) * 0.035;
      bodyGroup.position.x = Math.sin(elapsed * 42) * amp;
      bodyGroup.rotation.z = Math.cos(elapsed * 38) * amp * 0.6;
      quartzMat.emissiveIntensity = 0.9 + (t / 0.65) * 0.9;
      seamGlowMat.opacity = 0;
      for (const bm of beamMats) bm.opacity = 0;
    } else if (t < 1.35) {
      // Stage 2: escalating shake & energy convergence
      const p = (t - 0.65) / 0.7;
      const amp = 0.035 + p * 0.095;
      bodyGroup.position.x = Math.sin(elapsed * 58) * amp;
      bodyGroup.position.y = Math.abs(Math.sin(elapsed * 28)) * (0.04 + p * 0.14);
      bodyGroup.rotation.z = Math.sin(elapsed * 46) * (0.04 + p * 0.08);
      lidPivot.rotation.x = -p * 0.12;
      quartzMat.emissiveIntensity = 1.8 + p * 2.2;
      seamGlowMat.opacity = p * 0.55;
      if (innerLight) innerLight.intensity = 1.8 + p * 5.0;
    } else if (t < 1.75) {
      // Stage 3: bright light leaks from seam right before explosion
      const p = (t - 1.35) / 0.4;
      bodyGroup.position.x = Math.sin(elapsed * 72) * 0.11;
      bodyGroup.position.y = p * 0.16;
      lidPivot.rotation.x = -0.12 - p * 0.18;
      seamGlowMat.opacity = 0.55 + p * 0.45;
      quartzMat.emissiveIntensity = 4.0 + p * 2.0;
      if (innerLight) innerLight.intensity = 6.8 + p * 6.0;
    } else {
      // Stage 4 & 5: Lid launches dramatically upward/back & radiant beams erupt
      lidLaunched = true;
      if (!burstFired) {
        burstFired = true;
        justBurst = true;
      }
      const p = Math.min(1, (t - 1.75) / 0.62);
      const easeOut = 1 - Math.pow(1 - p, 3);
      // Visual upward parabolic launch & flip back (safe, zero collision)
      const launchY = Math.sin(p * Math.PI) * 1.65;
      lidPivot.position.set(0, 1.14 + launchY + easeOut * 0.35, -0.68 - easeOut * 0.68);
      lidPivot.rotation.x = -0.3 - easeOut * 2.05;
      seamGlowMat.opacity = 0.95 - Math.min(0.35, (t - 1.75) * 0.18);
      quartzMat.emissiveIntensity = 3.2;

      const beamAlpha = p < 0.35 ? p / 0.35 : 0.68 + Math.sin(elapsed * 3.5) * 0.12;
      for (let i = 0; i < beamMats.length; i++) {
        beamMats[i].opacity = beamAlpha * (i === 1 ? 0.58 : 0.36);
      }
      beamGroup.rotation.y = elapsed * 0.45;
      if (innerLight) innerLight.intensity = 11.5 + Math.sin(elapsed * 4.5) * 2.0;
      cardsReady = t >= 2.25;
    }

    return {lidLaunched, cardsReady, justBurst};
  };

  const dispose = () => {
    for (const geo of geos) geo.dispose();
    for (const mat of mats) mat.dispose();
  };

  return {group, update, dispose};
}
