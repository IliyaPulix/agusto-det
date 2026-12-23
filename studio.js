/* The 3D side of the booking window: three cars in a bright studio.
   Step one is an endless line-up. Drag it and the cars drive past: the leaving car turns its tail to us as it
   goes left, the next one comes in nose-first from the right. The other steps park the chosen car on the left,
   turn it to a new angle each time, put mud on it, wash it off, and print the visitor's name on its plate.
   Loaded on demand by main.js; booking.js runs the steps and calls window.Studio. Needs three.js in lib/.
   Works from a plain folder too. */
(() => {
  const T = window.THREE, B = window.Booking;
  const root = document.getElementById('book');
  const $ = s => root.querySelector(s);
  const canvas = $('.stage'), bubble = $('.drag');
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const mix = (a, b, t) => a + (b - a) * t;
  const outCubic = p => 1 - (1 - p) ** 3;
  const inOut = p => p < .5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2;
  const fromFolder = location.protocol === 'file:';

  // The ute's tail-light: smoked and red bands. Laid on by height when the car loads.
  const tailMap = (() => {
    const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = 4; c.height = 128;
    g.fillStyle = '#1a0d0e'; g.fillRect(0, 0, 4, 128);
    g.fillStyle = '#8f1219'; g.fillRect(0, 24, 4, 42); g.fillRect(0, 82, 4, 30);
    const t = new T.CanvasTexture(c); t.encoding = T.sRGBEncoding; return t;
  })();

  // Colours are linear (as glTF stores them). c: colour, m: metal, r: roughness, coat: clear coat.
  const CARS = [
    { key: 'sedan', mats: { Paint_Teal: { c: [.012, .017, .032], m: .6, r: .3, coat: 1 } } },
    { key: 'suv', mats: { Paint_Pearl: { c: [.36, .37, .385], m: .88, r: .27, coat: 1 } } },
    { key: 'ute', plates: true, mats: {
      Paint_Blue: { c: [.02, .052, .27], m: .25, r: .4, coat: 1 }, Alloy: { c: [.12, .125, .135], m: .9, r: .34 }, Caliper: { c: [.008, .04, .4], m: .3, r: .4 }, Window: { c: [.002, .0025, .0035], m: 0, r: .04, env: .3 }, Tyre: { c: [.011, .011, .012], m: 0, r: .55 },
      Lamp_Tail: { c: [1, 1, 1], m: 0, r: .1, map: tailMap }, Lamp_Head: { c: [.02, .022, .025], m: 0, r: .05, a: .42 },
    } },
  ];
  const N = CARS.length;
  const SIDE = -Math.PI / 2;       // nose to the left, side-on to us
  const TURN = 1.2;                // how far a car has turned (radians) one place away
  // How the car stands at each step: turn (0 = side-on, + shows the front, - shows the back), and how far back it is.
  const POSES = [
    null,
    { turn: .62, back: 5.3 },      // Service: front three-quarter
    { turn: .2, back: 3.6 },       // Condition: nearly side-on, so there is a lot of door to get muddy
    { turn: -.5, back: 5.5 },      // Date: the tail
    { turn: .7, back: 4.7 },       // Details
    { turn: .62 + Math.PI * 2, back: 4.6 }, // Thanks: one proud turn
  ];
  const PLATE = { turn: 1.02, back: 1.9 }; // while the name is typed: closer, nose towards us

  /* ---------- Renderer and light ---------- */
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.outputEncoding = T.sRGBEncoding;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.setClearColor(0, 0);
  renderer.debug.checkShaderErrors = false;        // checking makes the page wait for every shader

  const scene = new T.Scene();
  function studioLight() {
    const env = new T.Scene();
    env.add(new T.Mesh(new T.SphereGeometry(40, 64, 32), new T.ShaderMaterial({
      side: T.BackSide, depthWrite: false,
      vertexShader: 'varying vec3 vP; void main() { vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec3 vP;
        void main() {
          float y = vP.y;
          vec3 c = y > 0. ? mix(vec3(.78), vec3(1.25), smoothstep(.02, .7, y)) : mix(vec3(.62), vec3(.07), smoothstep(0., .18, -y));
          gl_FragColor = vec4(c, 1.);
        }`,
    })));
    const box = (w, h, x, y, z, i) => {
      const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(i, i, i), side: T.DoubleSide }));
      m.position.set(x, y, z); m.lookAt(0, 0, 0); env.add(m);
    };
    box(36, 7, 0, 24, 6, 6);      // long overhead softbox
    box(4, 18, -22, 9, 14, 3.2);  // tall strips at the front corners
    box(4, 18, 22, 9, 14, 3.2);
    box(30, 3, 0, 6, 30, 1.6);    // low strip behind the camera: the line along the doors
    const pmrem = new T.PMREMGenerator(renderer);
    const tex = pmrem.fromScene(env, .02).texture;
    pmrem.dispose();
    return tex;
  }
  scene.environment = studioLight();
  const key = new T.DirectionalLight(0xffffff, .35);
  key.position.set(-4, 9, 7);
  scene.add(key);

  const camera = new T.PerspectiveCamera(20, 1, .5, 120);

  /* ---------- A soft contact shadow, baked once per car from below ---------- */
  const quadCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2));
  const blurMat = new T.ShaderMaterial({
    uniforms: { map: { value: null }, d: { value: new T.Vector2() } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `uniform sampler2D map; uniform vec2 d; varying vec2 vUv;
      void main() {
        vec4 s = texture2D(map, vUv) * .1633;
        s += (texture2D(map, vUv + d) + texture2D(map, vUv - d)) * .1531;
        s += (texture2D(map, vUv + 2. * d) + texture2D(map, vUv - 2. * d)) * .12245;
        s += (texture2D(map, vUv + 3. * d) + texture2D(map, vUv - 3. * d)) * .0918;
        s += (texture2D(map, vUv + 4. * d) + texture2D(map, vUv - 4. * d)) * .051;
        gl_FragColor = s;
      }`,
    depthTest: false, depthWrite: false,
  });
  quad.material = blurMat;
  const depthMat = new T.MeshDepthMaterial();
  depthMat.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace('gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );',
      'gl_FragColor = vec4( vec3( 0.0 ), pow( 1.0 - fragCoordZ, 1.3 ) * 1.4 );');
  };
  depthMat.depthTest = depthMat.depthWrite = false;

  function bakeShadow(model) {
    const box = new T.Box3().setFromObject(model), size = box.getSize(new T.Vector3());
    const w = size.x + 2.2, d = size.z + 2.6, N = 512;
    const a = new T.WebGLRenderTarget(N, N), b = new T.WebGLRenderTarget(N, N);
    a.texture.generateMipmaps = b.texture.generateMipmaps = false;
    const cam = new T.OrthographicCamera(-w / 2, w / 2, d / 2, -d / 2, 0, .9);
    cam.rotation.x = Math.PI / 2;                 // from the floor, looking up at the car
    const bake = new T.Scene(), parent = model.parent;
    bake.add(model);
    bake.overrideMaterial = depthMat;
    renderer.setRenderTarget(a); renderer.clear(); renderer.render(bake, cam);
    bake.overrideMaterial = null;
    parent.add(model);
    const pass = (from, to, dx, dy) => { blurMat.uniforms.map.value = from.texture; blurMat.uniforms.d.value.set(dx / N, dy / N); renderer.setRenderTarget(to); renderer.render(quad, quadCam); };
    for (const r of [7, 4.5, 2.6, 1.5, .8]) { pass(a, b, r, 0); pass(b, a, 0, r); }
    renderer.setRenderTarget(null);
    b.dispose();
    const plane = new T.Mesh(new T.PlaneGeometry(w, d).rotateX(Math.PI / 2),
      new T.MeshBasicMaterial({ map: a.texture, transparent: true, depthWrite: false, opacity: .95, toneMapped: false }));
    plane.scale.y = -1;
    plane.position.set((box.min.x + box.max.x) / 2, .003, (box.min.z + box.max.z) / 2);
    plane.renderOrder = -1;
    return plane;
  }

  // The cars share a sheet of 16 plates (2 across, 8 down). All of them show the visitor's name, or AUGUSTO.
  const plateCanvas = document.createElement('canvas'); plateCanvas.width = plateCanvas.height = 1024;
  const plates = new T.CanvasTexture(plateCanvas);
  plates.flipY = false; plates.encoding = T.sRGBEncoding; plates.anisotropy = 8;
  function drawPlates(text) {
    const g = plateCanvas.getContext('2d');
    g.setTransform(2, 0, 0, 2, 0, 0);
    g.fillStyle = '#e9e9e6'; g.fillRect(0, 0, 512, 512);
    for (let r = 0; r < 8; r++) for (let k = 0; k < 2; k++) {
      const x = k * 256, y = r * 64;
      g.fillStyle = '#fbfbf9'; g.beginPath(); g.roundRect(x + 4, y + 4, 248, 56, 7); g.fill();
      g.lineWidth = 2.5; g.strokeStyle = '#1d1f22'; g.stroke();
      g.fillStyle = '#1d1f22'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = '700 40px Arial, Helvetica, sans-serif';
      g.fillText(text || 'AUGUSTO', x + 128, y + 34, 226);
    }
    plates.needsUpdate = true;
  }
  drawPlates('');

  /* ---------- Mud, drawn inside every material ----------
     uDirt is how much (0 to 1). uSweep cleans the car from nose to tail: everything in front of it is washed,
     with a wet glint along the edge. Body mud sits in car space; wheel mud turns with the wheel. */
  const INSIDE = /^(Carpet|Headliner|Seat|Wood|Screen|Speaker|Belt|Pedal|Trim|Skin|Plate$)/;
  // Random values, smoothed by the graphics card. Green holds red shifted by (37, 17), which is the next layer in z.
  const noiseTex = (() => {
    const n = 128, v = new Uint8Array(n * n), px = new Uint8Array(n * n * 4);
    let s = 20261219;
    for (let i = 0; i < v.length; i++) { s = Math.imul(s ^ s >>> 15, 1 | s) + 0x6D2B79F5 | 0; v[i] = (s ^ s >>> 14) >>> 24; }
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const o = (y * n + x) * 4;
      px[o] = v[y * n + x]; px[o + 1] = v[(y + 17) % n * n + (x + 37) % n]; px[o + 3] = 255;
    }
    const t = new T.DataTexture(px, n, n);
    t.wrapS = t.wrapT = T.RepeatWrapping; t.minFilter = t.magFilter = T.LinearFilter; t.needsUpdate = true;
    return t;
  })();
  const NOISE = `
    uniform float uDirt, uSweep; uniform vec2 uKind; uniform sampler2D uNoise; varying vec3 vCar; varying vec3 vMud; varying float vUp;
    float n3(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
      vec2 g = texture2D(uNoise, (i.xy + vec2(37., 17.) * i.z + f.xy + .5) / 128.).rg; return mix(g.r, g.g, f.z); }
    float fbm(vec3 p) { return (n3(p) * .5 + n3(p * 2.07 + 3.1) * .25 + n3(p * 4.28 + 9.5) * .125 + n3(p * 8.87 + 22.8) * .0625) / .9375; }`;
  const MUD = `
    float mud = 0.; float wet = 0.;
    if (uDirt > .001) {
      float big = fbm(vMud * 1.9 + 4.), fine = fbm(vMud * 8.5 + 9.);
      float low = 1. - smoothstep(.2, 1.25, vCar.y);                                                       // thicker near the ground
      float arch = exp(-pow((abs(vCar.z) - 1.48) * 1.5, 2.)) * (1. - smoothstep(.55, 1.3, vCar.y));         // spray round the wheels
      float film = smoothstep(0., .06, uDirt) * (.05 + .34 * smoothstep(.35, .75, big) * (.55 + uDirt) + .16 * max(vUp, 0.)) * (.7 + .6 * low); // dust everywhere
      float line = .70 - uDirt * .22 - low * (.03 + .09 * uDirt) - arch * .1 * min(uDirt * 3., 1.);
      float cake = smoothstep(line - .13, line + .08, big * .58 + fine * .42) * smoothstep(.04, .2, uDirt); // patches of mud
      mud = clamp(max(film, cake * (.38 + .4 * fine + .5 * uDirt)), 0., .97) * mix(1., .35 + .6 * uDirt, uKind.y);      // it slides off glass
      float edge = uSweep - vCar.z + (fine - .5) * .35;
      mud *= smoothstep(0., .12, edge);
      wet = smoothstep(-.34, 0., edge) * (1. - smoothstep(0., .1, edge));
      vec3 dust = vec3(.27, .205, .135), clay = mix(vec3(.04, .025, .015), vec3(.225, .155, .095), clamp(fine * 1.5 - .3 + (.5 - big) * 1.3, 0., 1.));
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(dust, clay, clamp(cake * 1.1, 0., 1.)), mud);
      diffuseColor.a = mix(diffuseColor.a, 1., mud);
    }`;
  // One shader for everything, so the graphics card has few to build. kind: is it a wheel, is it glass.
  function muddy(m, u, kind) {
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, u, { uKind: { value: kind }, uNoise: { value: noiseTex } });
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform mat4 uInv; uniform vec2 uKind; varying vec3 vCar; varying vec3 vMud; varying float vUp;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          mat4 toCar = uInv * modelMatrix; vCar = (toCar * vec4(transformed, 1.)).xyz;
          vMud = mix(vCar, position * 1.6, uKind.x); vUp = (mat3(toCar) * normal).y * (1. - uKind.x);`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>' + NOISE)
        .replace('#include <color_fragment>', '#include <color_fragment>' + MUD)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(mix(roughnessFactor, .94, mud), .04, wet);')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= 1. - mud;')
        .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
          #ifdef USE_CLEARCOAT
            material.clearcoat *= 1. - min(mud * 1.2, 1.);
          #endif`)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(.75, .85, 1.) * wet * .55;');
    };
    m.customProgramCacheKey = () => 'mud';
  }
  const calm = async () => { await pause(0); await window.filmIdle?.(); }; // heavy work waits while a part of the film plays
  const pause = ms => new Promise(ok => setTimeout(ok, ms));
  // Building shaders is the slow part of getting ready. Start them all at once, let the graphics card work through them
  // in the background, and only then use them, so the film keeps playing smoothly while this happens.
  async function warmUp() {
    const gl = renderer.getContext(), ext = gl.getExtension('KHR_parallel_shader_compile');
    if (ext) {
      const ask = gl.getProgramParameter;
      gl.getProgramParameter = (p, q) => q === gl.ACTIVE_UNIFORMS ? 0 : ask.call(gl, p, q); // asking now would wait for each in turn
      try { renderer.compile(scene, camera); } finally { delete gl.getProgramParameter; }
      for (const p of renderer.info.programs) {
        while (!gl.getProgramParameter(p.program, ext.COMPLETION_STATUS_KHR)) await pause(16);
        const list = p.getUniforms(), real = new list.constructor(gl, p.program);
        list.seq = real.seq; list.map = real.map;
      }
      scene.traverse(o => [].concat(o.material || []).forEach(m => renderer.properties.remove(m)));
    }
    renderer.compile(scene, camera);
  }

  /* ---------- Loading the cars ---------- */
  /* A car file is a script holding one long string, so it also loads straight from a folder. The six characters a script
     can't hold are written as = and the character 64 places on. On a website the same file is read without running it. */
  let turn = Promise.resolve();
  const carBytes = async key => {
    const url = `media/cars/${key}.js`;
    if (!fromFolder) {
      const r = await fetch(url);
      if (!r.ok) throw new Error(url);
      return new Uint8Array(await r.arrayBuffer()).subarray(12, -1); // without window.CAR=" and the last "
    }
    const el = document.createElement('script'); el.charset = 'x-user-defined'; el.src = url;
    await new Promise((ok, no) => { el.onload = ok; el.onerror = () => no(new Error(url)); document.head.append(el); });
    const text = window.CAR, b = new Uint8Array(text.length); window.CAR = null;
    for (let i = 0; i < b.length; i++) b[i] = text.charCodeAt(i); // keeps the low 8 bits
    return b;
  };
  const loadCar = async spec => {
    const b = await (turn = turn.catch(() => {}).then(() => carBytes(spec.key))), out = new Uint8Array(b.length);
    let n = 0;
    for (let i = 0; i < b.length; i++) out[n++] = b[i] === 61 ? b[++i] - 64 : b[i];
    const glb = await window.unpackCar(new Blob([out.subarray(0, n)]).stream());
    await calm();
    return new Promise((ok, no) => new T.GLTFLoader().parse(glb, '', ok, no));
  };

  const cars = [];
  function addPlates(model) { // the ute came without any: one on the bumper, one under the tailgate
    const geo = new T.PlaneGeometry(.46, .115), uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * .5, (1 - uv.getY(i)) * .125);
    const mat = new T.MeshStandardMaterial({ name: 'Plate', map: plates, roughness: .5, metalness: 0 });
    for (const [y, z, turn] of [[.56, 2.275, 0], [.66, -2.53, Math.PI]]) { // measured on this model
      const plate = new T.Mesh(geo, mat);
      plate.position.set(0, y, z);
      plate.rotation.y = turn;
      model.add(plate);
    }
  }
  async function build() {
    const loaded = await Promise.all(CARS.map(loadCar));
    for (const [i, gltf] of loaded.entries()) {
      await calm();                                                     // let the page breathe between cars
      const spec = CARS[i], model = gltf.scene;
      const u = { uDirt: { value: 0 }, uSweep: { value: 99 }, uInv: { value: new T.Matrix4() } };
      const inside = { ...u, uDirt: { value: 0 } }; // seats and carpets stay clean
      model.updateMatrixWorld(true);
      if (spec.plates) addPlates(model);
      model.traverse(o => { // lay the bands across the tail-light by height
        if (!o.isMesh || o.material.name !== 'Lamp_Tail') return;
        const pos = o.geometry.attributes.position, uv = new Float32Array(pos.count * 2), v = new T.Vector3();
        let lo = 9, hi = -9; const ys = [];
        for (let k = 0; k < pos.count; k++) { const y = v.fromBufferAttribute(pos, k).applyMatrix4(o.matrixWorld).y; ys.push(y); lo = Math.min(lo, y); hi = Math.max(hi, y); }
        ys.forEach((y, k) => { uv[k * 2] = .5; uv[k * 2 + 1] = (y - lo) / (hi - lo); });
        o.geometry.setAttribute('uv', new T.BufferAttribute(uv, 2));
      });
      // wheels: spin about the axle; the front pair also steer
      const wheels = [], rolling = new Map();
      model.traverse(o => {
        const name = /^Wheel_([FR])([LR])$/.exec(o.name);
        if (!name) return;
        const base = o.quaternion.clone();
        const axle = new T.Vector3(1, 0, 0).applyQuaternion(base);
        wheels.push({ o, base, front: name[1] === 'F', flip: Math.sign(axle.x) || 1, r: o.position.y, z: o.position.z });
        o.traverse(m => m.isMesh && rolling.set(m, true));
      });
      const done = new Map();
      const dress = (m, wheel) => {
        const id = m.uuid + wheel;
        if (done.has(id)) return done.get(id);
        const d = m.clone(), p = spec.mats[m.name];
        if (p) { d.color.setRGB(...p.c); d.metalness = p.m; d.roughness = p.r; if (p.env) d.envMapIntensity = p.env; if (p.map) d.map = p.map; if (p.a) { d.transparent = true; d.opacity = p.a; d.depthWrite = false; } if (p.coat && 'clearcoat' in d) { d.clearcoat = p.coat; d.clearcoatRoughness = .04; } }
        if (m.name === 'Plate' && m.map) d.map = plates;
        muddy(d, INSIDE.test(m.name) ? inside : u, new T.Vector2(wheel ? 1 : 0, /Window|Glass|Lamp/i.test(m.name) ? 1 : 0));
        done.set(id, d);
        return d;
      };
      model.traverse(o => { if (o.isMesh) o.material = Array.isArray(o.material) ? o.material.map(m => dress(m, rolling.has(o))) : dress(o.material, rolling.has(o)); });
      const holder = new T.Group();
      holder.add(model);
      holder.add(bakeShadow(model));
      scene.add(holder);
      const zs = wheels.map(w => w.z);
      cars.push({ spec, holder, wheels, u, r: wheels[0]?.r || .35, wheelbase: zs.length ? Math.max(...zs) - Math.min(...zs) : 2.9, o: 0, x: 0, z: 0, yaw: SIDE, spin: 0, steer: 0 });
    }
    await calm();
    resize();
    place(.016);
    await warmUp();
    await calm();
    renderer.render(scene, camera);    // sends the pictures to the graphics card now, not on the first drag
  }

  /* ---------- Framing ---------- */
  let W = 1, H = 1, stand = 1, portrait = false, viewW = 7, viewH = 4, gap = 5, dist = 11, floor = .87;
  // Sharpness. A computer that can't keep up gets a slightly softer car. Changing it takes a moment, so it is judged over
  // whole movements and only changed while the car stands still.
  let full = 1, soft = 1, frames = 0, spent = 0;
  function sharpness() {
    const r = full * soft;
    if (canvas.width === Math.floor(W * r) && canvas.height === Math.floor(H * r)) return; // the same size: resizing anyway would cost a pause
    renderer.setPixelRatio(r); renderer.setSize(W, H, false);
  }
  function keepUp() {
    const slow = frames > 60 && spent / frames > 24;                                       // under about 42 pictures a second
    if (frames > 60) frames = spent = 0;
    if (!slow || soft < .7) return;
    soft -= .18; sharpness(); place(.016); renderer.render(scene, camera);
  }
  function resize() {
    W = innerWidth; H = innerHeight; portrait = W <= H;
    stand = H <= 620 ? 178 : clamp(H * .34, 204, 400);   // upright: how far down the tyres stand beside a step (--stand in style.css)
    full = Math.min(devicePixelRatio, W * H > 9e5 ? 1.5 : 2); // big screens: 1.5x is sharp and much lighter
    sharpness();
    const aspect = W / H;
    viewW = portrait ? 5.75 : 7.55;                        // metres across the screen at the car
    viewH = viewW / aspect;
    if (!portrait && viewH < 3.5) { viewH = 3.5; viewW = viewH * aspect; } // very wide screens: keep the car from growing too tall
    if (!portrait && viewH > 5) { viewH = 5; viewW = viewH * aspect; }
    dist = portrait ? 14 : 11;
    floor = portrait ? .64 : H < 480 ? .82 : .868;                         // where the tyres meet the floor, from the top
    const camY = (floor - .5) * viewH;
    camera.aspect = aspect;
    camera.fov = T.MathUtils.radToDeg(2 * Math.atan(viewH / 2 / dist));
    camera.position.set(0, camY, dist + .95);              // .95 m: the near side of the car sits at the framing distance
    camera.lookAt(0, camY, 0);
    camera.updateProjectionMatrix();
    // the next car just peeks in at the screen edge, already turned towards us
    gap = portrait ? viewW / 2 + 2.4 : viewW / 2 * (dist + 1.2) / dist + 1.32;
    dirty = true;
  }

  /* ---------- Motion ---------- */
  const mod = i => ((Math.round(i) % N) + N) % N;
  let track = 0, vel = 0, target = 0;            // the line-up is endless: which place is in front, as a float
  let park = 0, parkTo = 0, at = 0, plateLook = false;
  const yaw = { x: 0, v: 0 }, back = { x: 3.7, v: 0 }, look = { x: 0, v: 0 }; // springs: turn, distance, the cursor
  let spun = 0, spinV = 0;                       // how far the visitor has spun the car themselves
  const mud = { now: 0, to: 0, sweep: 99, rate: 4 };
  let aimX = 0, intro = null, dirty = true, running = false, last = 0, drag = null, front = -1;

  // a spring that settles: returns true while it is still moving
  function spring(s, to, k, z, dt) {
    if (still.matches) { const m = s.x !== to; s.x = to; s.v = 0; return m; }
    s.v += (k * (to - s.x) - 2 * Math.sqrt(k) * z * s.v) * dt; s.x += s.v * dt;
    if (Math.abs(to - s.x) < 4e-4 && Math.abs(s.v) < 4e-4) { s.x = to; s.v = 0; return false; }
    return true;
  }
  const pose = () => at === 4 && plateLook ? PLATE : POSES[at] || POSES[1];

  const qx = new T.Quaternion(), qy = new T.Quaternion(), X = new T.Vector3(1, 0, 0), Y = new T.Vector3(0, 1, 0);
  function place(dt) {
    const p = inOut(park), chosen = mod(target);
    const scale = (dist) / (dist + back.x);                 // how much smaller the parked car looks
    cars.forEach((c, i) => {
      let o = i - track; o -= Math.round(o / N) * N;        // places away from the front, the short way round
      const k = Math.tanh(1.7 * o) / Math.tanh(1.7);        // turns quickly, then holds
      let x = o * gap, z = -Math.min(1.6, Math.abs(o) ** 1.4 * 1.2), turn = SIDE + TURN * k;
      if (i === chosen) {
        x = mix(x, portrait ? 0 : -.234 * viewW / scale, p);
        z = mix(z, -(portrait ? back.x * .18 : back.x), p);
        turn = mix(turn, SIDE + yaw.x + spun + look.x, p);
      } else x += Math.sign(o || 1) * gap * 1.4 * p;        // the others drive off
      const jumped = Math.abs(o - c.o) > 1;                 // went round the back of the line-up, out of sight
      const dx = x - c.x, dz = z - c.z, fwd = jumped ? 0 : dx * Math.sin(c.yaw) + dz * Math.cos(c.yaw);
      c.spin += fwd / c.r;                                  // wheels roll by how far the car moved along its nose
      let want = !jumped && Math.abs(fwd) > 1e-4 ? clamp((turn - c.yaw) / fwd * c.wheelbase, -.45, .45) : 0;
      if (i === chosen && p > .6) want = clamp((turn - c.yaw) / dt * .3, -.42, .42); // turning on the spot: they lead the turn
      c.steer += (want - c.steer) * Math.min(1, dt * 9);
      c.o = o; c.x = x; c.z = z; c.yaw = turn;
      c.holder.position.set(x, 0, z);
      c.holder.rotation.y = turn;
      c.holder.visible = i === chosen && p > 0 ? true : Math.abs(o) < 1.45 && p < .98;
      // the huge word slides and fades with its car
      const word = B.words[i];
      word.style.opacity = clamp(1 - Math.abs(o) * 1.45, 0, 1).toFixed(3);
      word.style.transform = `translate3d(${(o * 24).toFixed(2)}vw,0,0)`;
      if (!c.holder.visible) return;                        // off the screen: nothing more to work out
      c.holder.updateMatrixWorld(true);
      c.u.uInv.value.copy(c.holder.matrixWorld).invert();
      const dirtyCar = i === chosen;
      c.u.uDirt.value = dirtyCar ? mud.now : 0; c.u.uSweep.value = mud.sweep;
      for (const w of c.wheels) {
        qx.setFromAxisAngle(X, c.spin * w.flip);
        w.o.quaternion.copy(w.base).multiply(qx);
        if (w.front) w.o.quaternion.premultiply(qy.setFromAxisAngle(Y, c.steer));
      }
    });
    if (portrait && p) { // upright: lift the car into the top of the screen
      const now = .5 + (floor - .5) * dist / (dist + back.x * .18);
      camera.setViewOffset(W, H, 0, (H * now - stand) * p, W, H);
    } else if (camera.view?.enabled) camera.clearViewOffset();
    const f = mod(track);
    if (f !== front) { front = f; if (at === 0) B.drove(f); }
  }

  function frame(now) {
    if (now - last < 150) { frames++; spent += now - last; } // longer is a hidden tab or a one-off pause
    const dt = clamp((now - last) / 1000, .001, .05);
    last = now;
    let moving = false;
    if (intro) {
      const p = clamp((now - intro.t0) / intro.ms, 0, 1);
      track = intro.from + (intro.to - intro.from) * outCubic(p);
      if (p >= 1) intro = null;
      moving = true;
    } else if (drag?.line) moving = true;
    else {
      const s = { x: track, v: vel };
      if (spring(s, target, 22, .95, dt)) moving = true;      // a soft spring to the chosen car
      track = s.x; vel = s.v;
    }
    if (park !== parkTo) { park = still.matches ? parkTo : clamp(park + Math.sign(parkTo - park) * dt / 1.25, 0, 1); moving = true; }
    if (at > 0 || park > 0) {
      const to = pose();
      if (spring(yaw, to.turn, at === 5 ? 5 : plateLook ? 16 : 20, at === 5 ? 1 : .78, dt)) moving = true;
      if (spring(back, to.back, 14, .95, dt)) moving = true;
      if (spring(look, at > 0 ? aimX * .07 : 0, 18, 1, dt)) moving = true;
      if (!drag && spinV) { spun += spinV * dt; spinV *= Math.exp(-dt * 2.2); if (Math.abs(spinV) < .01) spinV = 0; moving = true; }
    }
    if (mud.sweep < 50) {                                     // washing: the clean edge runs from nose to tail
      mud.sweep -= dt * 6.4 / (still.matches ? .01 : 1.15); moving = true;
      if (mud.sweep < -3.2) { mud.sweep = 99; mud.now = 0; }
    } else if (mud.now !== mud.to) {
      mud.now += (mud.to - mud.now) * (1 - Math.exp(-dt * (still.matches ? 999 : mud.rate)));
      if (Math.abs(mud.to - mud.now) < .002) mud.now = mud.to;
      moving = true;
    }
    if (cars.some(c => Math.abs(c.steer) > .002)) moving = true;   // let the wheels straighten
    if (moving || dirty) { place(dt); renderer.render(scene, camera); dirty = false; }
    if (moving && root.open) return void requestAnimationFrame(frame);
    running = false;
    keepUp();
  }
  function wake() { if (!running && cars.length && root.open) { running = true; last = performance.now() - 8; requestAnimationFrame(frame); } }

  /* ---------- Dragging: past the cars on step one, round the car after that ---------- */
  const fine = matchMedia('(pointer: fine)');
  root.addEventListener('pointermove', e => {
    if (fine.matches) {
      bubble.style.transform = `translate3d(${e.clientX}px,${e.clientY}px,0)`;
      bubble.classList.toggle('on', root.classList.contains('ready') && at < 5 && (e.target === canvas && (at === 0 || e.clientX < W * .56) || !!drag?.live));
      const x = e.clientX / W * 2 - 1, y = e.clientY / H * 2 - 1;
      root.style.setProperty('--px', x.toFixed(3)); root.style.setProperty('--py', y.toFixed(3));
      if (!drag && at > 0) { aimX = x; wake(); }
    }
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x0;
    if (!drag.live && Math.abs(dx) > 6) { drag.live = true; intro = null; if (at === 0) drag.line = true; }
    if (!drag.live) return;
    const now = performance.now(), ms = Math.max(8, now - drag.tLast);
    drag.tLast = now;
    if (drag.line) {
      const t = drag.t0 - dx / (gap / viewW * W);             // a screen's worth of dragging is about one car
      drag.v = drag.v * .5 + (t - track) / ms * 1000 * .5;
      track = t;
    } else {
      const s = drag.s0 + dx * 6 / Math.max(W * .55, 400);
      drag.v = drag.v * .5 + (s - spun) / ms * 1000 * .5;
      spun = s;
    }
    wake();
  });
  canvas.addEventListener('pointerdown', e => {
    if (at === 5 || !cars.length || (e.pointerType === 'mouse' && e.button)) return;
    drag = { id: e.pointerId, x0: e.clientX, t0: track, s0: spun, v: 0, tLast: performance.now(), live: false };
    spinV = 0;
    canvas.setPointerCapture(e.pointerId);
    bubble.classList.add('down');
  });
  const letGo = e => {
    if (!drag || e.pointerId !== drag.id) return;
    bubble.classList.remove('down');
    const v = performance.now() - drag.tLast > 90 ? 0 : drag.v; // held still before letting go: no throw
    if (drag.line) { target = Math.round(track + clamp(v * .25, -.6, .6)); vel = v * .5; }
    else if (drag.live) spinV = clamp(v, -9, 9);
    drag = null;
    wake();
  };
  canvas.addEventListener('pointerup', letGo);
  canvas.addEventListener('pointercancel', letGo);
  root.addEventListener('pointerleave', () => bubble.classList.remove('on'));
  let wheelAt = 0;
  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    if (at !== 0) return;
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY, now = performance.now();
    if (Math.abs(d) < 8 || now - wheelAt < 550) return;
    wheelAt = now; intro = null; target = Math.round(target) + Math.sign(d); wake();
  }, { passive: false });
  addEventListener('resize', () => { if (root.open && cars.length) { resize(); wake(); } });

  /* ---------- What main.js and booking.js call ---------- */
  let ready = null;
  const face = i => { target = Math.round(target); const d = ((i - mod(target)) % N + N) % N; target += d > N / 2 ? d - N : d; }; // the short way round
  window.Studio = {
    load() { return ready ||= build().then(() => { root.classList.add('ready'); B.ready(); }); },
    enter() {
      resize();
      at = B.step(); plateLook = false; drag = null; vel = 0; spun = spinV = 0;
      park = parkTo = at > 0 ? 1 : 0;
      yaw.x = pose().turn; yaw.v = 0; back.x = pose().back; back.v = 0;
      mud.sweep = 99; mud.now = 0; mud.to = at === 2 ? Math.max(.06, B.dirt()) : 0;
      face(B.car());
      if (at > 0 || still.matches) { track = target; intro = null; }
      else { track = target - 1.35; intro = { from: track, to: target, t0: performance.now() + 250, ms: 2300 }; } // the car in front drives in from the right
      cars.forEach((c, i) => { let o = i - track; o -= Math.round(o / N) * N; c.o = o; c.x = o * gap; c.z = 0; c.yaw = SIDE; c.steer = 0; });
      front = mod(target);
      place(.016); renderer.render(scene, camera);
      wake();
    },
    leave() { drag = null; bubble.classList.remove('on', 'down'); },
    step(n, dirt) {
      if (n === at) return;
      // take the visitor's own spin into the car's turn, so it unwinds the short way
      yaw.x += spun; spun = spinV = 0; yaw.x -= Math.round((yaw.x - (POSES[n]?.turn || 0)) / (Math.PI * 2)) * Math.PI * 2;
      if (at === 0) { yaw.x = 0; yaw.v = 0; back.x = POSES[1].back; intro = null; face(B.car()); }
      if (n === 5) yaw.x -= 0; // Thanks: the pose is a full turn away
      at = n; parkTo = n > 0 ? 1 : 0; plateLook = false;
      bubble.classList.remove('on');
      if (dirt !== null) { mud.sweep = 99; mud.to = Math.max(.06, dirt); mud.rate = 2.6; }   // the mud builds up
      else if (mud.now > 0 && mud.sweep > 50) { mud.to = 0; mud.sweep = 3.1; }                 // moving on washes it off
      wake();
    },
    car(i) { intro = null; face(i); wake(); },
    dirt(v) { mud.sweep = 99; mud.to = Math.max(.06, v); mud.rate = 11; wake(); },
    nudge(k) { if (!still.matches) { yaw.v += 1.7 * k; wake(); } },     // a little shrug when a choice changes
    plate(text) { drawPlates(text); dirty = true; wake(); },
    lookAtPlate(on) { plateLook = on; wake(); },
    resting: () => !running && cars.length > 0,   // nothing is moving
  };
})();
