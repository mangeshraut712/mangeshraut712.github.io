/* global document, window, devicePixelRatio, fetch, Option, cancelAnimationFrame, requestAnimationFrame */
import { district } from './district.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const $ = selector => document.querySelector(selector);
const canvas = $('canvas');
const status = $('#status');
const context = canvas.getContext('webgl2', { antialias: true });
if (!context) {
  status.textContent = 'This view needs WebGL 2. Try a browser with hardware acceleration enabled.';
  $('footer').hidden = true;
  $('nav').remove();
} else {
  Promise.all(
    ['pune', 'philly'].map(async city => {
      const res = await fetch('assets/data/' + city + '.json');
      if (!res.ok) throw new Error('Map unavailable');
      return res.json();
    })
  )
    .then(maps => start(context, maps))
    .catch(() => {
      status.hidden = false;
      status.textContent = 'City data unavailable. Reload to try again.';
    });
}

function start(context, maps) {
  const renderer = new THREE.WebGLRenderer({ canvas, context });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(46, 1, 0.3, 1900);
  const orbit = new OrbitControls(camera, canvas);
  orbit.minDistance = 3;
  orbit.maxDistance = 720;
  orbit.maxPolarAngle = Math.PI * 0.49;
  orbit.enablePan = false;
  const sun = new THREE.DirectionalLight();
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, {
    left: -210,
    right: 210,
    top: 210,
    bottom: -210,
    near: 1,
    far: 900,
  });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias = 0.14;
  const sky = new THREE.HemisphereLight(0xfff3de, 0xbba796);
  scene.background = new THREE.Color();
  scene.fog = new THREE.Fog(0, 230, 870);
  scene.add(sun, sky);
  const geometries = {
    block: new THREE.BoxGeometry(),
    round: new THREE.CylinderGeometry(0.5, 0.5, 1, 20),
    roof: new THREE.CylinderGeometry(0, 0.7, 1, 4).rotateY(Math.PI / 4),
    crown: new THREE.ConeGeometry(0.5, 1, 16),
    leaf: new THREE.DodecahedronGeometry(0.5),
  };
  const matte = new THREE.MeshLambertMaterial();
  const dial = new THREE.MeshBasicMaterial();
  const lights = new THREE.MeshBasicMaterial();
  const batches = new Map();
  const city = new THREE.Group();
  scene.add(city);
  const clock = new THREE.Group();
  clock.position.set(6, 101, -49.8);
  clock.rotation.y = Math.PI;
  clock.scale.setScalar(4);
  scene.add(clock);
  for (const length of [0.94, 1.35]) {
    const hand = new THREE.Mesh(
      new THREE.BoxGeometry(0.15, length, 0.1).translate(0, length / 2, 0),
      new THREE.MeshBasicMaterial({ color: 0x182438 })
    );
    clock.add(hand);
  }
  let data, model;
  let pune = true;
  let street = false;
  const year = $('#year');
  const hour = $('#hour');
  const draw = () => {
    const distance = camera.position.distanceTo(orbit.target);
    scene.fog.near = distance + 55;
    scene.fog.far = distance + 535;
    renderer.render(scene, camera);
  };
  orbit.addEventListener('change', draw);

  // Batch by geometry and lighting so thousands of windows share one draw call.
  function place(x, y, z, w, h, d, color, primitive = 'block') {
    if (!batches.has(primitive)) batches.set(primitive, []);
    batches
      .get(primitive)
      .push([
        new THREE.Matrix4().makeScale(w, h, d).setPosition(x, y + h / 2, z),
        new THREE.Color(color),
      ]);
  }
  function rebuild() {
    city.children.forEach(mesh => mesh.dispose());
    city.clear();
    batches.clear();

    for (const [x, z] of data.trees) {
      const h = 5 + Math.abs(Math.sin(x + z)) * 5;
      place(x, 0, z, 0.5, h * 0.66, 0.5, 0x624736, 'round');
      place(x, h * 0.35, z, h * 0.72, h * 0.75, h * 0.72, x % 2 > 0 ? 0x456734 : 0x658347, 'leaf');
    }
    for (const [points, width] of data.roads) {
      if (width < 7) continue;
      for (let i = 1; i < points.length; i++) {
        const [x, z] = points[i - 1],
          dx = points[i][0] - x,
          dz = points[i][1] - z;
        const len = Math.hypot(dx, dz);
        for (let n = 9; n < len; n += 30) {
          const a = x + (dx * n - dz * (width / 2 + 0.4)) / len,
            b = z + (dz * n + dx * (width / 2 + 0.4)) / len;
          place(a, 0, b, 0.17, 5, 0.17, 0x383a40);
          place(a, 5, b, 0.65, 0.72, 0.65, 0xffce7e, 'lit');
        }
      }
    }
    if (pune) wada();
    else cityHall();
    for (const [primitive, entries] of batches) {
      const mesh = new THREE.InstancedMesh(
        geometries[primitive] || geometries.block,
        primitive === 'lit' ? lights : primitive === 'dial' ? dial : matte,
        entries.length
      );
      entries.forEach(([matrix, color], index) => {
        mesh.setMatrixAt(index, matrix);
        mesh.setColorAt(index, color);
      });
      mesh.castShadow = mesh.receiveShadow = primitive !== 'lit';
      city.add(mesh);
    }
    batches.clear();
    updateYear();
  }
  function updateYear() {
    model.year(year.valueAsNumber);
    $('output[for=year]').value = year.value;
    draw();
  }

  function wada() {
    const wood = 0x4e2517,
      sandstone = 0xbd7350;
    // Northern gatehouse, facing the open forecourt.
    place(1, 0, -71, 10, 9, 3, wood);
    for (let x = -3; x <= 5; x++) {
      place(x, 0.1, -72.55, 0.12, 8.7, 0.12, 0x99603c);
      for (let y = 1; y < 9; y++) place(x, y, -72.68, 0.23, 0.23, 0.26, 0xdaa14c, 'round');
    }
    for (const x of [-9, 11]) {
      place(x, 0, -71, 10.4, 12.5, 10.4, sandstone, 'round');
      for (const y of [1, 6, 11.8]) place(x, y, -71, 10.8, 0.35, 10.8, 0x784632, 'round');
    }
    place(1, 12, -67, 30, 1.2, 13, wood);
    place(1, 13, -67, 27, 5.6, 11, 0xf8d3a2);
    for (let x = -11; x <= 13; x += 2) {
      place(x, 13.4, -72.6, 1.5, 4, 0.35, wood);
      place(x, 13.4, -72.85, 0.13, 4, 0.3, sandstone);
    }
    place(1, 18.5, -67, 32, 4.2, 15, 0x853c20, 'roof');
    place(1, 22, -67, 0.18, 7, 0.18, wood);
    place(3.6, 26.3, -67, 5.2, 2.6, 0.14, 0xff7821);
    const ring = data.buildings.find(b => b[5] === 1145089204)[0][0];
    for (const [x, z] of ring.entries()) {
      // battlements follow the surveyed wall, including its rounded bastions

      const next = ring[(x + 1) % ring.length];
      const length = Math.hypot(next[0] - z[0], next[1] - z[1]);
      for (let i = 0; i < length; i += 3) {
        place(
          z[0] + ((next[0] - z[0]) * i) / length,
          12,
          z[1] + ((next[1] - z[1]) * i) / length,
          1.65,
          1.4,
          1.65,
          sandstone
        );
      }
    }
  }

  function cityHall() {
    const stone = 0xf3e8d5,
      slate = 0x42545a;
    for (const [x, z] of [
      [-47, -64],
      [64, -49],
      [-66, 46],
      [47, 65],
      [-12, 62],
      [-62, -10],
      [61, 10],
    ]) {
      place(x, 29, z, 18, 8, 18, stone);
      place(x, 37, z, 20, 12, 20, slate, 'roof');
      place(x, 49, z, 1, 5, 1, slate);
      for (const dx of [-7, 7])
        for (const dz of [-7, 7]) place(x + dx, 34, z + dz, 2.5, 8, 2.5, stone);
    }
    const x = 6,
      z = -37;
    // Masonry piers and recessed north portal.
    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        place(10 + side * (6 + i * 2.4), 0, -72, 1.4, 28, 1.6, stone, 'round');
      }
    }
    place(10, 0, -71, 9, 11, 2, 0x262327);
    place(10, 11, -71, 9, 5, 2, 0x262327, 'leaf');
    place(10, 26, -69, 30, 2, 9, stone);
    place(10, 28, -69, 28, 8, 8, slate, 'roof');
    place(x, 29, z, 29, 42, 29, stone);
    place(x, 70, z, 24, 41, 24, stone);
    for (const y of [38, 55, 69, 72, 91, 110])
      place(x, y, z, y < 72 ? 32 : 27, 1.6, y < 72 ? 32 : 27, 0xc6bba9);
    for (const side of [-1, 1]) {
      for (const a of [-8, -4, 0, 4, 8]) {
        for (const y of [40, 57, 74]) {
          const w = y > 70 ? 12 : 14.5;
          place(x + a, y, z + side * w, 2.2, 11, 0.3, slate);
          place(x + side * w, y, z + a, 0.3, 11, 2.2, slate);
        }
      }
      place(x, 94, z + side * 12, 14, 14, 0.5, slate);
      place(x, 95, z + side * 12.4, 12, 12, 0.4, 0xfff8db, 'dial');
    }
    place(x, 111, z, 26, 13, 26, slate, 'roof');
    place(x, 120, z, 16, 16, 16, stone, 'round');
    place(x, 135, z, 20, 17, 20, slate, 'crown');
    place(x, 150, z, 7, 6, 7, slate, 'round');
    place(x, 156, z, 3.8, 9, 3.8, 0x32453f, 'round');
    place(x, 165, z, 5, 0.6, 5, 0x32453f, 'round');
    place(x, 165.5, z, 2, 1.5, 2, 0x32453f, 'round');
  }
  function illuminate() {
    const t = hour.valueAsNumber;
    clock.children[0].rotation.z = (-t * Math.PI) / 6;
    clock.children[1].rotation.z = -t * 2 * Math.PI;
    const angle = ((t - 6) * Math.PI) / 12;
    const altitude = Math.sin(angle);
    const day = THREE.MathUtils.smoothstep(altitude, -0.25, 0.32);
    model.light(day);
    const twilight = Math.max(0, 1 - Math.abs(altitude) * 3);
    scene.background
      .set(0x101b38)
      .lerp(new THREE.Color(0x91c9ee), day)
      .lerp(new THREE.Color(0xf99662), twilight * 0.78);
    scene.fog.color.copy(scene.background);
    sky.intensity = 0.44 + day * 1.45;
    sun.position
      .set(Math.cos(angle), Math.max(0.18, altitude), 0.5)
      .normalize()
      .multiplyScalar(460);
    sun.color.set(0xfff4e3).lerp(new THREE.Color(0xff8844), twilight);
    sun.intensity = day * 2.1;
    lights.color.set(0xffffff).lerp(new THREE.Color(0x395075), day);
    $('output[for=hour]').value = [Math.floor(t), (t % 1) * 60]
      .map(n => String(n).padStart(2, '0'))
      .join(':');
    draw();
  }

  function frame() {
    const width = canvas.clientWidth,
      height = canvas.clientHeight;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    const offset = Math.min(0.17, ($('footer').offsetHeight / height) * 0.43);
    camera.setViewOffset(width, height, 0, height * offset, width, height);
    camera.updateProjectionMatrix();
    draw();
  }
  function position() {
    const scale = Math.max(1, Math.min(1.75, 0.74 / camera.aspect));
    orbit.maxPolarAngle = street ? Math.PI * 0.66 : Math.PI * 0.49;
    orbit.target.set(0, street ? (pune ? 8 : 45) : pune ? 6 : 76, pune ? -40 : -20);
    if (street) camera.position.set(pune ? 2 : 22, 2.1, pune ? -111 : -133);
    else
      camera.position.set(
        (pune ? -62 : 85) * scale,
        (pune ? 103 : 223) * scale,
        (pune ? -224 : -328) * scale
      );
    const road = $('#roads').value;
    if (road) {
      const segments = [];
      for (const [points, , name] of data.roads) {
        if (name !== road) continue;
        points.slice(1).forEach(([x, z], i) => {
          const [a, b] = points[i];
          const length = Math.hypot(x - a, z - b);
          if (length > 0)
            segments.push({
              x: (x + a) / 2,
              z: (z + b) / 2,
              dx: (x - a) / length,
              dz: (z - b) / length,
              length,
            });
        });
      }
      const segment = segments.sort((a, b) => b.length - a.length)[0];
      if (segment) {
        const { x, z, dx, dz } = segment;
        if (street) {
          camera.position.set(x, 1.8, z);
          orbit.target.set(x + dx * 6, 2.1, z + dz * 6);
        } else {
          orbit.target.set(x, 0, z);
          camera.position.set(x + 10, 195, z - 55);
        }
      }
    }
    orbit.enabled = !street;
    if (street) camera.lookAt(orbit.target);
    else orbit.update();
    $('#steps').hidden = !street;
    $('#view').textContent = street ? 'Aerial view' : 'Street view';
    draw();
  }
  function select(isPune) {
    if (model) {
      scene.remove(model.group);
      model.dispose();
    }
    pune = isPune;
    data = maps[pune ? 0 : 1];
    model = district(data, pune);
    scene.add(model.group);
    const roads = $('#roads');
    roads.replaceChildren(new Option('Go to street', ''));
    for (const name of [...new Set(data.roads.map(r => r[2]).filter(Boolean))].sort()) {
      roads.add(new Option(name, name));
    }
    illuminate();
    clock.visible = !pune;
    street = false;
    $('#pune').setAttribute('aria-pressed', String(pune));
    $('#philly').setAttribute('aria-pressed', String(!pune));
    $('h1').textContent = pune ? 'Shaniwar Wada' : 'City Hall';
    $('#region').textContent = pune ? 'Pune · India' : 'Philadelphia · USA';
    rebuild();
    frame();
    position();
  }
  $('#roads').onchange = position;
  let last;
  canvas.addEventListener('pointerdown', event => {
    if (!street) return;
    last = event;
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', event => {
    if (!street || !last || last.pointerId !== event.pointerId) return;
    const angles = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ');
    angles.y -= (event.clientX - last.clientX) * 0.005;
    angles.x = THREE.MathUtils.clamp(angles.x - (event.clientY - last.clientY) * 0.005, -1.3, 1.3);
    camera.quaternion.setFromEuler(angles);
    last = event;
    draw();
  });
  canvas.addEventListener('lostpointercapture', () => {
    last = null;
  });
  $('#pune').onclick = () => select(true);
  $('#philly').onclick = () => select(false);
  $('#view').onclick = () => {
    street = !street;
    position();
    canvas.focus();
  };
  $('#reset').onclick = () => {
    year.value = 2026;
    hour.value = 16;
    $('#roads').value = '';
    street = false;
    illuminate();
    updateYear();
    position();
  };
  let pending;
  year.oninput = () => {
    cancelAnimationFrame(pending);
    pending = requestAnimationFrame(updateYear);
  };
  hour.oninput = illuminate;
  window.addEventListener('resize', frame);
  window.addEventListener('keydown', event => {
    if (event.target.matches('input, select') || !event.key.startsWith('Arrow')) return;
    event.preventDefault();
    move(event.key);
  });
  $('#forward').onclick = () => move('ArrowUp');
  $('#back').onclick = () => move('ArrowDown');
  function move(key) {
    const movement = camera.getWorldDirection(new THREE.Vector3());
    movement.y = 0;
    movement.normalize();
    if (['ArrowLeft', 'ArrowRight'].includes(key)) movement.applyAxisAngle(camera.up, Math.PI / 2);
    if (['ArrowRight', 'ArrowDown'].includes(key)) movement.negate();
    movement.multiplyScalar(street ? 1.6 : 4);
    const next = (street ? camera.position : orbit.target).clone().add(movement);
    if (Math.max(Math.abs(next.x), Math.abs(next.z)) > 505) return;
    camera.position.add(movement);
    orbit.target.add(movement);
    draw();
  }
  select(true);
  status.hidden = true;
}
