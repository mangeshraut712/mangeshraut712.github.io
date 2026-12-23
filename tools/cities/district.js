/* global document */
import * as THREE from 'three';

// The source coordinates are local metres, east along X and south along Z.
function surface(data, pune) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 4096;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = pune ? '#c8b59a' : '#bcb8af';
  ctx.fillRect(0, 0, 4096, 4096);
  ctx.translate(2048, 2048);
  ctx.scale(4, 4);
  function trace(points) {
    ctx.moveTo(...points[0]);
    for (let i = 1; i < points.length; i++) ctx.lineTo(...points[i]);
  }
  if (pune) {
    ctx.fillStyle = '#8c9b54';
    ctx.fillRect(-64, -62, 138, 153);
    ctx.fillStyle = '#d3b889';
    ctx.fillRect(-4, -65, 9, 157);
    for (let z = -47; z <= 80; z += 31) {
      ctx.fillRect(-63, z, 136, 3);
      for (let x = -54; x < 70; x += 22) {
        ctx.strokeStyle = '#a38665';
        ctx.lineWidth = 1.6;
        ctx.strokeRect(x, z + 6, 14, 19);
      }
    }
  }
  for (const [rings, water] of data.land) {
    ctx.beginPath();
    rings.forEach(trace);
    ctx.fillStyle = water ? '#427985' : '#849c60';
    ctx.fill('evenodd');
  }
  ctx.lineJoin = ctx.lineCap = 'round';
  const roads = [...data.roads].sort((a, b) => a[1] - b[1]);
  for (const pass of ['curb', 'asphalt', 'paint']) {
    for (const [points, width, , bridge] of roads) {
      if (pass === 'paint' && width < 7) continue;
      ctx.beginPath();
      trace(points);
      ctx.setLineDash(pass === 'paint' ? [3, 5] : []);
      ctx.lineWidth = pass === 'paint' ? 0.25 : width + (pass === 'curb' ? 2 : 0);
      ctx.strokeStyle =
        pass === 'paint'
          ? '#f4eac8'
          : pass === 'curb'
            ? bridge
              ? '#978c79'
              : '#d8d2c5'
            : width < 3
              ? '#d9cbb6'
              : '#606269';
      ctx.stroke();
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1024, 1024),
    new THREE.MeshLambertMaterial({ map })
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.receiveShadow = true;
  return mesh;
}

// Repeat a facade in metre-scaled UVs. Each pane has an independent light mask.
function facade(glass) {
  const make = () => {
    const tile = document.createElement('canvas');
    tile.width = tile.height = 512;
    return tile.getContext('2d');
  };
  const wall = make(),
    light = make();
  wall.fillStyle = glass ? '#b0c4cf' : '#ffffff';
  wall.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 64; i++) {
    const x = (i % 8) * 64,
      y = Math.floor(i / 8) * 64;
    const inset = glass ? 2 : 14;
    const shade = (i * 71 + i * i * 3) % 41;
    wall.fillStyle = '#0002';
    wall.fillRect(x, y, 64, 3);
    wall.fillStyle = '#414951';
    wall.fillRect(x + inset - 2, y + 6, 68 - 2 * inset, glass ? 55 : 43);
    wall.fillStyle = `rgb(${65 + shade},${91 + shade},${110 + shade})`;
    wall.fillRect(x + inset, y + 9, 64 - 2 * inset, glass ? 49 : 36);
    if ((Math.sin(i * 12.9898) * 43758.5453) % 1 > 0.25) {
      light.fillStyle = i % 3 ? '#ffcc79' : '#fff4cd';
      light.fillRect(x + inset, y + 9, 64 - 2 * inset, glass ? 49 : 36);
    }
    for (const ctx of [wall, light]) {
      ctx.fillStyle = '#182633a6';
      ctx.fillRect(x + 31, y + 8, 2, glass ? 51 : 38);
      ctx.fillRect(x + inset, y + 18, 64 - 2 * inset, 2);
    }
    wall.fillStyle = '#0003';
    wall.fillRect(x + inset - 3, y + 49, 70 - 2 * inset, 4);
  }
  function repeat(ctx) {
    const texture = new THREE.CanvasTexture(ctx.canvas);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    return texture;
  }
  return new THREE.MeshLambertMaterial({
    vertexColors: true,
    map: repeat(wall),
    emissiveMap: repeat(light),
    emissive: 0xffffff,
    side: THREE.DoubleSide,
  });
}

export function district(data, pune) {
  const group = new THREE.Group();
  const ground = surface(data, pune);
  group.add(ground);
  const materials = [
    new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }),
    facade(false),
    facade(true),
  ];
  const positions = [],
    colors = [],
    uv = [],
    indices = [[], [], []],
    dates = [];
  function vertex(x, y, z, u, v, color) {
    positions.push(x, y, z);
    colors.push(color.r, color.g, color.b);
    uv.push(u, v);
  }
  const palette = pune
    ? [0xecd1ab, 0xe1a16f, 0xd0c5b5, 0xe6d4bd, 0xb2c2bd]
    : [0xb8977b, 0xdfd1bd, 0xcbb9a6, 0x975544, 0xb9ada7];
  for (const [rings, height, base, , date, key] of data.buildings) {
    const fort = key === 1145089204,
      hall = key === 42784676;
    const h = height || (pune ? 6 : 10) + (key % (pune ? 5 : 8)) * 3;
    const glass = h > 85 && !hall;
    const color = new THREE.Color(
      fort ? 0x935036 : hall ? 0xfff3df : glass ? 0xceddec : palette[key % palette.length]
    );
    const roof = new THREE.Color(
      fort ? 0xb67350 : hall ? 0x505d64 : pune && key % 4 === 0 ? 0xb56646 : 0x938e84
    );
    const start = positions.length / 3;
    const paths = rings.map(ring => ring.map(([x, z]) => new THREE.Vector2(x, z)));
    const faces = THREE.ShapeUtils.triangulateShape(paths[0], paths.slice(1));
    const points = paths.flat();
    for (const pt of points) vertex(pt.x, h, pt.y, 0, 0, roof);
    for (const [a, b, c] of faces) indices[0].push(start + a, start + c, start + b);
    for (const ring of paths) {
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i],
          b = ring[(i + 1) % ring.length];
        const offset = positions.length / 3;
        const u = Math.max(1, Math.round(a.distanceTo(b) / 3.1)) / 8;
        const v = Math.max(1, Math.round((h - base) / 3.5)) / 8;
        const shift = ((key + i * 7) % 8) / 8;
        vertex(a.x, base, a.y, shift, 0, color);
        vertex(b.x, base, b.y, u + shift, 0, color);
        vertex(b.x, h, b.y, u + shift, v, color);
        vertex(a.x, h, a.y, shift, v, color);
        indices[fort || h < 3 ? 0 : glass ? 2 : 1].push(
          offset,
          offset + 1,
          offset + 2,
          offset,
          offset + 2,
          offset + 3
        );
      }
    }
    // Animate estimated infill only where the map lacks a construction year.
    const estimated =
      fort || hall || h < 4
        ? 1916
        : Math.min(2026, 1916 + Math.floor(Math.min(h, 150) * 0.42) + (key % 60));
    dates.push([start, positions.length / 3, date || estimated]);
  }
  const geometry = new THREE.BufferGeometry();
  const coords = new THREE.Float32BufferAttribute(positions, 3);
  geometry.setAttribute('position', coords);
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices.flat());
  let offset = 0;
  indices.forEach((batch, i) => {
    geometry.addGroup(offset, batch.length, i);
    offset += batch.length;
  });
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  const buildings = new THREE.Mesh(geometry, materials);
  buildings.castShadow = buildings.receiveShadow = true;
  group.add(buildings);
  return {
    group,
    year(value) {
      for (const [start, end, built] of dates) {
        for (let i = start; i < end; i++) coords.setY(i, built > value ? -2 : positions[i * 3 + 1]);
      }
      coords.needsUpdate = true;
    },
    light(day) {
      materials[1].emissiveIntensity = materials[2].emissiveIntensity = 1 - day;
    },
    dispose() {
      for (const mat of [...materials, ground.material]) {
        mat.map?.dispose();
        mat.emissiveMap?.dispose();
        mat.dispose();
      }
      ground.geometry.dispose();
      geometry.dispose();
    },
  };
}
