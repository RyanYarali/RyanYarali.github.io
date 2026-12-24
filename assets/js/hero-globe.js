/**
 * Hero globe
 * ----------
 * The Earth, with a light at Coquitlam, BC, and the projects on this site in
 * orbit around it as small satellites. When one is above the horizon a signal
 * runs up to it. The coastlines and the city lights are real (Natural Earth,
 * public domain); every colour comes from the live palette tokens.
 *
 * Loaded by hero.js with a dynamic import() beside the page and started after
 * the first paint. Until the scene is ready, and for anyone without WebGL,
 * the picture in .hero-globe stands in.
 */

import * as THREE from "../vendor/three/three.module.min.js";

// Colours are handed straight through as the CSS tokens define them, so the
// globe matches the rest of the page exactly instead of being re-graded.
THREE.ColorManagement.enabled = false;

const HOME = { label: "Coquitlam, BC", lat: 49.28, lon: -122.79 };

// Orbits: r = radius (the Earth is 1), tilt and turn of its plane in degrees,
// at = where on it the satellite starts, speed in radians a second.
const PROJECTS = [
  { label: "Nooklook Studio", href: "projects/nooklook.html", r: 1.2, tilt: 62, turn: -24, at: 38, speed: 0.13 },
  { label: "Vancobab", href: "https://vancobab.ca", r: 1.29, tilt: 74, turn: 28, at: 118, speed: 0.105 },
  { label: "Termeh Cafe", href: "projects/termeh.html", r: 1.2, tilt: 62, turn: -24, at: 218, speed: 0.13 },
  { label: "Doorlook", href: "projects/doorlook.html", r: 1.29, tilt: 74, turn: 28, at: 298, speed: 0.105 },
  { label: "TaskMate", href: "projects/taskmate.html", r: 1.37, tilt: 81, turn: -6, at: 72, speed: 0.085 },
];

// The big cities: latitude, longitude, size.
// prettier-ignore
const CITIES = [36,140,9,41,-74,7,19,-99,7,19,73,7,-24,-47,7,31,121,6,23,88,6,24,90,6,-35,-58,6,34,-118,6,30,31,5,-23,-43,5,35,136,5,40,116,5,15,121,5,56,38,5,41,29,5,49,2,5,38,127,5,6,3,5,-6,107,5,42,-88,5,52,0,5,-12,-77,4,36,51,4,-4,15,4,5,-74,4,22,114,4,25,122,4,13,78,4,14,101,4,-33,-71,4,26,-80,4,40,-4,4,44,-79,4,1,104,4,-9,13,4,33,44,4,16,33,3,-34,151,3,34,-84,3,25,47,3,30,-95,3,21,106,3,39,-77,3,-38,145,3,31,104,3,17,96,3,5,-4,3,-16,-48,3,40,33,3,26,-100,3,44,88,3,38,-122,3,-26,28,3,53,13,3,37,3,3,42,12,3,39,126,3,35,69,3,38,24,3,-34,18,3,34,-8,3,32,35,3,9,39,3,-1,37,3,11,-67,3,-7,39,3,39,-9,3,50,31,3,15,-17,3,34,36,2,37,10,2,48,16,2,49,-123,2,40,-105,2,33,13,2,41,69,2,23,-82,2,18,-70,2,40,50,2,6,0,2,29,48,2,15,44,2,19,-72,2,44,26,2,-25,-58,2,34,36,2,35,136,2,54,28,2,51,4,2,52,21,2,34,-7,2,0,-79,2,-19,48,2,48,19,2,4,12,2,-16,-68,2,9,7,2,-18,31,2,-35,-56,2,13,-8,2,10,-14,2,12,105,2,6,1,2,25,52,2,3,102,2,-26,33,2,14,-89,2,0,33,2,52,4,2,25,55,2,-37,175,2,-4,15,2,-26,28,2,-15,28,2,10,-84,2,9,-80,2,59,18,2,46,6,2,43,23,2,50,14,2,12,-2,2,45,-76,2,60,25,2,40,45,2,2,45,2,42,45,2,45,20,2,39,69,2,56,13,2,32,36,2,53,-6,2,6,-11,2,52,5,2,32,35,2,15,-91,2,12,15,2,14,-87,2,18,-77,2,20,96,2,12,43,2,12,-86,2,14,2,2,41,20,1,28,85,1,48,107,1,-2,30,1,-33,-72,1,43,75,1,60,11,1,4,19,1,8,-13,1,34,73,1,6,2,1,18,103,1,57,24,1,18,-16,1,24,58,1,38,58,1,46,16,1,44,18,1,47,29,1,-14,34,1,15,39,1,24,54,1,-20,57,1,0,9,1,26,51,1,55,25,1,42,21,1,10,44,1,43,21,1,-29,26,1,16,121,1,48,17,1,12,-16,1,59,25,1,-41,175,1,36,15,1,-29,27,1,51,71,1,-3,29,1,-35,149,1,29,77,1,46,15,1,6,3,1,5,115,1,11,-62,1,-9,147,1,47,7,1,-23,17,1,7,-58,1,6,-55,1];

const LAND = new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = reject;
  img.src = new URL("../earth.webp", import.meta.url).href;
});
LAND.catch(() => {}); // mount() reports it; the picture stays

const rad = THREE.MathUtils.degToRad;

function toVec(lat, lon, r) {
  const a = rad(lat);
  const b = rad(lon);
  return new THREE.Vector3(r * Math.cos(a) * Math.sin(b), r * Math.sin(a), r * Math.cos(a) * Math.cos(b));
}

function readTokens() {
  const s = getComputedStyle(document.documentElement);
  const get = (name) => s.getPropertyValue(name).trim();
  return {
    accent: get("--color-accent"),
    text: get("--color-text"),
    bg: get("--color-background"),
    dark: document.documentElement.getAttribute("data-theme") === "dark",
  };
}

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export async function mount(host, { reduced = false } = {}) {
  // Bail out before building anything if WebGL is unavailable; the picture
  // stays as the hero backdrop.
  const probe = document.createElement("canvas");
  if (!(probe.getContext("webgl2") || probe.getContext("webgl"))) return null;
  const land = await LAND;

  const small = window.matchMedia("(max-width: 859px)").matches;
  const showLabels = !small;

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 2.5 : 2));
  renderer.setClearColor(0x000000, 0);
  const canvas = renderer.domElement;
  canvas.setAttribute("aria-hidden", "true");
  canvas.dataset.cursor = "drag";
  host.appendChild(canvas);

  const labelLayer = document.createElement("div");
  labelLayer.className = "globe-labels";
  host.appendChild(labelLayer);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  camera.position.set(0, 0, 5.4);

  // Turned so British Columbia faces the visitor. On a wide screen the name
  // crosses the middle of the globe, so home sits higher, clear of it.
  const PITCH = small ? 0.3 : 0.1;
  const YAW = rad(-HOME.lon - 36);
  const globe = new THREE.Group();
  globe.rotation.set(PITCH, YAW, 0);
  scene.add(globe);

  let tokens = readTokens();

  // Shared by everything that is lit. The sun stays put while the Earth turns.
  const U = {
    uAccent: { value: new THREE.Color(tokens.accent) },
    uBg: { value: new THREE.Color(tokens.bg) },
    uDark: { value: 1 },
    uSun: { value: new THREE.Vector3(-0.72, 0.5, 0.48).normalize() },
    uPx: { value: renderer.getPixelRatio() },
    uSize: { value: 1 },
    uTime: { value: 0 },
  };
  const shader = (o) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, ...o, uniforms: { ...U, ...(o.uniforms || {}) } });

  // ---- the planet: sea, land, day, night and the lit edge of the air
  const map = new THREE.Texture(land);
  map.generateMipmaps = false;
  map.minFilter = THREE.LinearFilter;
  map.wrapS = THREE.RepeatWrapping;
  map.needsUpdate = true;
  globe.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(1, 96, 64),
      shader({
        transparent: false,
        depthWrite: true,
        uniforms: { uMap: { value: map } },
        vertexShader: `
          varying vec3 vN; varying vec3 vP; varying vec3 vV;
          void main() {
            vP = position; vN = normalMatrix * normal;
            vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = -mv.xyz;
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: `
          uniform sampler2D uMap; uniform vec3 uAccent, uBg, uSun; uniform float uDark;
          varying vec3 vN; varying vec3 vP; varying vec3 vV;
          float noise(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
          void main() {
            vec3 n = normalize(vN), v = normalize(vV), q = normalize(vP);
            vec2 uv = vec2(atan(q.x, q.z) / 6.2831853 + 0.5, asin(clamp(q.y, -1.0, 1.0)) / 3.14159265 + 0.5);
            float m = texture2D(uMap, uv).r;
            float land = smoothstep(0.36, 0.64, m);
            float coast = smoothstep(0.08, 0.5, m) * (1.0 - smoothstep(0.5, 0.92, m));
            float sun = dot(n, uSun);
            float day = smoothstep(-0.28, 0.85, sun);
            float rim = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 3.2);
            float shine = pow(max(dot(n, normalize(uSun + v)), 0.0), 26.0) * (1.0 - land);
            vec3 ink = uAccent * vec3(0.55, 0.62, 0.8);
            vec3 seaD = mix(uBg * 0.7 + ink * 0.03, uBg + ink * 0.27, day);
            vec3 landD = seaD + mix(vec3(0.012), uAccent * 0.12 + 0.03, day);
            vec3 night = mix(seaD, landD, land) + uAccent * coast * (0.05 + 0.2 * day)
              + uAccent * rim * (0.16 + 0.95 * day) + mix(uAccent, vec3(1.0), 0.55) * shine * 0.15;
            vec3 seaL = mix(mix(uBg, uAccent, 0.3), mix(vec3(1.0), uAccent, 0.045), day);
            vec3 landL = mix(mix(uBg, uAccent, 0.44), mix(vec3(1.0), uAccent, 0.17), day);
            vec3 light = mix(seaL, landL, land);
            light = mix(light, uAccent, coast * 0.16);
            light = mix(light, mix(vec3(1.0), uAccent, 0.32), rim * 0.75) + shine * 0.2;
            gl_FragColor = vec4(mix(light, night, uDark) + (noise(gl_FragCoord.xy) - 0.5) / 160.0, 1.0);
          }`,
      }),
    ),
  );

  // ---- the land again, as a fine grid of points standing just off it
  const scan = document.createElement("canvas");
  scan.width = 512;
  scan.height = 256;
  const g2 = scan.getContext("2d", { willReadFrequently: true });
  g2.drawImage(land, 0, 0, 512, 256);
  const px = g2.getImageData(0, 0, 512, 256).data;
  const COUNT = small ? 15000 : 24000;
  const golden = Math.PI * (3 - Math.sqrt(5));
  const dots = [];
  for (let i = 0; i < COUNT; i++) {
    const y = 1 - ((i + 0.5) / COUNT) * 2;
    const r = Math.sqrt(1 - y * y);
    const th = golden * i;
    const x = Math.cos(th) * r;
    const z = Math.sin(th) * r;
    const u = Math.min(511, Math.floor((Math.atan2(x, z) / (Math.PI * 2) + 0.5) * 512));
    const w = Math.min(255, Math.floor((Math.acos(y) / Math.PI) * 256));
    if (px[(w * 512 + u) * 4] > 120) dots.push(x * 1.002, y * 1.002, z * 1.002);
  }
  const dotGeo = new THREE.BufferGeometry();
  dotGeo.setAttribute("position", new THREE.Float32BufferAttribute(dots, 3));
  globe.add(
    new THREE.Points(
      dotGeo,
      shader({
        vertexShader: `
          uniform float uPx, uSize; uniform vec3 uSun; varying float vDay; varying float vFace;
          void main() {
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            vec3 n = normalize(normalMatrix * position);
            vDay = smoothstep(-0.2, 0.8, dot(n, uSun)); vFace = smoothstep(0.02, 0.5, n.z);
            gl_PointSize = max(1.5, uSize * uPx * (0.5 + 0.5 * n.z) * (5.0 / -mv.z));
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: `
          uniform vec3 uAccent; uniform float uDark; varying float vDay; varying float vFace;
          void main() {
            float a = smoothstep(0.5, 0.22, length(gl_PointCoord - 0.5));
            vec3 c = mix(uAccent, mix(uAccent, vec3(1.0), 0.25 + 0.5 * vDay), uDark);
            gl_FragColor = vec4(c, a * vFace * mix(0.42 + 0.45 * vDay, 0.26 + 0.74 * vDay, uDark));
          }`,
      }),
    ),
  );

  // ---- city lights, on the night side only
  const cityPos = [];
  const citySize = [];
  for (let i = 0; i < CITIES.length; i += 3) {
    cityPos.push(...toVec(CITIES[i], CITIES[i + 1], 1.004).toArray());
    citySize.push(CITIES[i + 2]);
  }
  const cityGeo = new THREE.BufferGeometry();
  cityGeo.setAttribute("position", new THREE.Float32BufferAttribute(cityPos, 3));
  cityGeo.setAttribute("aSize", new THREE.Float32BufferAttribute(citySize, 1));
  const cities = new THREE.Points(
    cityGeo,
    shader({
      blending: THREE.AdditiveBlending,
      vertexShader: `
        uniform float uPx, uSize, uTime; uniform vec3 uSun; attribute float aSize; varying float vA;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vec3 n = normalize(normalMatrix * position);
          vA = (1.0 - smoothstep(-0.1, 0.42, dot(n, uSun))) * smoothstep(0.0, 0.35, n.z) * (0.85 + 0.15 * sin(uTime * 1.7 + position.x * 40.0));
          gl_PointSize = uSize * uPx * (2.6 + aSize * 0.6);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        varying float vA;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          float a = exp(-d * d * 26.0) + 0.32 * exp(-d * d * 5.0) * (1.0 - smoothstep(0.7, 1.0, d));
          gl_FragColor = vec4(vec3(1.0, 0.82, 0.56), a * vA);
        }`,
    }),
  );
  globe.add(cities);

  // ---- the air: a halo that is brightest on the sunny side
  const air = shader({
    side: THREE.BackSide,
    vertexShader: `
      varying vec3 vN;
      void main() { vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform vec3 uAccent, uSun; uniform float uDark; varying vec3 vN;
      void main() {
        float a = pow(clamp(-vN.z / 0.52, 0.0, 1.0), 2.6);
        float lit = smoothstep(-0.9, 1.0, dot(normalize(vN.xy), normalize(uSun.xy)));
        gl_FragColor = vec4(mix(uAccent, vec3(1.0), 0.12 * uDark), a * mix(0.1 + 0.26 * lit, 0.1 + 0.75 * lit, uDark));
      }`,
  });
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(1.16, 64, 48), air));

  // ---- home: a point, two rings spreading from it and a beam of light
  const home = new THREE.Group();
  home.position.copy(toVec(HOME.lat, HOME.lon, 1.004));
  home.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), home.position.clone().normalize());
  globe.add(home);
  const spot = shader({
    uniforms: { uIn: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform vec3 uAccent; uniform float uTime, uIn, uDark; varying vec2 vUv;
      float ring(float d, float t) { float w = fwidth(d) * 1.1; return (1.0 - smoothstep(w, w * 2.2, abs(d - t))) * (1.0 - t) * (1.0 - t); }
      void main() {
        float d = length(vUv), t = uTime * 0.32;
        float core = 1.0 - smoothstep(0.13, 0.13 + fwidth(d) * 1.5, d);
        float a = max(core, max(ring(d, 0.16 + 0.8 * fract(t)), ring(d, 0.16 + 0.8 * fract(t + 0.5))));
        a = max(a, exp(-d * d * 14.0) * 0.55);
        gl_FragColor = vec4(mix(mix(uAccent, vec3(1.0), 0.45 * uDark), vec3(1.0), core * uDark), a * uIn);
      }`,
  });
  home.add(new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.3), spot));
  const beamMat = shader({
    side: THREE.DoubleSide,
    uniforms: { uIn: spot.uniforms.uIn },
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform vec3 uAccent; uniform float uIn, uDark; varying vec2 vUv;
      void main() { gl_FragColor = vec4(mix(uAccent, vec3(1.0), 0.5 * uDark), pow(1.0 - vUv.y, 1.8) * 0.75 * uIn); }`,
  });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.007, 0.3, 10, 1, true), beamMat);
  beam.rotation.x = Math.PI / 2;
  beam.position.z = 0.15;
  home.add(beam);

  // ---- the projects, in orbit
  const sunlight = new THREE.DirectionalLight(0xffffff, 2.6);
  sunlight.position.copy(U.uSun.value);
  const fill = new THREE.AmbientLight(0xffffff, 1.3);
  scene.add(sunlight, fill);
  const sky = new THREE.Group(); // leans a little with the pointer
  scene.add(sky);
  const hull = new THREE.MeshLambertMaterial({ color: "#e8ecf5" });
  const wing = new THREE.MeshLambertMaterial({ color: tokens.accent });
  const k = small ? 1.5 : 1.3;
  const hullGeo = new THREE.BoxGeometry(0.03 * k, 0.03 * k, 0.04 * k);
  const wingGeo = new THREE.BoxGeometry(0.052 * k, 0.003 * k, 0.03 * k);
  const dishGeo = new THREE.ConeGeometry(0.015 * k, 0.012 * k, 16, 1, true);
  const railGeo = new THREE.CylinderGeometry(0.0022, 0.0022, 1, 6, 1, true).translate(0, 0.5, 0);
  const tracks = {};
  const crafts = PROJECTS.map((o) => {
    const key = o.r + "/" + o.turn;
    let track = tracks[key];
    if (!track) {
      const plane = new THREE.Group();
      // The torus lies in x/y; tip it back, then roll the whole plane.
      plane.rotation.set(-rad(o.tilt), 0, 0);
      const roll = new THREE.Group();
      roll.rotation.z = rad(o.turn);
      roll.add(plane);
      sky.add(roll);
      const mat = shader({
        side: THREE.DoubleSide,
        uniforms: { uAt: { value: 0 }, uTwo: { value: 0 }, uIn: { value: 0 } },
        vertexShader: `varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        // A faint line all the way round, and a bright tail behind each craft.
        fragmentShader: `
          uniform vec3 uAccent; uniform float uAt, uTwo, uIn, uDark; varying vec2 vP;
          float tail(float a, float at) { return pow(1.0 - fract((at - a) / 6.2831853), 7.0); }
          void main() {
            float a = atan(vP.y, vP.x);
            float t = max(tail(a, uAt), uTwo * tail(a, uAt + 3.14159265));
            float drawn = step(fract((a + 3.14159265) / 6.2831853), uIn);
            gl_FragColor = vec4(mix(uAccent, vec3(1.0), 0.45 * t * uDark), (mix(0.26, 0.2, uDark) + 0.75 * t) * drawn);
          }`,
      });
      plane.add(new THREE.Mesh(new THREE.TorusGeometry(o.r, small ? 0.0042 : 0.0026, 6, 240), mat));
      track = tracks[key] = { plane, mat, from: rad(o.at), speed: o.speed };
    } else track.mat.uniforms.uTwo.value = 1;

    const craft = new THREE.Group();
    const left = new THREE.Mesh(wingGeo, wing);
    const right = new THREE.Mesh(wingGeo, wing);
    left.position.x = -0.044 * k;
    right.position.x = 0.044 * k;
    const dish = new THREE.Mesh(dishGeo, hull);
    dish.position.y = -0.021 * k;
    craft.add(new THREE.Mesh(hullGeo, hull), left, right, dish);
    track.plane.add(craft);

    const signal = shader({
      uniforms: { uUp: { value: 0 }, uPhase: { value: rad(o.at) } },
      vertexShader: `varying float vT; void main() { vT = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        uniform vec3 uAccent; uniform float uTime, uUp, uPhase, uDark; varying float vT;
        void main() {
          float p = pow(1.0 - fract(uTime * 0.55 + uPhase - vT), 6.0);
          gl_FragColor = vec4(mix(uAccent, vec3(1.0), 0.6 * p * uDark), (0.16 + 0.8 * p) * uUp);
        }`,
    });
    const rail = new THREE.Mesh(railGeo, signal);
    rail.frustumCulled = false;
    scene.add(rail);

    let el = null;
    if (showLabels) {
      // A real link (the same links are in the page text; the globe stays
      // out of the tab order).
      el = document.createElement("a");
      el.className = "globe-label is-project is-link";
      el.textContent = o.label;
      el.href = o.href;
      el.tabIndex = -1;
      el.dataset.cursor = "link";
      if (/^https?:/.test(o.href)) {
        el.target = "_blank";
        el.rel = "noopener noreferrer";
      }
      labelLayer.appendChild(el);
    }
    return { ...o, track, craft, rail, signal, el, project: true, start: rad(o.at), p: new THREE.Vector3(), shown: -1, sx: -1e4, sy: 0 };
  });
  const byId = {};
  crafts.forEach((c) => (byId[c.label] = c));

  let homeEl = null;
  if (showLabels) {
    homeEl = document.createElement("span");
    homeEl.className = "globe-label is-home";
    homeEl.textContent = HOME.label;
    labelLayer.appendChild(homeEl);
  }

  // ---- colours follow the palette and the theme
  function applyTokens() {
    tokens = readTokens();
    U.uAccent.value.set(tokens.accent);
    U.uBg.value.set(tokens.bg);
    U.uDark.value = tokens.dark ? 1 : 0;
    cities.visible = tokens.dark;
    air.blending = tokens.dark ? THREE.AdditiveBlending : THREE.NormalBlending;
    air.needsUpdate = true;
    hull.color.set(tokens.dark ? "#e8ecf5" : "#7d879c");
    wing.color.set(tokens.accent);
    requestRender();
  }
  new MutationObserver(() => requestAnimationFrame(applyTokens)).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme"],
  });

  // ---- sizing
  let W = 0;
  let H = 0;
  function resize() {
    W = host.clientWidth;
    H = host.clientHeight;
    if (!W || !H) return;
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    U.uSize.value = H / (small ? 250 : 330);
    requestRender();
  }
  new ResizeObserver(resize).observe(host);

  // ---- input: the globe leans toward the pointer and can be spun by drag
  let leanX = 0;
  let leanY = 0;
  let targetLeanX = 0;
  let targetLeanY = 0;
  let spin = 0;
  let idle = 9; // seconds since the last push
  let slow = 1; // the satellites wait while one is pointed at
  let hover = null;
  let spinVel = 0;
  let dragging = null;

  if (!reduced && window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
    window.addEventListener(
      "pointermove",
      (e) => {
        targetLeanY = (e.clientX / window.innerWidth - 0.5) * 0.5;
        targetLeanX = (e.clientY / window.innerHeight - 0.5) * 0.3;
        if (dragging) {
          const dx = e.clientX - dragging.x;
          dragging.x = e.clientX;
          spinVel = dx * 0.006;
          spin += spinVel;
          idle = 0;
        }
      },
      { passive: true },
    );
    // The project nodes are links: near one, its name appears and the
    // pointer says so; a click (not a drag) opens it.
    let downAt = null;
    const nearest = (e) => {
      if (!showLabels) return null;
      const r = canvas.getBoundingClientRect();
      const px = e.clientX - r.left;
      const py = e.clientY - r.top;
      let best = null;
      let bestD = 30;
      for (const id in byId) {
        const n = byId[id];
        if (!n.project || !n.href || !(n.shown > 0.6)) continue;
        const d = Math.hypot(n.sx - px, n.sy - py);
        if (d < bestD) {
          bestD = d;
          best = n;
        }
      }
      return best;
    };
    const setHover = (n) => {
      if (n === hover) return;
      if (hover && hover.el) hover.el.classList.remove("is-hover");
      hover = n;
      if (hover && hover.el) hover.el.classList.add("is-hover");
      canvas.style.cursor = hover ? "pointer" : "";
      // The cursor ring circles the satellite instead of covering it.
      canvas.dataset.cursor = hover ? "link" : "drag";
      canvas.dispatchEvent(new PointerEvent("pointerover", { bubbles: true }));
    };
    canvas.addEventListener("pointermove", (e) => {
      if (!dragging) setHover(nearest(e));
    });
    canvas.addEventListener("pointerleave", () => setHover(null));
    canvas.addEventListener("pointerdown", (e) => {
      dragging = { x: e.clientX };
      downAt = { x: e.clientX, y: e.clientY };
      canvas.setPointerCapture(e.pointerId);
    });
    const end = (e) => {
      dragging = null;
      const moved = downAt ? Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) : 99;
      downAt = null;
      if (e.type === "pointerup" && moved < 6 && hover) {
        if (/^https?:/.test(hover.href)) window.open(hover.href, "_blank", "noopener");
        else location.href = hover.href;
      }
    };
    canvas.addEventListener("pointerup", end);
    canvas.addEventListener("pointercancel", end);
  }

  // ---- scroll spins it too, so a phone (no pointer to lean toward) still
  // feels the globe answer to the hand
  if (!reduced) {
    let lastScroll = window.scrollY;
    window.addEventListener(
      "scroll",
      () => {
        const dy = window.scrollY - lastScroll;
        lastScroll = window.scrollY;
        spinVel = Math.max(-0.06, Math.min(0.06, spinVel + dy * 0.00025));
        idle = 0;
      },
      { passive: true },
    );
  }

  // ---- render loop
  const v = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const homeAt = new THREE.Vector3();
  const start = performance.now();
  let last = start;
  let orbit = 0;
  let running = false;
  let visible = true;
  let frameQueued = false;

  function put(n, at, fade, dx) {
    const o = Math.round(fade * 100) / 100;
    if (o <= 0) {
      n.sx = -1e4;
      if (n.shown !== 0) {
        n.el.style.opacity = "0";
        n.el.classList.remove("is-shown");
        n.shown = 0;
      }
      return;
    }
    v.copy(at).project(camera);
    // Keep the whole label inside the globe's box, so a name near the right
    // edge isn't cut off.
    if (!n.w) n.w = n.el.offsetWidth;
    n.sx = ((v.x + 1) / 2) * W;
    n.sy = ((1 - v.y) / 2) * H;
    const x = dx < 0 ? n.sx - n.w : Math.min(n.sx, W - n.w - 18);
    n.el.style.transform = `translate3d(${x.toFixed(1)}px, ${n.sy.toFixed(1)}px, 0) translate(${dx}px, -50%)`;
    if (n.shown !== o) {
      n.el.style.opacity = String(o);
      n.el.classList.toggle("is-shown", o > 0.6);
      n.shown = o;
    }
  }
  const homeLabel = { el: homeEl, shown: -1 };

  function render(now) {
    const t = reduced ? 1.6 : (now - start) / 1000;
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    U.uTime.value = t;

    // The first frame is the picture that stood in for it. Then home lights
    // up, the orbits draw themselves and the satellites set off.
    const lit = reduced ? 1 : smooth(0.3, 1.1, t);
    const drawn = reduced ? 1 : smooth(0.5, 2.2, t);
    const sent = reduced ? 1 : smooth(1.7, 2.6, t);
    spot.uniforms.uIn.value = lit;
    beam.scale.y = Math.max(0.001, lit);
    beam.position.z = 0.15 * lit;

    if (!reduced) {
      if (!dragging) {
        spinVel *= 0.94;
        spin += spinVel;
        idle += dt;
        // Left alone, it finds its way back to British Columbia.
        spin = Math.atan2(Math.sin(spin), Math.cos(spin));
        spin *= 1 - 0.02 * smooth(1.2, 3, idle);
      }
      leanX += (targetLeanX - leanX) * 0.05;
      leanY += (targetLeanY - leanY) * 0.05;
      globe.rotation.y = YAW + Math.sin(t * 0.14) * 0.3 + spin + leanY;
      globe.rotation.x = PITCH + leanX;
      sky.rotation.set(leanX * 0.5, leanY * 0.4, 0);
      slow += ((hover ? 0.06 : 1) - slow) * 0.12;
      orbit += dt * slow;
    }
    scene.updateMatrixWorld();
    home.getWorldPosition(homeAt);

    for (const c of crafts) {
      const a = c.start + orbit * c.speed;
      c.craft.position.set(Math.cos(a) * c.r, Math.sin(a) * c.r, 0);
      // Dish toward the Earth, wings across the direction of travel.
      c.craft.rotation.set(0, 0, a - Math.PI / 2);
      c.craft.scale.setScalar(Math.max(0.001, sent) * (c === hover ? 1.35 : 1));
      c.track.mat.uniforms.uAt.value = c.track.from + orbit * c.track.speed;
      c.track.mat.uniforms.uIn.value = drawn;
      c.p.copy(c.craft.position);
      c.track.plane.localToWorld(c.p);

      // Above home's horizon: the signal goes up.
      const height = homeAt.dot(c.p) / (homeAt.length() * c.r) - 1 / c.r;
      const reach = smooth(0.015, 0.09, height) * sent;
      c.rail.visible = reach > 0;
      if (reach > 0) {
        c.signal.uniforms.uUp.value = reach;
        v.copy(c.p).sub(homeAt);
        c.rail.scale.set(small ? 1.5 : 1, v.length(), small ? 1.5 : 1);
        c.rail.position.copy(homeAt);
        c.rail.quaternion.setFromUnitVectors(up, v.normalize());
      }
      if (c.el) {
        // Behind the Earth it can't be seen, so it can't be pointed at.
        const seen = c.p.z > 0 ? 1 : smooth(1.02, 1.1, Math.hypot(c.p.x, c.p.y));
        put(c, c.p, seen * sent, 34);
      }
    }
    if (homeEl) put(homeLabel, v.copy(homeAt).multiplyScalar(1.2).clone(), smooth(0.05, 0.25, homeAt.z) * lit, -14);

    renderer.render(scene, camera);
  }

  // One frame request at a time. Stopping cancels the pending frame, so a
  // quick stop-and-start (switching tabs, the hero being covered and
  // uncovered) can't leave a second loop running alongside the first.
  let rafId = 0;

  function loop(now) {
    rafId = 0;
    if (!running) return;
    render(now);
    rafId = requestAnimationFrame(loop);
  }

  function setRunning(on) {
    if (reduced) return;
    if (on && !running) {
      running = true;
      last = performance.now();
      if (!rafId) rafId = requestAnimationFrame(loop);
    } else if (!on) {
      running = false;
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  // Reduced motion gets a single still frame, redrawn only when something
  // that affects it (size, palette, theme) changes.
  function requestRender() {
    if (running || frameQueued) return;
    frameQueued = true;
    requestAnimationFrame((now) => {
      frameQueued = false;
      if (!running) render(now);
    });
  }

  // Only spend frames while the hero is on screen and the tab is in front.
  const hero = host.closest(".hero") || host;
  const sync = () => setRunning(visible && !document.hidden);
  new IntersectionObserver((entries) => {
    visible = entries[0].isIntersecting;
    sync();
  }).observe(hero);
  document.addEventListener("visibilitychange", sync);

  applyTokens();
  resize();
  host.classList.add("is-live");
  setRunning(true);
  // The pictures in .hero-globe-poster are this first frame.
  const still = () => {
    setRunning(false);
    render(start);
    return canvas.toDataURL("image/webp", 0.88);
  };
  return { renderer, still };
}
