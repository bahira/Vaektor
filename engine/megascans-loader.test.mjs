import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyMegascansFiles,
  parseMegascansMetadata,
  extractZipEntries,
  flipNormalMapY,
  heightToNormalMap,
  deriveRoughnessAndAOFromAlbedo,
  packMegascansORM,
  normalizeMeshToUnitBounds,
  parseFabGLB,
  inspectFabMegascansBundle,
  exportGLB,
  buildBoxMesh,
} from './index.mjs';

function buildTestZip(items) {
  // items: [{ name: string, data: Uint8Array, method: 0 | 8, rawData?: Uint8Array }]
  const enc = new TextEncoder();
  const localParts = [];
  const cdParts = [];
  let offset = 0;

  for (const item of items) {
    const nameBytes = enc.encode(item.name);
    const payload = item.data;
    const uncompSize = item.rawData ? item.rawData.length : payload.length;
    const method = item.method || 0;

    const lfh = new Uint8Array(30 + nameBytes.length);
    const ldv = new DataView(lfh.buffer);
    ldv.setUint32(0, 0x04034b50, true);
    ldv.setUint16(4, 20, true);
    ldv.setUint16(8, method, true);
    ldv.setUint32(18, payload.length, true);
    ldv.setUint32(22, uncompSize, true);
    ldv.setUint16(26, nameBytes.length, true);
    lfh.set(nameBytes, 30);

    const cdh = new Uint8Array(46 + nameBytes.length);
    const cdv = new DataView(cdh.buffer);
    cdv.setUint32(0, 0x02014b50, true);
    cdv.setUint16(4, 20, true);
    cdv.setUint16(6, 20, true);
    cdv.setUint16(10, method, true);
    cdv.setUint32(20, payload.length, true);
    cdv.setUint32(24, uncompSize, true);
    cdv.setUint16(28, nameBytes.length, true);
    cdv.setUint32(42, offset, true);
    cdh.set(nameBytes, 46);

    localParts.push(lfh, payload);
    cdParts.push(cdh);
    offset += lfh.length + payload.length;
  }

  let cdSize = 0;
  for (const c of cdParts) cdSize += c.length;
  const eocd = new Uint8Array(22);
  const edv = new DataView(eocd.buffer);
  edv.setUint32(0, 0x06054b50, true);
  edv.setUint16(8, items.length, true);
  edv.setUint16(10, items.length, true);
  edv.setUint32(12, cdSize, true);
  edv.setUint32(16, offset, true);

  const total = offset + cdSize + 22;
  const out = new Uint8Array(total);
  let p = 0;
  for (const part of localParts) { out.set(part, p); p += part.length; }
  for (const part of cdParts) { out.set(part, p); p += part.length; }
  out.set(eocd, p);
  return out;
}

async function deflateRaw(bytes) {
  const cs = new CompressionStream('deflate-raw');
  const w = cs.writable.getWriter();
  const wp = w.write(bytes).then(() => w.close());
  const rp = new Response(cs.readable).arrayBuffer();
  const [, ab] = await Promise.all([wp, rp]);
  return new Uint8Array(ab);
}

test('classifyMegascansFiles: 3D asset pack prefers LOD0, detects PBR maps, warns on DX normal', () => {
  const res = classifyMegascansFiles([
    'Icelandic_Boulder/Icelandic_Boulder_LOD2.glb',
    'Icelandic_Boulder/Icelandic_Boulder_LOD0.glb',
    'Icelandic_Boulder/Icelandic_Boulder_4K_Albedo.jpg',
    'Icelandic_Boulder/Icelandic_Boulder_4K_NormalDX.png',
    'Icelandic_Boulder/Icelandic_Boulder_4K_Roughness.jpg',
    'Icelandic_Boulder/Icelandic_Boulder_4K_AO.jpg',
    'Icelandic_Boulder/Icelandic_Boulder_4K_Displacement.jpg',
    'Icelandic_Boulder/metadata.json',
    '__MACOSX/._Icelandic_Boulder_LOD0.glb',
  ]);
  assert.equal(res.kind, '3d-asset');
  assert.equal(res.preferredLod, 'LOD0');
  assert.equal(res.meshFile, 'Icelandic_Boulder/Icelandic_Boulder_LOD0.glb');
  assert.equal(res.maps.albedo, 'Icelandic_Boulder/Icelandic_Boulder_4K_Albedo.jpg');
  assert.equal(res.maps.normal, 'Icelandic_Boulder/Icelandic_Boulder_4K_NormalDX.png');
  assert.equal(res.maps.roughness, 'Icelandic_Boulder/Icelandic_Boulder_4K_Roughness.jpg');
  assert.equal(res.maps.ao, 'Icelandic_Boulder/Icelandic_Boulder_4K_AO.jpg');
  assert.equal(res.maps.displacement, 'Icelandic_Boulder/Icelandic_Boulder_4K_Displacement.jpg');
  assert.deepEqual(res.lods, ['LOD0', 'LOD2']);
  assert.equal(res.fileCount, 8);
  assert.ok(res.warnings.some((w) => w.includes('DirectX')));
  assert.equal(res.readyForPbrBundle, true);

  const override = classifyMegascansFiles([
    'Rock_LOD0.glb',
    'Rock_LOD2.glb',
  ], { lod: 'LOD2' });
  assert.equal(override.meshFile, 'Rock_LOD2.glb');
  assert.equal(override.preferredLod, 'LOD2');
});

test('classifyMegascansFiles: surface pack with ORM and Gloss', () => {
  const res = classifyMegascansFiles([
    'Mossy_Slate_2K_BaseColor.webp',
    'Mossy_Slate_2K_ORM.png',
    'Mossy_Slate_2K_NormalGL.png',
    'Mossy_Slate_2K_Gloss.jpg',
  ]);
  assert.equal(res.kind, 'surface');
  assert.equal(res.maps.albedo, 'Mossy_Slate_2K_BaseColor.webp');
  assert.equal(res.maps.orm, 'Mossy_Slate_2K_ORM.png');
  assert.equal(res.maps.normal, 'Mossy_Slate_2K_NormalGL.png');
  assert.equal(res.maps.gloss, 'Mossy_Slate_2K_Gloss.jpg');
  assert.equal(res.maps.metalness, null);
});

test('parseMegascansMetadata: extracts Bridge/Fab JSON manifest fields', () => {
  const meta = parseMegascansMetadata(JSON.stringify({
    id: 'vlcdcfw',
    name: 'Nordic Basalt Cliff',
    categories: ['nature', 'rock'],
    meta: [
      { key: 'physicalSize', value: '2.4x1.8m' },
      { key: 'texelDensity', value: '10.24 px/cm' },
    ],
    maps: [{ type: 'albedo' }, { type: 'normal' }, { type: 'roughness' }],
    lodList: [{ lod: 0 }, { lod: 1 }],
  }));
  assert.equal(meta.id, 'vlcdcfw');
  assert.equal(meta.name, 'Nordic Basalt Cliff');
  assert.equal(meta.physicalSize, '2.4x1.8m');
  assert.equal(meta.texelDensity, '10.24 px/cm');
  assert.deepEqual(meta.maps, ['albedo', 'normal', 'roughness']);
  assert.deepEqual(meta.lodList, ['LOD0', 'LOD1']);
});

test('extractZipEntries: supports stored (method 0) and raw deflate (method 8), skips __MACOSX', async () => {
  const textRaw = new TextEncoder().encode(JSON.stringify({ id: 'test_zip', name: 'Canyon Slab' }));
  const textDeflated = await deflateRaw(textRaw);
  const rawAlbedo = new Uint8Array([10, 20, 30, 40, 50]);

  const zip = buildTestZip([
    { name: 'pack/', data: new Uint8Array(0), method: 0 },
    { name: '__MACOSX/._junk', data: new Uint8Array([1, 2, 3]), method: 0 },
    { name: 'pack/metadata.json', data: textDeflated, rawData: textRaw, method: 8 },
    { name: 'pack/slab_4K_Albedo.png', data: rawAlbedo, method: 0 },
  ]);

  const entries = await extractZipEntries(zip);
  assert.equal(entries.size, 2);
  assert.ok(entries.has('pack/metadata.json'));
  assert.ok(entries.has('pack/slab_4K_Albedo.png'));
  assert.deepEqual(entries.get('pack/slab_4K_Albedo.png'), rawAlbedo);
  const parsed = JSON.parse(new TextDecoder().decode(entries.get('pack/metadata.json')));
  assert.equal(parsed.id, 'test_zip');
});

test('normal tools & ORM packer: flipNormalMapY, heightToNormalMap, deriveRoughnessAndAOFromAlbedo, packMegascansORM', () => {
  const srcNorm = new Uint8ClampedArray([128, 200, 255, 255, 10, 25, 250, 255]);
  const flipped = flipNormalMapY(srcNorm, 2, 1);
  assert.equal(flipped[1], 55);
  assert.equal(flipped[5], 230);
  const twice = flipNormalMapY(flipped, 2, 1);
  assert.deepEqual(twice, srcNorm);

  // Flat 4x4 height produces upright OpenGL normal (128, 128, 255, 255)
  const flatH = new Uint8ClampedArray(16).fill(128);
  const flatN = heightToNormalMap(flatH, 4, 4, 2.0);
  assert.equal(flatN[0], 128);
  assert.equal(flatN[1], 128);
  assert.equal(flatN[2], 255);
  assert.equal(flatN[3], 255);

  // Ramp in X tilts normal.x away from center
  const rampH = new Uint8ClampedArray(16);
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) rampH[y * 4 + x] = x * 80;
  }
  const rampN = heightToNormalMap(rampH, 4, 4, 2.0);
  assert.ok(rampN[(1 * 4 + 1) * 4] < 120, 'ascending X slope should tilt normal toward -X');

  // Derive maps from checkerboard albedo
  const albedo = new Uint8ClampedArray(4 * 4 * 4);
  for (let i = 0; i < 16; i++) {
    const v = (i & 1) ? 200 : 40;
    albedo[i * 4] = v;
    albedo[i * 4 + 1] = v;
    albedo[i * 4 + 2] = v;
    albedo[i * 4 + 3] = 255;
  }
  const derived = deriveRoughnessAndAOFromAlbedo(albedo, 4, 4);
  const orm = packMegascansORM(4, 4, {
    ao: derived.ao,
    roughness: derived.roughness,
    metalness: derived.metalness,
  });
  assert.equal(orm.length, 64);
  assert.equal(orm[3], 255);
  assert.ok(orm[0] >= 50 && orm[0] <= 255);

  // Gloss inversion & pre-packed ORM passthrough
  const ormGloss = packMegascansORM(2, 1, {
    ao: new Uint8Array([220, 100]),
    gloss: new Uint8Array([200, 50]),
    metalness: new Uint8Array([0, 255]),
  });
  assert.deepEqual(Array.from(ormGloss), [220, 55, 0, 255, 100, 205, 255, 255]);
});

test('parseFabGLB & inspectFabMegascansBundle: round-trip exportGLB with embedded baseColor PNG', async () => {
  const box = buildBoxMesh(1.5, 3.0, 2.0);
  const glb = exportGLB({
    positions: box.positions,
    normals: box.normals,
    uvs: box.uvs,
    indices: box.indices,
  }, {
    textures: {
      width: 2,
      height: 2,
      albedo: new Uint8ClampedArray([
        255, 80, 40, 255, 40, 120, 255, 255,
        80, 220, 120, 255, 220, 220, 220, 255,
      ]),
      normal: new Uint8ClampedArray([
        128, 128, 255, 255, 128, 128, 255, 255,
        128, 128, 255, 255, 128, 128, 255, 255,
      ]),
      orm: new Uint8ClampedArray([
        255, 160, 0, 255, 220, 120, 0, 255,
        200, 180, 0, 255, 255, 90, 255, 255,
      ]),
    },
  });

  const parsed = parseFabGLB(glb, { targetSize: 2.4 });
  assert.equal(parsed.vertCount, box.positions.length / 3);
  assert.equal(parsed.triCount, box.indices.length / 3);
  assert.ok(Math.abs(parsed.bounds.min[1]) < 1e-5, `Expected grounded minY=0, got ${parsed.bounds.min[1]}`);
  const maxDim = Math.max(...parsed.bounds.size);
  assert.ok(Math.abs(maxDim - 2.4) < 1e-4, `Expected maxDim=2.4, got ${maxDim}`);
  assert.ok(parsed.tangents.length === parsed.vertCount * 4);
  for (let i = 0; i < parsed.tangents.length; i++) {
    assert.ok(Number.isFinite(parsed.tangents[i]));
  }
  assert.ok(parsed.textures.albedo && parsed.textures.albedo.mimeType === 'image/png');

  const metaBytes = await deflateRaw(new TextEncoder().encode(JSON.stringify({ id: 'box_scan', name: 'Test Monolith' })));
  const zip = buildTestZip([
    { name: 'Test_Monolith_LOD0.glb', data: new Uint8Array(glb), method: 0 },
    { name: 'metadata.json', data: metaBytes, rawData: new TextEncoder().encode(JSON.stringify({ id: 'box_scan', name: 'Test Monolith' })), method: 8 },
  ]);
  const info = await inspectFabMegascansBundle({ zipBytes: zip });
  assert.equal(info.kind, '3d-asset');
  assert.equal(info.metadata.name, 'Test Monolith');
  assert.equal(info.glbStats.triCount, box.indices.length / 3);
  assert.equal(info.glbStats.embeddedTextures.albedo, true);
  assert.ok(info.licenseNote.includes('Fab Standard License'));
});

test('normalizeMeshToUnitBounds grounds minY=0 and centers X/Z', () => {
  const m = normalizeMeshToUnitBounds({
    positions: new Float32Array([10, 5, -2, 14, 15, 2, 10, 5, 2]),
  }, 4.0);
  assert.ok(Math.abs(m.bounds.min[1]) < 1e-6);
  assert.ok(Math.abs(m.bounds.max[1] - 4.0) < 1e-6);
  assert.ok(Math.abs(0.5 * (m.bounds.min[0] + m.bounds.max[0])) < 1e-6);
});
