import * as THREE from "./vendor/three.module.min.js";
import * as CANNON from "./vendor/cannon-es.js";
import { buildDieObject } from "./dice-geometry.js";

/* ══════════════════════════════════════════════════════════════════
   PROCEDURAL COLLISION FOLEY (Wood rim thud + resin-stone click)
   ══════════════════════════════════════════════════════════════════ */
let audioCtx = null;
function playImpactSound(intensity, isWood, muted) {
  if (muted || intensity < 0.8) return;
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume();
    const now = audioCtx.currentTime;
    const gainVal = Math.min(0.16, Math.max(0.015, (intensity - 0.5) * 0.012));

    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type = isWood ? "triangle" : "sine";
    const f0 = isWood ? (140 + Math.random() * 65) : (480 + Math.random() * 320);
    o.frequency.setValueAtTime(f0, now);
    o.frequency.exponentialRampToValueAtTime(f0 * 0.42, now + (isWood ? 0.09 : 0.045));

    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gainVal, now + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, now + (isWood ? 0.1 : 0.05));

    o.connect(g).connect(audioCtx.destination);
    o.start(now);
    o.stop(now + 0.12);
  } catch { /* ignore */ }
}

/* ══════════════════════════════════════════════════════════════════
   3D WALNUT FELT DICE TRAY ENGINE
   ══════════════════════════════════════════════════════════════════ */
export class DiceTrayEngine {
  constructor(canvas, { onSettled, isMuted }) {
    this.canvas = canvas;
    this.onSettled = onSettled;
    this.isMuted = isMuted || (() => false);
    this.dice = []; // { id, kind, role, label, color, mesh, body, raw, faceNormals, halo, settledVal }
    this.settling = false;
    this.settleFrames = 0;
    this.rollStartMs = 0;
    this.lastPool = [];

    // Tray inner physical dimensions (tall portrait matching screenshot!)
    this.trayW = 5.4;
    this.trayH = 9.4;

    this.initScene();
    this.initPhysics();
    this.initFlickGestures();
    this.resize();
    window.addEventListener("resize", () => this.resize());
    this.clock = new THREE.Clock();
    this.animate = this.animate.bind(this);
    requestAnimationFrame(this.animate);
  }

  initScene() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color("#16171a");

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;

    // Top-down portrait camera with slight natural perspective
    this.camera = new THREE.PerspectiveCamera(34, 1, 0.5, 60);
    this.camera.position.set(0, 15.8, 1.35);
    this.camera.lookAt(0, 0, 0);

    // Subtle matte felt surface plane receiving soft shadows
    const feltGeo = new THREE.PlaneGeometry(this.trayW + 2, this.trayH + 2);
    const feltMat = new THREE.MeshStandardMaterial({
      color: 0x16171a,
      roughness: 0.96,
      metalness: 0.0,
    });
    const felt = new THREE.Mesh(feltGeo, feltMat);
    felt.rotation.x = -Math.PI / 2;
    felt.receiveShadow = true;
    this.scene.add(felt);

    // Studio lighting: balanced overhead key + soft fill so shadows look natural & plush on felt
    const ambient = new THREE.AmbientLight(0xe6ebf8, 1.15);
    this.scene.add(ambient);

    const key = new THREE.DirectionalLight(0xfff5e4, 2.0);
    key.position.set(-4.2, 16, 4.2);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.near = 2;
    key.shadow.camera.far = 36;
    key.shadow.camera.left = -5.5;
    key.shadow.camera.right = 5.5;
    key.shadow.camera.top = 7.5;
    key.shadow.camera.bottom = -7.5;
    key.shadow.bias = -0.0005;
    key.shadow.radius = 6;
    this.scene.add(key);

    const rim = new THREE.DirectionalLight(0xadc2ff, 0.78);
    rim.position.set(6, 9, -6);
    this.scene.add(rim);

    // Subtle felt texture vignette
    const feltOverlay = new THREE.PointLight(0xffffff, 0.35, 22);
    feltOverlay.position.set(0, 7.5, -1);
    this.scene.add(feltOverlay);
  }

  initPhysics() {
    this.world = new CANNON.World({
      gravity: new CANNON.Vec3(0, -34, 0),
    });
    this.world.allowSleep = true;
    this.world.solver.iterations = 14;

    this.feltMatPhys = new CANNON.Material("felt");
    this.wallMatPhys = new CANNON.Material("wall");
    this.dieMatPhys = new CANNON.Material("die");

    this.world.addContactMaterial(new CANNON.ContactMaterial(this.dieMatPhys, this.feltMatPhys, {
      friction: 0.42,
      restitution: 0.34,
    }));
    this.world.addContactMaterial(new CANNON.ContactMaterial(this.dieMatPhys, this.wallMatPhys, {
      friction: 0.16,
      restitution: 0.52,
    }));
    this.world.addContactMaterial(new CANNON.ContactMaterial(this.dieMatPhys, this.dieMatPhys, {
      friction: 0.28,
      restitution: 0.46,
    }));

    // Floor plane (felt)
    const floor = new CANNON.Body({ mass: 0, material: this.feltMatPhys });
    floor.addShape(new CANNON.Plane());
    floor.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    this.world.addBody(floor);

    // 4 Invisible walnut inner walls matching visible tray frame (updated on resize!)
    const hw = this.trayW / 2 - 0.16;
    const hh = this.trayH / 2 - 0.16;
    const wallSpecs = [
      { pos: [-hw, 2, 0], rot: [0, Math.PI / 2, 0] },  // left
      { pos: [ hw, 2, 0], rot: [0, -Math.PI / 2, 0] }, // right
      { pos: [0, 2, -hh], rot: [0, 0, 0] },            // top
      { pos: [0, 2,  hh], rot: [0, Math.PI, 0] },      // bottom
    ];
    this.wallBodies = wallSpecs.map((w) => {
      const b = new CANNON.Body({ mass: 0, material: this.wallMatPhys });
      b.addShape(new CANNON.Plane());
      b.position.set(...w.pos);
      b.quaternion.setFromEuler(...w.rot);
      this.world.addBody(b);
      return b;
    });

    // Invisible ceiling so a wild bounce never leaves camera view
    const ceil = new CANNON.Body({ mass: 0, material: this.wallMatPhys });
    ceil.addShape(new CANNON.Plane());
    ceil.position.set(0, 8.2, 0);
    ceil.quaternion.setFromEuler(Math.PI / 2, 0, 0);
    this.world.addBody(ceil);
  }

  initFlickGestures() {
    let down = null;
    this.canvas.addEventListener("pointerdown", (e) => {
      down = { x: e.clientX, y: e.clientY, t: performance.now() };
    });
    this.canvas.addEventListener("pointerup", (e) => {
      if (!down || this.dice.length === 0) return;
      const dx = e.clientX - down.x;
      const dy = e.clientY - down.y;
      const dt = Math.max(40, performance.now() - down.t);
      const dist = Math.hypot(dx, dy);
      if (dist > 34) {
        const vx = Math.max(-14, Math.min(14, (dx / dt) * 14));
        const vz = Math.max(-14, Math.min(14, (dy / dt) * 14));
        this.rethrowWithVector(vx, vz);
      }
      down = null;
    });
  }

  resize() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const w = Math.max(120, parent.clientWidth);
    const h = Math.max(200, parent.clientHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // Dynamically fit tray interior exact visible felt bounds!
    const aspect = w / h;
    const dist = 17.6;
    const fovRad = (34 * Math.PI) / 180;
    const visH = 2 * Math.tan(fovRad / 2) * dist;
    const visW = visH * aspect;
    this.trayH = visH * 0.90;
    this.trayW = visW * 0.90;
    if (this.wallBodies && this.wallBodies.length === 4) {
      const hw = Math.max(1.5, this.trayW / 2 - 0.14);
      const hh = Math.max(2.5, this.trayH / 2 - 0.18);
      this.wallBodies[0].position.set(-hw, 2, 0);
      this.wallBodies[1].position.set( hw, 2, 0);
      this.wallBodies[2].position.set(0, 2, -(hh - 1.05)); // keep top clear of total number!
      this.wallBodies[3].position.set(0, 2,  hh);
    }
    this.camera.position.set(0, dist, 0.35);
    this.camera.lookAt(0, 0, 0);
    this.camera.updateProjectionMatrix();
  }

  clear() {
    for (const d of this.dice) {
      this.scene.remove(d.mesh);
      d.mesh.geometry.dispose();
      if (d.halo) {
        this.scene.remove(d.halo);
        d.halo.geometry.dispose();
        d.halo.material.dispose();
      }
      this.world.removeBody(d.body);
    }
    this.dice = [];
    this.settling = false;
  }

  throwPool(specs) {
    this.clear();
    this.lastPool = specs.map((s) => ({ ...s }));
    if (!specs.length) return;

    specs.forEach((sp, i) => {
      const { mesh, shape, raw, faceNormals } = buildDieObject(sp.kind, sp.color);
      this.scene.add(mesh);

      // Subtle glow ring under die (hidden until settled on crit/fail!)
      const haloGeo = new THREE.RingGeometry(0.76, 1.02, 36);
      const haloMat = new THREE.MeshBasicMaterial({
        color: 0xfde68a,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
      });
      const halo = new THREE.Mesh(haloGeo, haloMat);
      halo.rotation.x = -Math.PI / 2;
      halo.position.y = 0.015;
      this.scene.add(halo);

      const body = new CANNON.Body({
        mass: 1.4,
        shape,
        material: this.dieMatPhys,
        linearDamping: 0.14,
        angularDamping: 0.12,
        sleepSpeedLimit: 0.18,
        sleepTimeLimit: 0.35,
      });

      // Natural side-entry launch (matching diagonal throw in screenshot)
      const spreadX = (i - (specs.length - 1) / 2) * 1.15;
      body.position.set(
        Math.max(-1.6, Math.min(1.6, -1.6 + spreadX * 0.45 + (Math.random() - 0.5) * 0.5)),
        3.2 + i * 0.65,
        Math.max(-3.0, Math.min(3.0, 2.2 - i * 0.55 + (Math.random() - 0.5) * 0.6))
      );
      body.quaternion.setFromEuler(
        Math.random() * Math.PI * 2,
        Math.random() * Math.PI * 2,
        Math.random() * Math.PI * 2
      );
      body.velocity.set(
        4.2 + Math.random() * 4.4,
        2.2 + Math.random() * 2.2,
        -6.8 - Math.random() * 4.4
      );
      body.angularVelocity.set(
        (Math.random() - 0.5) * 20,
        (Math.random() - 0.5) * 18,
        (Math.random() - 0.5) * 20
      );

      let lastSoundMs = 0;
      body.addEventListener("collide", (ev) => {
        const now = performance.now();
        if (now - lastSoundMs < 48) return;
        const speed = Math.abs(ev.contact.getImpactVelocityAlongNormal());
        const isWood = ev.body.material === this.wallMatPhys || ev.body.material === this.feltMatPhys;
        if (speed > 1.2) {
          playImpactSound(speed, isWood, this.isMuted());
          lastSoundMs = now;
        }
      });

      this.world.addBody(body);
      this.dice.push({
        id: i,
        kind: sp.kind,
        role: sp.role || sp.kind,
        color: sp.color,
        mesh,
        body,
        raw,
        faceNormals,
        halo,
        settledVal: null,
        dropped: false,
      });
    });

    this.settling = true;
    this.settleFrames = 0;
    this.rollStartMs = performance.now();
  }

  rethrowWithVector(vx, vz) {
    this.dice.forEach((d, i) => {
      d.halo.material.opacity = 0;
      d.mesh.traverse?.(() => {});
      this.setDieDim(d, false);
      d.body.wakeUp();
      d.body.position.y = Math.max(d.body.position.y, 1.8 + i * 0.4);
      d.body.velocity.set(
        vx + (Math.random() - 0.5) * 2.5,
        4.0 + Math.random() * 2.5,
        vz + (Math.random() - 0.5) * 2.5
      );
      d.body.angularVelocity.set(
        (Math.random() - 0.5) * 22,
        (Math.random() - 0.5) * 18,
        (Math.random() - 0.5) * 22
      );
    });
    this.settling = true;
    this.settleFrames = 0;
    this.rollStartMs = performance.now();
  }

  rerollLast() {
    if (this.lastPool.length) this.throwPool(this.lastPool);
  }

  readTopValue(die) {
    const q = new THREE.Quaternion(
      die.body.quaternion.x,
      die.body.quaternion.y,
      die.body.quaternion.z,
      die.body.quaternion.w
    );
    if (die.kind === "d4") {
      // Highest-Y vertex is the rolled value on a physical d4!
      let bestIdx = 0;
      let bestY = -Infinity;
      die.raw.verts.forEach((v, i) => {
        const wv = new THREE.Vector3(v[0], v[1], v[2]).applyQuaternion(q);
        if (wv.y > bestY) {
          bestY = wv.y;
          bestIdx = i;
        }
      });
      return die.raw.vertexValues[bestIdx];
    }
    let bestFace = 0;
    let bestDot = -Infinity;
    die.faceNormals.forEach((n, fi) => {
      const wn = n.clone().applyQuaternion(q);
      if (wn.y > bestDot) {
        bestDot = wn.y;
        bestFace = fi;
      }
    });
    return die.raw.faceValues[bestFace];
  }

  setDieDim(die, dim) {
    const mats = Array.isArray(die.mesh.material) ? die.mesh.material : [die.mesh.material];
    for (const m of mats) {
      m.transparent = dim;
      m.opacity = dim ? 0.34 : 1.0;
    }
  }

  applyOutcomeVisuals(highlights) {
    // highlights: array matching this.dice indices -> { dropped, haloColor }
    this.dice.forEach((d, i) => {
      const h = highlights[i];
      if (!h) return;
      d.dropped = !!h.dropped;
      this.setDieDim(d, !!h.dropped);
      if (h.haloColor) {
        d.halo.material.color.set(h.haloColor);
        d.halo.material.opacity = 0.72;
      } else {
        d.halo.material.opacity = 0;
      }
    });
  }

  animate() {
    requestAnimationFrame(this.animate);
    const dt = Math.min(this.clock.getDelta(), 0.04);
    this.world.step(1 / 60, dt, 4);

    let allSlow = this.dice.length > 0;
    for (const d of this.dice) {
      d.mesh.position.set(d.body.position.x, d.body.position.y, d.body.position.z);
      d.mesh.quaternion.set(
        d.body.quaternion.x,
        d.body.quaternion.y,
        d.body.quaternion.z,
        d.body.quaternion.w
      );
      d.halo.position.set(d.body.position.x, 0.015, d.body.position.z);

      const vLen = d.body.velocity.length();
      const wLen = d.body.angularVelocity.length();
      if (vLen > 0.16 || wLen > 0.22) allSlow = false;
    }

    if (this.settling) {
      const elapsed = performance.now() - this.rollStartMs;
      if (allSlow) this.settleFrames++;
      else this.settleFrames = 0;

      if (this.settleFrames >= 10 || elapsed > 3400) {
        this.settling = false;
        const results = this.dice.map((d) => {
          d.settledVal = this.readTopValue(d);
          return {
            kind: d.kind,
            role: d.role,
            color: d.color,
            val: d.settledVal,
          };
        });
        if (this.onSettled) this.onSettled(results);
      }
    }

    this.renderer.render(this.scene, this.camera);
  }
}
