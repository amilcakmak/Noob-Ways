import * as THREE from 'three';
import type {GraphicsQuality} from '../core/types';
import {SHARED_GEO} from './models';
import type {SkillVfxProfile} from './vfxProfiles';

// Pre-allocated shared VFX geometries (disposed cleanly when needed; low poly for mobile 60 FPS)
const VFX_GEO = {
  slashArc: new THREE.TorusGeometry(0.95, 0.08, 6, 18, Math.PI * 1.15),
  shockRing: new THREE.RingGeometry(0.65, 1.0, 24),
  arrowShaft: new THREE.CylinderGeometry(0.035, 0.035, 1.15, 5),
  arrowHead: new THREE.ConeGeometry(0.09, 0.24, 5),
  boltSeg: new THREE.BoxGeometry(0.08, 0.08, 1.0),
  pillar: new THREE.CylinderGeometry(0.45, 0.65, 1.0, 10, 1, true),
  shard: new THREE.ConeGeometry(0.22, 0.9, 5),
};
VFX_GEO.arrowShaft.rotateX(Math.PI / 2);
VFX_GEO.arrowHead.rotateX(Math.PI / 2);

const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vMid = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _zAxis = new THREE.Vector3(0, 0, 1);
const _quat = new THREE.Quaternion();

interface PooledParticle {
  active: boolean;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  vel: THREE.Vector3;
  gravity: number;
  life: number;
  maxLife: number;
  baseScale: number;
  spin: number;
  spiralSpeed: number;
  spiralCenterX: number;
  spiralCenterZ: number;
  spiralRadius: number;
  spiralAngle: number;
}

interface PooledSlash {
  active: boolean;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  spinZ: number;
}

interface PooledRing {
  active: boolean;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  riseSpeed: number;
}

interface PooledProjectile {
  active: boolean;
  group: THREE.Group;
  bodyMesh: THREE.Mesh;
  headMesh: THREE.Mesh;
  trailMesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  start: THREE.Vector3;
  end: THREE.Vector3;
  arcHeight: number;
  t: number;
  duration: number;
  trailColor: string;
  onImpact?: {
    x: number;
    y: number;
    z: number;
    color: string;
    ringScale: number;
    count: number;
  };
}

interface PooledPillar {
  active: boolean;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  startRadius: number;
  endRadius: number;
  height: number;
}

interface PooledLightningSeg {
  active: boolean;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
}

interface PooledShard {
  active: boolean;
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  life: number;
  maxLife: number;
  targetY: number;
  maxScaleY: number;
}

const MAX_PARTICLES = 130;
const MAX_SLASHES = 18;
const MAX_RINGS = 24;
const MAX_PROJECTILES = 22;
const MAX_PILLARS = 12;
const MAX_LIGHTNING_SEGS = 48;
const MAX_SHARDS = 28;

export class CombatVfxSystem {
  public readonly group = new THREE.Group();

  private particles: PooledParticle[] = [];
  private slashes: PooledSlash[] = [];
  private rings: PooledRing[] = [];
  private projectiles: PooledProjectile[] = [];
  private pillars: PooledPillar[] = [];
  private lightningSegs: PooledLightningSeg[] = [];
  private shards: PooledShard[] = [];

  private quality: GraphicsQuality = 'high';
  private particlesEnabled = true;
  private reducedMotion = false;

  constructor() {
    this.initPools();
  }

  private initPools() {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const mat = new THREE.MeshBasicMaterial({color: 0xffffff, transparent: true, opacity: 1, depthWrite: false});
      const geo = i % 3 === 0 ? SHARED_GEO.octa : i % 3 === 1 ? SHARED_GEO.box : SHARED_GEO.ico;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.particles.push({
        active: false, mesh, mat, vel: new THREE.Vector3(), gravity: 9.0,
        life: 0, maxLife: 0.45, baseScale: 0.16, spin: 4,
        spiralSpeed: 0, spiralCenterX: 0, spiralCenterZ: 0, spiralRadius: 0, spiralAngle: 0,
      });
    }

    for (let i = 0; i < MAX_SLASHES; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false,
      });
      const mesh = new THREE.Mesh(VFX_GEO.slashArc, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.slashes.push({active: false, mesh, mat, life: 0, maxLife: 0.28, startScale: 0.6, endScale: 1.5, spinZ: 5});
    }

    for (let i = 0; i < MAX_RINGS; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false,
      });
      const mesh = new THREE.Mesh(VFX_GEO.shockRing, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      this.group.add(mesh);
      this.rings.push({active: false, mesh, mat, life: 0, maxLife: 0.45, startScale: 0.3, endScale: 2.0, riseSpeed: 0});
    }

    for (let i = 0; i < MAX_PROJECTILES; i++) {
      const mat = new THREE.MeshBasicMaterial({color: 0xffffff, transparent: true, opacity: 0.95});
      const group = new THREE.Group();
      const bodyMesh = new THREE.Mesh(SHARED_GEO.ico, mat);
      const headMesh = new THREE.Mesh(VFX_GEO.arrowHead, mat);
      headMesh.position.z = 0.56;
      const trailMesh = new THREE.Mesh(VFX_GEO.arrowShaft, mat);
      group.add(bodyMesh, headMesh, trailMesh);
      group.visible = false;
      this.group.add(group);
      this.projectiles.push({
        active: false, group, bodyMesh, headMesh, trailMesh, mat,
        start: new THREE.Vector3(), end: new THREE.Vector3(), arcHeight: 0, t: 0, duration: 0.28, trailColor: '#fff',
      });
    }

    for (let i = 0; i < MAX_PILLARS; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffffff, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false,
      });
      const mesh = new THREE.Mesh(VFX_GEO.pillar, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.pillars.push({active: false, mesh, mat, life: 0, maxLife: 0.55, startRadius: 0.8, endRadius: 1.35, height: 3.4});
    }

    for (let i = 0; i < MAX_LIGHTNING_SEGS; i++) {
      const mat = new THREE.MeshBasicMaterial({color: 0xffffff, transparent: true, opacity: 0.95, depthWrite: false});
      const mesh = new THREE.Mesh(VFX_GEO.boltSeg, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.lightningSegs.push({active: false, mesh, mat, life: 0, maxLife: 0.22});
    }

    for (let i = 0; i < MAX_SHARDS; i++) {
      const mat = new THREE.MeshBasicMaterial({color: 0xffffff, transparent: true, opacity: 0.88, depthWrite: false});
      const mesh = new THREE.Mesh(VFX_GEO.shard, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.shards.push({active: false, mesh, mat, life: 0, maxLife: 0.55, targetY: 0.45, maxScaleY: 1.4});
    }
  }

  configure(quality: GraphicsQuality, particlesEnabled: boolean, reducedMotion: boolean) {
    this.quality = quality;
    this.particlesEnabled = particlesEnabled;
    this.reducedMotion = reducedMotion;
  }

  private budgetScale(): number {
    if (!this.particlesEnabled) return 0;
    if (this.reducedMotion) return 0.35;
    if (this.quality === 'low') return 0.45;
    if (this.quality === 'medium') return 0.75;
    return 1.0;
  }

  /** Spawns a burst of physics particles at (x, y, z). */
  spawnParticles(
    x: number,
    y: number,
    z: number,
    color: string,
    count: number,
    opts?: {speed?: number; lift?: number; gravity?: number; scale?: number; life?: number; spiral?: boolean},
  ) {
    const scaleFactor = this.budgetScale();
    if (scaleFactor <= 0) return;
    const actual = Math.max(1, Math.round(count * scaleFactor));
    const speed = opts?.speed ?? 4.2;
    const lift = opts?.lift ?? 2.6;
    const gravity = opts?.gravity ?? 9.2;
    const baseScale = opts?.scale ?? 0.16;
    const maxLife = opts?.life ?? 0.46;

    let spawned = 0;
    for (let i = 0; i < this.particles.length && spawned < actual; i++) {
      const p = this.particles[i];
      if (p.active) continue;
      p.active = true;
      p.mat.color.set(color);
      p.mat.opacity = 0.95;
      p.mesh.visible = true;
      p.mesh.position.set(x + (Math.random() - 0.5) * 0.25, y, z + (Math.random() - 0.5) * 0.25);
      p.baseScale = baseScale * (0.75 + Math.random() * 0.55);
      p.mesh.scale.setScalar(p.baseScale);
      p.life = maxLife * (0.8 + Math.random() * 0.35);
      p.maxLife = p.life;
      p.gravity = opts?.spiral ? 0 : gravity;
      p.spin = (Math.random() - 0.5) * 10;

      if (opts?.spiral) {
        p.spiralSpeed = 4.5 + Math.random() * 2.5;
        p.spiralCenterX = x;
        p.spiralCenterZ = z;
        p.spiralRadius = 0.35 + Math.random() * 0.65;
        p.spiralAngle = Math.random() * Math.PI * 2;
        p.vel.set(0, lift + Math.random() * 2.2, 0);
      } else {
        p.spiralSpeed = 0;
        const angle = Math.random() * Math.PI * 2;
        const mag = speed * (0.4 + Math.random() * 0.7);
        p.vel.set(Math.cos(angle) * mag, lift * (0.5 + Math.random() * 0.8), Math.sin(angle) * mag);
      }
      spawned += 1;
    }
  }

  spawnSlash(
    x: number,
    y: number,
    z: number,
    color: string,
    opts?: {rotX?: number; rotY?: number; rotZ?: number; startScale?: number; endScale?: number; duration?: number; spinZ?: number},
  ) {
    if (this.reducedMotion && !this.particlesEnabled) return;
    const s = this.slashes.find((it) => !it.active);
    if (!s) return;
    s.active = true;
    s.mat.color.set(color);
    s.mat.opacity = 0.92;
    s.mesh.visible = true;
    s.mesh.position.set(x, y, z);
    s.mesh.rotation.set(opts?.rotX ?? Math.PI * 0.5, opts?.rotY ?? 0, opts?.rotZ ?? (Math.random() - 0.5) * 0.8);
    s.startScale = opts?.startScale ?? 0.65;
    s.endScale = opts?.endScale ?? 1.45;
    s.mesh.scale.setScalar(s.startScale);
    s.life = opts?.duration ?? 0.28;
    s.maxLife = s.life;
    s.spinZ = opts?.spinZ ?? 5.5;
  }

  spawnRing(
    x: number,
    y: number,
    z: number,
    color: string,
    opts?: {startScale?: number; endScale?: number; duration?: number; riseSpeed?: number; vertical?: boolean; opacity?: number},
  ) {
    const r = this.rings.find((it) => !it.active);
    if (!r) return;
    r.active = true;
    r.mat.color.set(color);
    r.mat.opacity = opts?.opacity ?? 0.85;
    r.mesh.visible = true;
    r.mesh.position.set(x, y, z);
    r.mesh.rotation.set(opts?.vertical ? 0 : -Math.PI / 2, 0, 0);
    r.startScale = opts?.startScale ?? 0.35;
    r.endScale = opts?.endScale ?? 2.0;
    r.mesh.scale.setScalar(r.startScale);
    r.life = opts?.duration ?? 0.45;
    r.maxLife = r.life;
    r.riseSpeed = opts?.riseSpeed ?? 0;
  }

  spawnPillar(
    x: number,
    z: number,
    color: string,
    opts?: {startRadius?: number; endRadius?: number; height?: number; duration?: number; opacity?: number},
  ) {
    const p = this.pillars.find((it) => !it.active);
    if (!p) return;
    p.active = true;
    p.mat.color.set(color);
    p.mat.opacity = opts?.opacity ?? 0.52;
    p.mesh.visible = true;
    p.height = opts?.height ?? 3.6;
    p.startRadius = opts?.startRadius ?? 0.8;
    p.endRadius = opts?.endRadius ?? 1.25;
    p.mesh.position.set(x, p.height * 0.5, z);
    p.mesh.scale.set(p.startRadius, p.height, p.startRadius);
    p.life = opts?.duration ?? 0.52;
    p.maxLife = p.life;
  }

  spawnProjectile(
    from: THREE.Vector3,
    to: THREE.Vector3,
    color: string,
    kind: 'arrow' | 'orb' | 'meteor' | 'soul',
    opts?: {duration?: number; arcHeight?: number; impactRingScale?: number; impactCount?: number},
  ) {
    if (this.reducedMotion) {
      this.spawnRing(to.x, 0.2, to.z, color, {startScale: 0.25, endScale: opts?.impactRingScale ?? 1.1, duration: 0.3});
      return;
    }
    const pr = this.projectiles.find((it) => !it.active);
    if (!pr) return;
    pr.active = true;
    pr.mat.color.set(color);
    pr.mat.opacity = 0.96;
    pr.start.copy(from);
    pr.end.copy(to);
    pr.t = 0;
    pr.duration = opts?.duration ?? (kind === 'arrow' ? 0.22 : kind === 'meteor' ? 0.36 : 0.28);
    pr.arcHeight = opts?.arcHeight ?? (kind === 'arrow' ? 0.45 : kind === 'meteor' ? 0.6 : 0.2);
    pr.trailColor = color;
    pr.onImpact = {
      x: to.x,
      y: Math.max(0.25, to.y),
      z: to.z,
      color,
      ringScale: opts?.impactRingScale ?? 1.15,
      count: opts?.impactCount ?? 7,
    };

    const isArrow = kind === 'arrow';
    const isOrb = kind === 'orb' || kind === 'soul';
    pr.headMesh.visible = isArrow;
    pr.trailMesh.visible = isArrow;
    pr.bodyMesh.visible = !isArrow;
    if (!isArrow) {
      pr.bodyMesh.scale.setScalar(kind === 'meteor' ? 0.56 : isOrb ? 0.34 : 0.28);
    }
    pr.group.position.copy(from);
    pr.group.visible = true;
  }

  spawnLightningBolt(from: THREE.Vector3, to: THREE.Vector3, color: string, branches = 2) {
    const segCount = this.quality === 'low' ? 4 : 6;
    let prev = _vA.copy(from);
    for (let i = 1; i <= segCount; i++) {
      const alpha = i / segCount;
      const jitter = i === segCount ? 0 : 0.38;
      const nx = THREE.MathUtils.lerp(from.x, to.x, alpha) + (Math.random() - 0.5) * jitter;
      const ny = THREE.MathUtils.lerp(from.y, to.y, alpha) + (Math.random() - 0.5) * jitter;
      const nz = THREE.MathUtils.lerp(from.z, to.z, alpha) + (Math.random() - 0.5) * jitter;
      _vB.set(nx, ny, nz);
      this.placeLightningSegment(prev, _vB, color, 0.24, 0.08);
      if (branches > 0 && i >= 2 && i < segCount && Math.random() < 0.7) {
        const bx = nx + (Math.random() - 0.5) * 0.95;
        const by = ny + (Math.random() - 0.5) * 0.75;
        const bz = nz + (Math.random() - 0.5) * 0.95;
        _vMid.set(bx, by, bz);
        this.placeLightningSegment(_vB, _vMid, color, 0.18, 0.045);
        branches -= 1;
      }
      prev = _vA.set(nx, ny, nz);
    }
  }

  private placeLightningSegment(a: THREE.Vector3, b: THREE.Vector3, color: string, life: number, thickness: number) {
    const seg = this.lightningSegs.find((it) => !it.active);
    if (!seg) return;
    seg.active = true;
    seg.mat.color.set(color);
    seg.mat.opacity = 1;
    seg.life = life;
    seg.maxLife = life;
    const len = Math.max(0.05, a.distanceTo(b));
    seg.mesh.position.set((a.x + b.x) * 0.5, (a.y + b.y) * 0.5, (a.z + b.z) * 0.5);
    _vMid.subVectors(b, a).normalize();
    _quat.setFromUnitVectors(_zAxis, _vMid);
    seg.mesh.quaternion.copy(_quat);
    seg.mesh.scale.set(thickness / 0.08, thickness / 0.08, len);
    seg.mesh.visible = true;
  }

  spawnShards(x: number, z: number, color: string, count: number, maxScaleY = 1.4) {
    if (this.reducedMotion) return;
    const actual = this.quality === 'low' ? Math.max(2, Math.round(count * 0.5)) : count;
    let spawned = 0;
    for (let i = 0; i < this.shards.length && spawned < actual; i++) {
      const s = this.shards[i];
      if (s.active) continue;
      s.active = true;
      s.mat.color.set(color);
      s.mat.opacity = 0.88;
      const angle = (spawned / actual) * Math.PI * 2 + Math.random() * 0.4;
      const rad = 0.4 + Math.random() * 0.7;
      s.mesh.position.set(x + Math.cos(angle) * rad, 0.01, z + Math.sin(angle) * rad);
      s.mesh.rotation.set((Math.random() - 0.5) * 0.35, Math.random() * Math.PI, (Math.random() - 0.5) * 0.35);
      s.maxScaleY = maxScaleY * (0.7 + Math.random() * 0.5);
      s.targetY = s.maxScaleY * 0.42;
      s.mesh.scale.set(0.85, 0.05, 0.85);
      s.life = 0.55;
      s.maxLife = 0.55;
      s.mesh.visible = true;
      spawned += 1;
    }
  }

  /** Distinct teleport burst triggered once a hero reaches the exit portal. */
  spawnTeleportBurst(x: number, z: number, color: string, accent: string) {
    if (this.reducedMotion) {
      this.spawnRing(x, 0.8, z, color, {startScale: 0.45, endScale: 1.8, duration: 0.42, riseSpeed: 0.6, opacity: 0.75});
      return;
    }
    this.spawnPillar(x, z, color, {startRadius: 0.55, endRadius: 1.15, height: 3.8, duration: 0.48, opacity: 0.62});
    this.spawnRing(x, 0.15, z, color, {startScale: 0.35, endScale: 2.1, duration: 0.48, riseSpeed: 2.6, opacity: 0.9});
    this.spawnRing(x, 0.85, z, accent, {startScale: 0.25, endScale: 1.55, duration: 0.42, riseSpeed: 3.4, opacity: 0.85});
    this.spawnParticles(x, 0.4, z, color, 12, {lift: 3.2, spiral: true, life: 0.52, scale: 0.14});
    this.spawnParticles(x, 0.7, z, accent, 8, {lift: 4.0, spiral: true, life: 0.45, scale: 0.11});
  }

  /** Main dispatcher: plays hero- & skill-specific visual FX synced to combat actions. */
  playSkillVfx(profile: SkillVfxProfile, casterPos: THREE.Vector3, targetPositions: THREE.Vector3[]) {
    if (targetPositions.length === 0) return;

    const cOrigin = _vA.set(casterPos.x, 1.3, casterPos.z);

    // Self / Ally support & heal effects
    if (profile.isSupport) {
      for (const tp of targetPositions) {
        if (profile.pattern === 'heal_pillar') {
          this.spawnPillar(tp.x, tp.z, profile.primaryColor, {startRadius: 0.7, endRadius: 1.15, height: 3.5, duration: 0.55});
          this.spawnRing(tp.x, 0.18, tp.z, profile.accentColor, {startScale: 0.4, endScale: 1.55, duration: 0.5, riseSpeed: 1.8});
          this.spawnParticles(tp.x, 0.5, tp.z, profile.primaryColor, profile.particleCount, {lift: 2.5, spiral: true, life: 0.55});
        } else if (profile.pattern === 'heal_sanctuary') {
          this.spawnRing(tp.x, 0.15, tp.z, profile.primaryColor, {startScale: 0.5, endScale: profile.ringScale, duration: 0.65, riseSpeed: 0.5});
          this.spawnPillar(tp.x, tp.z, profile.secondaryColor, {startRadius: 0.85, endRadius: 1.4, height: 4.2, duration: 0.6, opacity: 0.45});
          this.spawnParticles(tp.x, 0.5, tp.z, profile.primaryColor, Math.round(profile.particleCount * 0.55), {lift: 2.8, spiral: true, life: 0.6});
        } else if (profile.pattern === 'shield_dome') {
          this.spawnRing(tp.x, 0.9, tp.z, profile.primaryColor, {startScale: 0.4, endScale: profile.ringScale * 0.9, duration: 0.48});
          this.spawnRing(tp.x, 0.18, tp.z, profile.secondaryColor, {startScale: 0.35, endScale: profile.ringScale, duration: 0.52, riseSpeed: 0.8});
          this.spawnParticles(tp.x, 1.0, tp.z, profile.accentColor, profile.particleCount, {speed: 2.5, lift: 1.8, gravity: 2, life: 0.44});
        } else if (profile.pattern === 'shadow_veil') {
          this.spawnRing(tp.x, 0.25, tp.z, profile.primaryColor, {startScale: 0.45, endScale: profile.ringScale, duration: 0.5, riseSpeed: 2.1});
          this.spawnParticles(tp.x, 0.5, tp.z, profile.secondaryColor, profile.particleCount, {lift: 2.4, spiral: true, life: 0.5});
        } else {
          // buff_ring
          this.spawnRing(tp.x, 0.2, tp.z, profile.primaryColor, {startScale: 0.4, endScale: profile.ringScale, duration: 0.5, riseSpeed: 0.9});
          this.spawnParticles(tp.x, 0.6, tp.z, profile.secondaryColor, profile.particleCount, {lift: 2.6, spiral: true, life: 0.46});
        }
      }
      return;
    }

    // Center position for AoE rings
    let cx = 0;
    let cz = 0;
    for (const tp of targetPositions) {
      cx += tp.x;
      cz += tp.z;
    }
    cx /= targetPositions.length;
    cz /= targetPositions.length;

    // Offensive patterns
    switch (profile.pattern) {
      case 'slash_single': {
        for (const tp of targetPositions) {
          this.spawnSlash(tp.x, 1.15, tp.z + 0.3, profile.primaryColor, {
            rotX: Math.PI * 0.45, rotZ: (Math.random() - 0.5) * 1.1, startScale: 0.6, endScale: 1.45, duration: 0.26,
          });
          this.spawnParticles(tp.x, 1.15, tp.z, profile.accentColor, profile.particleCount, {speed: 4.5, lift: 2.2});
        }
        break;
      }
      case 'slash_cleave': {
        this.spawnSlash(cx, 1.05, cz + 0.4, profile.primaryColor, {
          rotX: Math.PI * 0.5, startScale: 1.0, endScale: 2.75, duration: 0.34, spinZ: 7.5,
        });
        this.spawnRing(cx, 0.16, cz, profile.secondaryColor, {startScale: 0.5, endScale: profile.ringScale, duration: 0.42});
        for (const tp of targetPositions) {
          this.spawnParticles(tp.x, 1.05, tp.z, profile.primaryColor, Math.round(profile.particleCount * 0.7), {speed: 4.6, lift: 2.0});
        }
        break;
      }
      case 'slash_vertical': {
        for (const tp of targetPositions) {
          this.spawnSlash(tp.x, 1.25, tp.z + 0.2, profile.primaryColor, {
            rotX: 0, rotY: Math.PI * 0.5, rotZ: 0.2, startScale: 0.75, endScale: 1.65, duration: 0.3, spinZ: -6,
          });
          this.spawnRing(tp.x, 0.14, tp.z, profile.secondaryColor, {startScale: 0.35, endScale: profile.ringScale, duration: 0.4});
          this.spawnParticles(tp.x, 1.0, tp.z, profile.secondaryColor, profile.particleCount, {speed: 3.8, lift: 3.4, gravity: 7.5});
        }
        break;
      }
      case 'slash_twin_x': {
        for (const tp of targetPositions) {
          this.spawnSlash(tp.x, 1.15, tp.z + 0.25, profile.primaryColor, {rotX: 0.3, rotZ: 0.7, startScale: 0.55, endScale: 1.25, duration: 0.22});
          this.spawnSlash(tp.x, 1.15, tp.z + 0.25, profile.secondaryColor, {rotX: 0.3, rotZ: -0.7, startScale: 0.55, endScale: 1.25, duration: 0.24});
          this.spawnParticles(tp.x, 1.1, tp.z, profile.primaryColor, profile.particleCount, {speed: 3.6, lift: 2.2});
        }
        break;
      }
      case 'slash_flurry': {
        for (const tp of targetPositions) {
          for (let k = 0; k < 3; k++) {
            this.spawnSlash(
              tp.x + (k - 1) * 0.28,
              1.05 + (k % 2) * 0.28,
              tp.z + 0.28,
              k === 1 ? profile.secondaryColor : profile.primaryColor,
              {rotX: 0.4 + k * 0.25, rotZ: -0.8 + k * 0.85, startScale: 0.5, endScale: 1.35, duration: 0.22 + k * 0.06},
            );
          }
          this.spawnParticles(tp.x, 1.15, tp.z, profile.accentColor, profile.particleCount, {speed: 5.0, lift: 2.4});
        }
        break;
      }
      case 'slash_cross_ult': {
        this.spawnSlash(cx, 1.3, cz + 0.3, profile.primaryColor, {rotX: 0.35, rotZ: 0.75, startScale: 1.1, endScale: 2.9, duration: 0.42});
        this.spawnSlash(cx, 1.3, cz + 0.3, profile.secondaryColor, {rotX: 0.35, rotZ: -0.75, startScale: 1.1, endScale: 2.9, duration: 0.44});
        this.spawnRing(cx, 0.16, cz, profile.primaryColor, {startScale: 0.5, endScale: profile.ringScale, duration: 0.55});
        this.spawnParticles(cx, 1.2, cz, profile.accentColor, profile.particleCount, {speed: 6.0, lift: 3.5});
        break;
      }
      case 'shadow_ult': {
        for (const tp of targetPositions) {
          this.spawnPillar(tp.x, tp.z, profile.secondaryColor, {startRadius: 0.45, endRadius: 1.2, height: 3.6, duration: 0.44, opacity: 0.52});
          this.spawnSlash(tp.x, 1.2, tp.z + 0.2, profile.primaryColor, {rotX: 0.2, rotZ: 0.85, startScale: 0.8, endScale: 1.95, duration: 0.32});
          this.spawnSlash(tp.x, 1.2, tp.z + 0.2, profile.accentColor, {rotX: 0.2, rotZ: -0.85, startScale: 0.8, endScale: 1.95, duration: 0.34});
          this.spawnRing(tp.x, 0.14, tp.z, profile.primaryColor, {startScale: 0.35, endScale: profile.ringScale, duration: 0.5});
          this.spawnParticles(tp.x, 1.0, tp.z, profile.primaryColor, profile.particleCount, {speed: 5.5, lift: 3.2});
        }
        break;
      }
      case 'hammer_smash': {
        for (const tp of targetPositions) {
          this.spawnRing(tp.x, 0.12, tp.z, profile.secondaryColor, {startScale: 0.35, endScale: profile.ringScale, duration: 0.36});
          this.spawnParticles(tp.x, 0.85, tp.z, profile.primaryColor, profile.particleCount, {speed: 4.5, lift: 3.0, gravity: 11});
        }
        break;
      }
      case 'hammer_slam': {
        for (const tp of targetPositions) {
          this.spawnRing(tp.x, 0.14, tp.z, profile.primaryColor, {startScale: 0.3, endScale: profile.ringScale, duration: 0.46});
          this.spawnShards(tp.x, tp.z, profile.primaryColor, 5, 0.95);
          this.spawnParticles(tp.x, 0.45, tp.z, profile.secondaryColor, profile.particleCount, {speed: 5.0, lift: 3.8, gravity: 12});
        }
        break;
      }
      case 'hammer_quake': {
        this.spawnRing(cx, 0.14, cz, profile.primaryColor, {startScale: 0.5, endScale: profile.ringScale, duration: 0.62});
        this.spawnRing(cx, 0.26, cz, profile.accentColor, {startScale: 0.35, endScale: profile.ringScale * 0.72, duration: 0.52});
        this.spawnShards(cx, cz, profile.primaryColor, 8, 1.35);
        this.spawnParticles(cx, 0.6, cz, profile.primaryColor, profile.particleCount, {speed: 6.2, lift: 4.4, gravity: 12});
        break;
      }
      case 'arrow_shot':
      case 'arrow_snipe': {
        for (const tp of targetPositions) {
          this.spawnProjectile(cOrigin, new THREE.Vector3(tp.x, 1.15, tp.z), profile.primaryColor, 'arrow', {
            duration: profile.pattern === 'arrow_snipe' ? 0.17 : 0.22,
            arcHeight: profile.pattern === 'arrow_snipe' ? 0.18 : 0.48,
            impactRingScale: profile.ringScale,
            impactCount: profile.particleCount,
          });
        }
        break;
      }
      case 'arrow_volley':
      case 'arrow_storm': {
        const rainCount = profile.pattern === 'arrow_storm' ? 2 : 1;
        for (const tp of targetPositions) {
          for (let r = 0; r < rainCount; r++) {
            const skyOrigin = new THREE.Vector3(
              tp.x + (Math.random() - 0.5) * 1.1,
              5.8 + r * 1.3,
              tp.z + 1.6 + Math.random() * 0.8,
            );
            this.spawnProjectile(skyOrigin, new THREE.Vector3(tp.x, 0.45, tp.z), r % 2 === 0 ? profile.primaryColor : profile.secondaryColor, 'arrow', {
              duration: 0.24 + r * 0.08,
              arcHeight: 0.25,
              impactRingScale: profile.ringScale * 0.65,
              impactCount: Math.round(profile.particleCount * 0.45),
            });
          }
        }
        if (profile.pattern === 'arrow_storm') {
          this.spawnRing(cx, 0.15, cz, profile.accentColor, {startScale: 0.6, endScale: profile.ringScale, duration: 0.55});
        }
        break;
      }
      case 'orb_bolt':
      case 'enemy_hex': {
        for (const tp of targetPositions) {
          this.spawnProjectile(cOrigin, new THREE.Vector3(tp.x, 1.15, tp.z), profile.primaryColor, 'orb', {
            duration: 0.26,
            arcHeight: 0.35,
            impactRingScale: profile.ringScale,
            impactCount: profile.particleCount,
          });
        }
        break;
      }
      case 'meteor_drop': {
        const sky = new THREE.Vector3(cx + 2.4, 7.6, cz + 1.8);
        this.spawnProjectile(sky, new THREE.Vector3(cx, 0.35, cz), profile.secondaryColor, 'meteor', {
          duration: 0.34,
          arcHeight: 0.2,
          impactRingScale: profile.ringScale,
          impactCount: profile.particleCount,
        });
        this.spawnRing(cx, 0.14, cz, profile.primaryColor, {startScale: 0.5, endScale: profile.ringScale, duration: 0.6});
        break;
      }
      case 'frost_shards': {
        this.spawnRing(cx, 0.15, cz, profile.primaryColor, {startScale: 0.4, endScale: profile.ringScale, duration: 0.56});
        for (const tp of targetPositions) {
          this.spawnShards(tp.x, tp.z, profile.primaryColor, 4, 1.45);
          this.spawnParticles(tp.x, 1.0, tp.z, profile.accentColor, Math.round(profile.particleCount * 0.6), {speed: 3.4, lift: 2.2, gravity: 3.5});
        }
        break;
      }
      case 'lightning_arc': {
        for (const tp of targetPositions) {
          const tPos = new THREE.Vector3(tp.x, 1.25, tp.z);
          this.spawnLightningBolt(cOrigin, tPos, profile.primaryColor, 3);
          this.spawnRing(tp.x, 0.25, tp.z, profile.secondaryColor, {startScale: 0.3, endScale: profile.ringScale, duration: 0.34});
          this.spawnParticles(tp.x, 1.2, tp.z, profile.accentColor, profile.particleCount, {speed: 5.5, lift: 2.5, gravity: 4});
        }
        break;
      }
      case 'arcane_cataclysm': {
        this.spawnRing(cx, 0.16, cz, profile.primaryColor, {startScale: 0.6, endScale: profile.ringScale, duration: 0.7});
        this.spawnPillar(cx, cz, profile.primaryColor, {startRadius: 1.0, endRadius: 1.9, height: 5.0, duration: 0.55, opacity: 0.42});
        const sky = new THREE.Vector3(cx - 2.0, 8.0, cz + 1.5);
        this.spawnProjectile(sky, new THREE.Vector3(cx, 0.4, cz), profile.secondaryColor, 'meteor', {
          duration: 0.32, impactRingScale: 2.2, impactCount: 16,
        });
        for (const tp of targetPositions) {
          this.spawnLightningBolt(new THREE.Vector3(tp.x, 5.4, tp.z), new THREE.Vector3(tp.x, 0.4, tp.z), profile.accentColor, 2);
        }
        this.spawnParticles(cx, 1.2, cz, profile.primaryColor, profile.particleCount, {speed: 6.2, lift: 4.0, gravity: 5});
        break;
      }
      case 'smite_lance':
      case 'judgment_pillar': {
        for (const tp of targetPositions) {
          this.spawnPillar(tp.x, tp.z, profile.primaryColor, {startRadius: 0.55, endRadius: 1.15, height: 5.2, duration: 0.46, opacity: 0.68});
          this.spawnRing(tp.x, 0.16, tp.z, profile.secondaryColor, {startScale: 0.35, endScale: profile.ringScale, duration: 0.46});
          this.spawnParticles(tp.x, 1.2, tp.z, profile.accentColor, profile.particleCount, {speed: 4.2, lift: 3.4, gravity: 5});
        }
        break;
      }
      case 'solar_nova': {
        this.spawnPillar(cx, cz, profile.primaryColor, {startRadius: 0.9, endRadius: 2.2, height: 5.2, duration: 0.6, opacity: 0.52});
        this.spawnRing(cx, 0.2, cz, profile.secondaryColor, {startScale: 0.45, endScale: profile.ringScale, duration: 0.62});
        this.spawnRing(casterPos.x, 0.2, casterPos.z, profile.primaryColor, {startScale: 0.4, endScale: 2.2, duration: 0.52, riseSpeed: 1.1});
        this.spawnParticles(cx, 1.1, cz, profile.accentColor, profile.particleCount, {speed: 6.0, lift: 3.5, gravity: 4});
        break;
      }
      case 'soul_bolt': {
        for (const tp of targetPositions) {
          this.spawnProjectile(cOrigin, new THREE.Vector3(tp.x, 1.15, tp.z), profile.primaryColor, 'soul', {
            duration: 0.26, arcHeight: 0.25, impactRingScale: profile.ringScale, impactCount: profile.particleCount,
          });
          // Return wisp (life-steal visual)
          this.spawnProjectile(new THREE.Vector3(tp.x, 1.1, tp.z), cOrigin, profile.accentColor, 'soul', {
            duration: 0.42, arcHeight: 0.8, impactRingScale: 0.6, impactCount: 3,
          });
        }
        break;
      }
      case 'soul_siphon': {
        for (const tp of targetPositions) {
          this.spawnLightningBolt(new THREE.Vector3(tp.x, 1.15, tp.z), cOrigin, profile.primaryColor, 1);
          this.spawnPillar(tp.x, tp.z, profile.primaryColor, {startRadius: 0.45, endRadius: 0.9, height: 3.0, duration: 0.45, opacity: 0.48});
          this.spawnParticles(tp.x, 1.0, tp.z, profile.secondaryColor, profile.particleCount, {lift: 2.8, spiral: true, life: 0.5});
        }
        break;
      }
      case 'wraith_wave': {
        this.spawnRing(cx, 0.18, cz, profile.primaryColor, {startScale: 0.5, endScale: profile.ringScale, duration: 0.55});
        for (const tp of targetPositions) {
          this.spawnShards(tp.x, tp.z, profile.primaryColor, 3, 1.25);
          this.spawnParticles(tp.x, 1.0, tp.z, profile.accentColor, Math.round(profile.particleCount * 0.6), {lift: 2.5, spiral: true, life: 0.48});
        }
        break;
      }
      case 'necrotic_storm': {
        this.spawnRing(cx, 0.16, cz, profile.primaryColor, {startScale: 0.55, endScale: profile.ringScale, duration: 0.66});
        this.spawnPillar(cx, cz, profile.secondaryColor, {startRadius: 0.9, endRadius: 1.85, height: 4.8, duration: 0.58, opacity: 0.45});
        for (const tp of targetPositions) {
          this.spawnLightningBolt(new THREE.Vector3(tp.x, 1.2, tp.z), cOrigin, profile.primaryColor, 1);
        }
        this.spawnParticles(cx, 0.8, cz, profile.accentColor, profile.particleCount, {lift: 3.4, spiral: true, life: 0.62});
        break;
      }
      case 'enemy_boss_aoe': {
        this.spawnRing(cx, 0.18, cz, profile.primaryColor, {startScale: 0.45, endScale: profile.ringScale, duration: 0.52});
        this.spawnParticles(cx, 1.1, cz, profile.secondaryColor, profile.particleCount, {speed: 5.2, lift: 2.8});
        break;
      }
      default: {
        // enemy_strike
        for (const tp of targetPositions) {
          this.spawnSlash(tp.x, 1.1, tp.z - 0.25, profile.primaryColor, {
            rotX: Math.PI * 0.4, rotZ: (Math.random() - 0.5) * 0.8, startScale: 0.45, endScale: 1.1, duration: 0.22,
          });
          this.spawnParticles(tp.x, 1.1, tp.z, profile.primaryColor, profile.particleCount, {speed: 3.8, lift: 2.0});
        }
      }
    }
  }

  update(dt: number) {
    // Particles
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      const ratio = p.life / p.maxLife;
      if (p.spiralSpeed > 0) {
        p.spiralAngle += p.spiralSpeed * dt;
        const rad = p.spiralRadius * (0.4 + 0.6 * ratio);
        p.mesh.position.x = p.spiralCenterX + Math.cos(p.spiralAngle) * rad;
        p.mesh.position.z = p.spiralCenterZ + Math.sin(p.spiralAngle) * rad;
        p.mesh.position.y += p.vel.y * dt;
      } else {
        p.vel.y -= p.gravity * dt;
        p.mesh.position.addScaledVector(p.vel, dt);
      }
      p.mesh.rotation.x += p.spin * dt;
      p.mesh.rotation.y += p.spin * 0.7 * dt;
      p.mesh.scale.setScalar(Math.max(0.01, p.baseScale * ratio));
      p.mat.opacity = Math.min(1, ratio * 1.25);
    }

    // Slashes
    for (let i = 0; i < this.slashes.length; i++) {
      const s = this.slashes[i];
      if (!s.active) continue;
      s.life -= dt;
      if (s.life <= 0) {
        s.active = false;
        s.mesh.visible = false;
        continue;
      }
      const t = 1 - s.life / s.maxLife;
      const sc = THREE.MathUtils.lerp(s.startScale, s.endScale, t);
      s.mesh.scale.setScalar(sc);
      s.mesh.rotation.z += s.spinZ * dt;
      s.mat.opacity = (1 - t) * 0.92;
    }

    // Rings
    for (let i = 0; i < this.rings.length; i++) {
      const r = this.rings[i];
      if (!r.active) continue;
      r.life -= dt;
      if (r.life <= 0) {
        r.active = false;
        r.mesh.visible = false;
        continue;
      }
      const t = 1 - r.life / r.maxLife;
      const easeOut = 1 - (1 - t) * (1 - t);
      r.mesh.scale.setScalar(THREE.MathUtils.lerp(r.startScale, r.endScale, easeOut));
      r.mesh.position.y += r.riseSpeed * dt;
      r.mat.opacity = (1 - t) * 0.88;
    }

    // Projectiles
    for (let i = 0; i < this.projectiles.length; i++) {
      const pr = this.projectiles[i];
      if (!pr.active) continue;
      pr.t += dt / pr.duration;
      if (pr.t >= 1) {
        pr.active = false;
        pr.group.visible = false;
        if (pr.onImpact) {
          this.spawnRing(pr.onImpact.x, 0.18, pr.onImpact.z, pr.onImpact.color, {
            startScale: 0.25, endScale: pr.onImpact.ringScale, duration: 0.34,
          });
          this.spawnParticles(pr.onImpact.x, pr.onImpact.y, pr.onImpact.z, pr.onImpact.color, pr.onImpact.count, {
            speed: 4.2, lift: 2.3,
          });
          pr.onImpact = undefined;
        }
        continue;
      }
      const u = pr.t;
      const nx = THREE.MathUtils.lerp(pr.start.x, pr.end.x, u);
      const ny = THREE.MathUtils.lerp(pr.start.y, pr.end.y, u) + Math.sin(u * Math.PI) * pr.arcHeight;
      const nz = THREE.MathUtils.lerp(pr.start.z, pr.end.z, u);
      _vA.set(nx - pr.group.position.x, ny - pr.group.position.y, nz - pr.group.position.z);
      pr.group.position.set(nx, ny, nz);
      if (_vA.lengthSq() > 0.0001) {
        _vB.copy(pr.group.position).add(_vA);
        pr.group.lookAt(_vB);
      }
      // Subtle motion trail spark
      if (this.particlesEnabled && !this.reducedMotion && Math.random() < 0.55) {
        this.spawnParticles(nx, ny, nz, pr.trailColor, 1, {speed: 0.5, lift: 0.2, gravity: 0.5, scale: 0.09, life: 0.18});
      }
    }

    // Pillars
    for (let i = 0; i < this.pillars.length; i++) {
      const p = this.pillars[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      const t = 1 - p.life / p.maxLife;
      const rad = THREE.MathUtils.lerp(p.startRadius, p.endRadius, t);
      p.mesh.scale.set(rad, p.height, rad);
      p.mat.opacity = (1 - t) * 0.58;
    }

    // Lightning segments
    for (let i = 0; i < this.lightningSegs.length; i++) {
      const seg = this.lightningSegs[i];
      if (!seg.active) continue;
      seg.life -= dt;
      if (seg.life <= 0) {
        seg.active = false;
        seg.mesh.visible = false;
        continue;
      }
      seg.mat.opacity = seg.life / seg.maxLife;
    }

    // Ice / Earth Shards
    for (let i = 0; i < this.shards.length; i++) {
      const s = this.shards[i];
      if (!s.active) continue;
      s.life -= dt;
      if (s.life <= 0) {
        s.active = false;
        s.mesh.visible = false;
        continue;
      }
      const t = 1 - s.life / s.maxLife;
      const pop = t < 0.25 ? t / 0.25 : 1 - (t - 0.25) / 0.75;
      const sy = Math.max(0.04, s.maxScaleY * pop);
      s.mesh.scale.set(0.85, sy, 0.85);
      s.mesh.position.y = sy * 0.48;
      s.mat.opacity = Math.min(0.92, (1 - t) * 1.4);
    }
    void _up;
  }

  /** Immediately hides and recycles all active FX (called on floor change or reset). */
  reset() {
    for (const p of this.particles) { p.active = false; p.mesh.visible = false; }
    for (const s of this.slashes) { s.active = false; s.mesh.visible = false; }
    for (const r of this.rings) { r.active = false; r.mesh.visible = false; }
    for (const pr of this.projectiles) { pr.active = false; pr.group.visible = false; pr.onImpact = undefined; }
    for (const p of this.pillars) { p.active = false; p.mesh.visible = false; }
    for (const seg of this.lightningSegs) { seg.active = false; seg.mesh.visible = false; }
    for (const sh of this.shards) { sh.active = false; sh.mesh.visible = false; }
  }

  dispose() {
    this.reset();
    for (const p of this.particles) p.mat.dispose();
    for (const s of this.slashes) s.mat.dispose();
    for (const r of this.rings) r.mat.dispose();
    for (const pr of this.projectiles) pr.mat.dispose();
    for (const p of this.pillars) p.mat.dispose();
    for (const seg of this.lightningSegs) seg.mat.dispose();
    for (const sh of this.shards) sh.mat.dispose();
    this.particles = [];
    this.slashes = [];
    this.rings = [];
    this.projectiles = [];
    this.pillars = [];
    this.lightningSegs = [];
    this.shards = [];
  }
}
