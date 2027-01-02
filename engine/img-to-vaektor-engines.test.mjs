import test from 'node:test';
import assert from 'node:assert/strict';

import {
  createPresetImage,
  imgToVaektor,
  listExporters,
  exportAsset,
  exportUnityCSharp,
  exportGodotGDScript,
} from './img-to-vaektor.mjs';

function assertBalancedDelimiters(src, pairs, label) {
  const stack = [];
  const openToClose = new Map(pairs);
  const closeSet = new Set(pairs.map(([, c]) => c));
  let inString = false;
  let inLineComment = false;
  let i = 0;
  const isGDScript = label.includes('GDScript');

  while (i < src.length) {
    const ch = src[i];
    const next = src[i + 1];

    if (inLineComment) {
      if (ch === '\n') inLineComment = false;
      i++;
      continue;
    }
    if (inString) {
      if (ch === '\\') {
        i += 2;
        continue;
      }
      if (ch === '"') inString = false;
      i++;
      continue;
    }
    if (!isGDScript && ch === '/' && next === '/') {
      inLineComment = true;
      i += 2;
      continue;
    }
    if (isGDScript && ch === '#') {
      inLineComment = true;
      i++;
      continue;
    }
    if (ch === '"') {
      inString = true;
      i++;
      continue;
    }
    if (openToClose.has(ch)) {
      stack.push(openToClose.get(ch));
    } else if (closeSet.has(ch)) {
      const expected = stack.pop();
      assert.equal(ch, expected, `${label}: unbalanced delimiter at index ${i}, got '${ch}' expected '${expected}'`);
    }
    i++;
  }
  assert.equal(stack.length, 0, `${label}: unclosed delimiters remaining: ${stack.join('')}`);
}

function assertNoBadLiterals(src, label) {
  assert.ok(!/\bNaN\b/.test(src), `${label}: must not contain NaN`);
  assert.ok(!/\bInfinity\b/.test(src), `${label}: must not contain Infinity`);
  assert.ok(!/\bundefined\b/.test(src), `${label}: must not contain undefined`);
}

test('exporters registry includes unity and godot with expected metadata', () => {
  const exporters = listExporters();
  const unity = exporters.find((e) => e.id === 'unity');
  const godot = exporters.find((e) => e.id === 'godot');

  assert.ok(unity, 'unity exporter must be registered');
  assert.equal(unity.extension, '.cs');
  assert.equal(unity.mimeType, 'text/plain');

  assert.ok(godot, 'godot exporter must be registered');
  assert.equal(godot.extension, '.gd');
  assert.equal(godot.mimeType, 'text/plain');
});

test('unity and godot exports for extrude preset asset', () => {
  const img = createPresetImage('neon-crest', 32);
  const asset = imgToVaektor(img, {
    mode: 'extrude',
    resolution: 14,
    name: 'Crest Extrude',
    metallic: 0.4,
    roughness: 0.25,
  });

  const cs = exportAsset(asset, 'unity');
  assert.equal(cs, exportUnityCSharp(asset));
  assert.ok(cs.includes('using UnityEngine;'));
  assert.ok(cs.includes('public class CrestExtrude : MonoBehaviour'));
  assert.ok(cs.includes('public static class VaektorSE3'));
  assert.ok(cs.includes('Matrix4x4 Exp(Vector3 w, Vector3 v)'));
  assert.ok(cs.includes('0.05f'));
  assert.ok(cs.includes('Shader.Find("Universal Render Pipeline/Lit") ?? Shader.Find("Standard")'));
  assert.ok(cs.includes('_Smoothness'));
  assert.ok(cs.includes('_Metallic'));
  assert.ok(cs.includes('MeshFilter'));
  assert.ok(cs.includes('MeshRenderer'));
  assert.ok(!cs.includes('SkinnedMeshRenderer'));
  assertNoBadLiterals(cs, 'Unity extrude');
  assertBalancedDelimiters(cs, [['{', '}'], ['(', ')']], 'Unity C# extrude');

  const gd = exportAsset(asset, 'godot');
  assert.equal(gd, exportGodotGDScript(asset));
  assert.ok(gd.includes('@tool'));
  assert.ok(gd.includes('extends Node3D'));
  assert.ok(gd.includes('ArrayMesh'));
  assert.ok(gd.includes('PackedVector3Array'));
  assert.ok(gd.includes('PackedVector2Array'));
  assert.ok(gd.includes('PackedInt32Array'));
  assert.ok(gd.includes('StandardMaterial3D'));
  assert.ok(gd.includes('static func se3_exp(w: Vector3, v: Vector3) -> Transform3D:'));
  assert.ok(gd.includes('0.05'));
  assert.ok(gd.includes('cull_mode'));
  assert.ok(!gd.includes('Skeleton3D'));
  assertNoBadLiterals(gd, 'Godot extrude');
  assertBalancedDelimiters(gd, [['(', ')'], ['[', ']']], 'Godot GDScript extrude');
});

test('unity and godot exports for articulated rigged asset', () => {
  const img = createPresetImage('neon-crest', 48);
  const asset = imgToVaektor(img, {
    mode: 'articulated',
    resolution: 16,
    name: 'Rigged Figure',
  });
  assert.ok(asset.rig?.skeleton?.count > 0, 'articulated asset should have a rig');

  const cs = exportAsset(asset, 'unity', { maxVertices: 10 });
  assert.ok(cs.includes('using UnityEngine;'));
  assert.ok(cs.includes('public class RiggedFigure : MonoBehaviour'));
  assert.ok(cs.includes('VaektorSE3'));
  assert.ok(cs.includes('Matrix4x4 Exp'));
  assert.ok(cs.includes('SkinnedMeshRenderer'));
  assert.ok(cs.includes('BoneNames'));
  assert.ok(cs.includes('BoneParents'));
  assert.ok(cs.includes('BonePositions'));
  assert.ok(cs.includes('BoneWeight[]'));
  assert.ok(cs.includes('maxVertices=10'));
  assertNoBadLiterals(cs, 'Unity articulated');
  assertBalancedDelimiters(cs, [['{', '}'], ['(', ')']], 'Unity C# articulated');

  const gd = exportAsset(asset, 'godot', { maxVertices: 10 });
  assert.ok(gd.includes('@tool'));
  assert.ok(gd.includes('extends Node3D'));
  assert.ok(gd.includes('ArrayMesh'));
  assert.ok(gd.includes('StandardMaterial3D'));
  assert.ok(gd.includes('static func se3_exp'));
  assert.ok(gd.includes('Skeleton3D'));
  assert.ok(gd.includes('add_bone('));
  assert.ok(gd.includes('set_bone_parent('));
  assert.ok(gd.includes('set_bone_rest('));
  assert.ok(gd.includes('Mesh.ARRAY_BONES'));
  assert.ok(gd.includes('Mesh.ARRAY_WEIGHTS'));
  assert.ok(gd.includes('maxVertices=10'));
  assertNoBadLiterals(gd, 'Godot articulated');
  assertBalancedDelimiters(gd, [['(', ')'], ['[', ']']], 'Godot GDScript articulated');
});

test('unity class name sanitization and missing normals fallback', () => {
  const bareMesh = {
    mesh: {
      positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]),
      indices: new Uint16Array([0, 1, 2]),
    },
  };

  const csWeird = exportUnityCSharp(bareMesh, { className: '123-my asset!' });
  const mWeird = csWeird.match(/public class (\S+) : MonoBehaviour/);
  assert.ok(mWeird, 'must emit MonoBehaviour class declaration');
  assert.match(mWeird[1], /^[A-Za-z][A-Za-z0-9]*$/);
  assert.equal(mWeird[1], 'Vaektor123MyAsset');
  assert.ok(csWeird.includes('new Vector3('));
  assertNoBadLiterals(csWeird, 'Unity weird class name');
  assertBalancedDelimiters(csWeird, [['{', '}'], ['(', ')']], 'Unity C# weird');

  const csKeyword = exportUnityCSharp(bareMesh, { className: 'class' });
  const mKeyword = csKeyword.match(/public class (\S+) : MonoBehaviour/);
  assert.ok(mKeyword);
  assert.notEqual(mKeyword[1].toLowerCase(), 'class');
  assert.equal(mKeyword[1], 'ClassAsset');

  const csEmpty = exportUnityCSharp(bareMesh, { className: '!!!---' });
  assert.ok(csEmpty.includes('public class VaektorAsset : MonoBehaviour'));
});

test('IM051 & IM097: Unity CS0101 nesting, restPoses, handedness, OnDestroy; Godot two-pass bones, NodePath, Skin, se3_exp', () => {
  const s = Math.SQRT1_2;
  const asset = {
    name: 'Hero One',
    mesh: {
      positions: new Float32Array([0, 0, 1, 1, 0, 2, 0, 1, 3]),
      normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
      uvs: new Float32Array([0, 0, 1, 0, 0, 1]),
      indices: new Uint16Array([0, 1, 2]),
      joints: new Uint16Array([0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0]),
      weights: new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]),
    },
    rig: {
      skeleton: {
        count: 2,
        names: ['child_bone', 'parent_bone'],
        parents: new Int32Array([1, -1]), // parent 1 > child 0!
        restPoses: new Float64Array([
          s, 0, s, 0, 0.1, 0.2, 0.3,
          1, 0, 0, 0, 0, 0, 0,
        ]),
        invBindPoses: new Float64Array([
          1, 0, 0, 0, -0.1, -0.2, -0.3,
          1, 0, 0, 0, 0, 0, 0,
        ]),
      },
    },
  };

  // Unity checks
  const cs1 = exportUnityCSharp(asset, { className: 'AssetAlpha', convertHandedness: true });
  const cs2 = exportUnityCSharp(asset, { className: 'AssetBeta' });
  assert.ok(cs1.indexOf('public class AssetAlpha : MonoBehaviour') < cs1.indexOf('public static class VaektorSE3'));
  assert.ok(cs2.indexOf('public class AssetBeta : MonoBehaviour') < cs2.indexOf('public static class VaektorSE3'));
  assert.ok(cs1.includes('BoneRotations'));
  assert.ok(cs1.includes('bones[i].localRotation = BoneRotations[i];'));
  assert.ok(!cs1.includes('bones[i].localRotation = Quaternion.identity;'));
  assert.ok(cs1.includes('new Vector3(0.0f, 0.0f, -1.0f)'), 'convertHandedness must negate Z');
  assert.ok(cs1.includes('0, 2, 1'), 'convertHandedness must reverse triangle winding');
  assert.ok(cs1.includes('new Quaternion(0.0f, -0.70711f, 0.0f, 0.70711f)'), 'convertHandedness must convert restPose quaternion');
  assert.ok(cs1.includes('private void OnDestroy()'));
  assert.ok(cs1.includes('Destroy(_generatedMesh)'));
  assert.ok(cs1.includes('Destroy(_generatedMaterial)'));
  assert.ok(cs1.includes('2.0f * sh * sh'), 'Unity Exp must use half-angle sin² formulation');
  assert.ok(cs1.includes('theta < 0.05f'));
  assertBalancedDelimiters(cs1, [['{', '}'], ['(', ')']], 'Unity C# IM051');

  // Godot checks
  const gd = exportGodotGDScript(asset);
  const lastAdd = gd.lastIndexOf('skeleton.add_bone(');
  const firstParent = gd.indexOf('skeleton.set_bone_parent(');
  assert.ok(lastAdd > 0 && firstParent > lastAdd, 'all add_bone calls must precede set_bone_parent when parent > child');
  assert.ok(!gd.includes('get_path_to('), 'must not call get_path_to outside SceneTree');
  assert.ok(gd.includes('NodePath("../VaektorSkeleton")'));
  assert.ok(gd.includes('func _build_skin() -> Skin:'));
  assert.ok(gd.includes('skin.add_bind(0,'));
  assert.ok(gd.includes('mesh_instance.skin = _build_skin()'));
  assert.ok(gd.includes('if theta < 0.05:'));
  assert.ok(gd.includes('2.0 * sh * sh'));
  assertBalancedDelimiters(gd, [['(', ')'], ['[', ']']], 'Godot GDScript IM097');

  // Numerical check for emitted se3_exp / Exp formula at theta = 2e-6 (FP32 and FP64)
  const f32 = Math.fround;
  const th32 = f32(2e-6);
  const t2_32 = f32(th32 * th32);
  const t4_32 = f32(t2_32 * t2_32);
  const b32 = f32(f32(0.5) - f32(t2_32 / f32(24.0)) + f32(t4_32 / f32(720.0)));
  assert.ok(Math.abs(b32 - 0.5) < 1e-6, `FP32 Taylor b at 2e-6 failed: ${b32}`);
  const th64 = 2e-6;
  const b64 = 0.5 - (th64 * th64) / 24.0 + (th64 ** 4) / 720.0;
  assert.ok(Math.abs(b64 - 0.5) < 1e-9, `FP64 Taylor b at 2e-6 failed: ${b64}`);
});
