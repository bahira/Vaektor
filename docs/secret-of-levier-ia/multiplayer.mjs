// Zero-backend Multiplayer Co-op:
// 1) Multi-Tab Live (BroadcastChannel)   2) 2P Local (Arrows + Gamepad)
// 3) Serverless WebRTC P2P (Offer/Answer) 4) AI Co-op Ally (Aria · Lame Astrale)
import * as THREE from '../vendor/three.module.js';
import { createBillboardEntity, loadSpriteTex } from './sprites.mjs';
import { getWalkHeight } from './world.mjs';

const CHANNEL_NAME = 'levier-ia-coop-v1';

function makeEmoteSprite(glyph) {
  const c = document.createElement('canvas');
  c.width = 96; c.height = 96;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(12, 22, 20, 0.88)';
  g.beginPath();
  g.arc(48, 48, 38, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#5ef5eb';
  g.lineWidth = 4;
  g.stroke();
  g.font = 'bold 46px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#fff';
  g.fillText(glyph, 48, 52);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
}

export function createMultiplayerSystem(scene, assetsDir = './assets/levier-ia/') {
  const peerId = 'P-' + Math.random().toString(36).slice(2, 7).toUpperCase();
  const allyTex = loadSpriteTex(assetsDir + 'ally-aria.webp');
  const group = new THREE.Group();
  scene.add(group);

  const peers = new Map(); // id -> { x, y, z, flip, room, name, lastSeen, ent, emoteT, emoteSp }
  let bc = null;
  let rtc = null;
  let rtcChannel = null;
  let rtcConnected = false;
  let lastPingMs = 0;
  let lastBroadcastT = 0;
  let local2P = false;
  let onRemoteHit = null;
  let onPeerJoin = null;

  // --- AI Co-op Ally (Aria · Lame Astrale) ---
  const ariaEnt = createBillboardEntity(allyTex, 2.24, 1.0, {
    sssStrength: 0.62, sssColor: '#69f7ea', shadowRadius: 0.8, breath: 0.025,
  });
  ariaEnt.group.visible = false;
  group.add(ariaEnt.group);
  const aria = {
    active: false, x: -3.2, y: 0, z: 25.0, flip: 0, atkCd: 0.8, healCd: 4.0,
    ent: ariaEnt,
  };

  function ensurePeerEnt(p) {
    if (p.ent) return p.ent;
    const ent = createBillboardEntity(allyTex, 2.18, 1.0, {
      sssStrength: 0.58, sssColor: '#86f5ff', shadowRadius: 0.78, breath: 0.024,
    });
    group.add(ent.group);
    p.ent = ent;
    return ent;
  }

  function removePeer(id) {
    const p = peers.get(id);
    if (!p) return;
    if (p.ent) group.remove(p.ent.group);
    if (p.emoteSp) group.remove(p.emoteSp);
    peers.delete(id);
  }

  function showPeerEmote(p, glyph) {
    if (p.emoteSp) group.remove(p.emoteSp);
    const sp = makeEmoteSprite(glyph);
    sp.position.set(p.x, p.y + 3.0, p.z);
    sp.scale.set(0.95, 0.95, 1);
    sp.renderOrder = 26;
    group.add(sp);
    p.emoteSp = sp;
    p.emoteT = 2.4;
  }

  function handleMessage(msg) {
    if (!msg || typeof msg !== 'object' || msg.from === peerId) return;
    if (msg.type === 'pose') {
      let p = peers.get(msg.from);
      const isNew = !p;
      if (!p) {
        p = { id: msg.from, name: msg.name || msg.from, x: msg.x, y: msg.y, z: msg.z, flip: msg.flip || 0, room: msg.room || 'overworld', lastSeen: performance.now(), ent: null, emoteT: 0, emoteSp: null };
        peers.set(msg.from, p);
        ensurePeerEnt(p);
      }
      p.x = msg.x; p.y = msg.y; p.z = msg.z; p.flip = msg.flip || 0; p.room = msg.room || 'overworld';
      p.lastSeen = performance.now();
      if (isNew && onPeerJoin) onPeerJoin(p.name);
    } else if (msg.type === 'emote') {
      const p = peers.get(msg.from);
      if (p) showPeerEmote(p, msg.glyph || '👋');
    } else if (msg.type === 'hit') {
      if (onRemoteHit) onRemoteHit(msg);
    } else if (msg.type === 'ping') {
      sendRaw({ type: 'pong', ts: msg.ts, from: peerId });
    } else if (msg.type === 'pong' && typeof msg.ts === 'number') {
      lastPingMs = Math.max(1, Math.round(performance.now() - msg.ts));
    }
  }

  function sendRaw(payload) {
    if (bc) {
      try { bc.postMessage(payload); } catch {}
    }
    if (rtcChannel && rtcChannel.readyState === 'open') {
      try { rtcChannel.send(JSON.stringify(payload)); } catch {}
    }
  }

  try {
    if (typeof BroadcastChannel !== 'undefined') {
      bc = new BroadcastChannel(CHANNEL_NAME);
      bc.onmessage = (ev) => handleMessage(ev.data);
    }
  } catch { /* ignore restricted contexts */ }

  function setupRtcChannel(ch) {
    rtcChannel = ch;
    ch.onopen = () => {
      rtcConnected = true;
      sendRaw({ type: 'ping', ts: performance.now(), from: peerId });
    };
    ch.onclose = () => { rtcConnected = false; };
    ch.onmessage = (ev) => {
      try { handleMessage(JSON.parse(ev.data)); } catch {}
    };
  }

  async function waitIce(pc, timeoutMs = 1500) {
    if (pc.iceGatheringState === 'complete') return;
    await new Promise((resolve) => {
      const timer = setTimeout(resolve, timeoutMs);
      pc.onicegatheringstatechange = () => {
        if (pc.iceGatheringState === 'complete') { clearTimeout(timer); resolve(); }
      };
    });
  }

  function encodeB64(obj) {
    return btoa(unescape(encodeURIComponent(JSON.stringify(obj))));
  }
  function decodeB64(str) {
    return JSON.parse(decodeURIComponent(escape(atob(str.trim()))));
  }

  // Read Gamepad + secondary keyboard for 2P Local Romain control
  function pollLocal2P(keys) {
    if (!local2P) return null;
    let mx = 0, mz = 0, atk = false, roll = false, parry = false;
    if (keys.ArrowLeft) mx -= 1;
    if (keys.ArrowRight) mx += 1;
    if (keys.ArrowUp) mz -= 1;
    if (keys.ArrowDown) mz += 1;
    if (keys.Enter || keys.Numpad0) atk = true;
    if (keys.ShiftRight) roll = true;
    if (keys.Slash || keys.Numpad1) parry = true;
    try {
      const pads = navigator.getGamepads?.() || [];
      const gp = pads[0];
      if (gp) {
        if (Math.abs(gp.axes[0] || 0) > 0.2) mx += gp.axes[0];
        if (Math.abs(gp.axes[1] || 0) > 0.2) mz += gp.axes[1];
        if (gp.buttons[0]?.pressed) atk = true;
        if (gp.buttons[1]?.pressed) roll = true;
        if (gp.buttons[2]?.pressed) parry = true;
      }
    } catch {}
    return { mx, mz, atk, roll, parry };
  }

  return {
    peerId,
    setCallbacks({ remoteHit, peerJoin } = {}) {
      if (remoteHit) onRemoteHit = remoteHit;
      if (peerJoin) onPeerJoin = peerJoin;
    },
    isLocal2P: () => local2P,
    toggleLocal2P() { local2P = !local2P; return local2P; },
    isPhantomActive: () => aria.active,
    togglePhantomAlly(leader) {
      aria.active = !aria.active;
      aria.ent.group.visible = aria.active;
      if (aria.active && leader) {
        aria.x = leader.x - 2.4;
        aria.z = leader.z + 1.0;
        aria.y = leader.y;
      }
      return aria.active;
    },
    syncAriaRoom(leader) {
      if (!aria.active || !leader) return;
      aria.x = leader.x - 2.2;
      aria.z = leader.z + 0.8;
      aria.y = leader.y;
    },
    getAriaState() { return aria; },
    getPeersCount() { return peers.size + (aria.active ? 1 : 0); },
    getLivePeers() { return Array.from(peers.values()); },
    getStatus() {
      return {
        peerId,
        tabPeers: peers.size,
        ariaActive: aria.active,
        local2P,
        rtcConnected,
        pingMs: lastPingMs,
      };
    },
    sendEmote(glyph, leader) {
      sendRaw({ type: 'emote', glyph, from: peerId });
      if (leader && aria.active) {
        showPeerEmote({ x: aria.x, y: aria.y, z: aria.z, emoteSp: null, emoteT: 0 }, glyph);
      }
    },
    broadcastHit(room, enemyIdx, dmg) {
      sendRaw({ type: 'hit', room, enemyIdx, dmg, from: peerId });
    },
    openSecondTab() {
      const url = new URL(window.location.href);
      url.searchParams.set('scene', 'gameplay');
      url.searchParams.set('coop', 'join');
      window.open(url.toString(), '_blank', 'noopener');
    },
    async createOfferCode() {
      rtc = new RTCPeerConnection({ iceServers: [] });
      setupRtcChannel(rtc.createDataChannel('levier-coop'));
      const offer = await rtc.createOffer();
      await rtc.setLocalDescription(offer);
      await waitIce(rtc);
      return encodeB64(rtc.localDescription);
    },
    async acceptOfferCode(code) {
      const desc = decodeB64(code);
      rtc = new RTCPeerConnection({ iceServers: [] });
      rtc.ondatachannel = (ev) => setupRtcChannel(ev.channel);
      await rtc.setRemoteDescription(desc);
      const ans = await rtc.createAnswer();
      await rtc.setLocalDescription(ans);
      await waitIce(rtc);
      return encodeB64(rtc.localDescription);
    },
    async acceptAnswerCode(code) {
      if (!rtc) throw new Error("Créez d'abord une offre");
      await rtc.setRemoteDescription(decodeB64(code));
      return true;
    },
    pollLocal2P,
    update(t, dt, leader, room, enemies, isIndoors, camPos, onAriaAttack, onAriaHeal) {
      const now = performance.now();
      if (leader && now - lastBroadcastT > 50) {
        lastBroadcastT = now;
        sendRaw({
          type: 'pose', from: peerId, name: leader.name || peerId,
          x: +leader.x.toFixed(2), y: +leader.y.toFixed(2), z: +leader.z.toFixed(2),
          flip: leader.flip, room,
        });
      }

      // Render & prune remote peers
      for (const [id, p] of peers) {
        if (now - p.lastSeen > 5500) { removePeer(id); continue; }
        const ent = ensurePeerEnt(p);
        ent.group.visible = p.room === room;
        if (ent.group.visible) {
          ent.group.position.set(p.x, p.y, p.z);
          ent.mat.uniforms.uTime.value = t;
          ent.mat.uniforms.uFlip.value = p.flip;
          if (camPos) ent.mesh.rotation.y = Math.atan2(camPos.x - p.x, camPos.z - p.z) * 0.25;
        }
        if (p.emoteSp) {
          p.emoteT -= dt;
          p.emoteSp.position.set(p.x, p.y + 3.0 + (2.4 - p.emoteT) * 0.22, p.z);
          if (p.emoteT <= 0) { group.remove(p.emoteSp); p.emoteSp = null; }
        }
      }

      // Step AI Co-op Ally Aria
      if (aria.active && leader) {
        aria.ent.group.visible = true;
        aria.atkCd = Math.max(0, aria.atkCd - dt);
        aria.healCd = Math.max(0, aria.healCd - dt);

        if (leader.hp < leader.maxHp * 0.45 && aria.healCd <= 0) {
          aria.healCd = 9.0;
          if (onAriaHeal) onAriaHeal(aria, Math.round(leader.maxHp * 0.24));
        }

        const tgt = enemies.filter((e) => e.alive).sort((a, b) => Math.hypot(a.x - aria.x, a.z - aria.z) - Math.hypot(b.x - aria.x, b.z - aria.z))[0];
        let tx = leader.x - 2.3, tz = leader.z + 1.1;
        if (tgt && Math.hypot(tgt.x - leader.x, tgt.z - leader.z) < 12.5) {
          tx = tgt.x + 1.4; tz = tgt.z + 0.5;
          if (Math.hypot(tgt.x - aria.x, tgt.z - aria.z) < 2.6 + tgt.radius && aria.atkCd <= 0) {
            aria.atkCd = 1.15;
            if (onAriaAttack) onAriaAttack(aria, tgt, 18);
          }
        }
        const dx = tx - aria.x, dz = tz - aria.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.45) {
          const sp = Math.min(6.4, d * 2.8);
          aria.x += (dx / d) * sp * dt;
          aria.z += (dz / d) * sp * dt;
          aria.flip = dx < 0 ? 1 : 0;
        }
        aria.y = isIndoors ? 0 : getWalkHeight(aria.x, aria.z);
        aria.ent.group.position.set(aria.x, aria.y + Math.sin(t * 3.1) * 0.08, aria.z);
        aria.ent.mat.uniforms.uTime.value = t;
        aria.ent.mat.uniforms.uFlip.value = aria.flip;
        if (camPos) aria.ent.mesh.rotation.y = Math.atan2(camPos.x - aria.x, camPos.z - aria.z) * 0.22;
      }
    },
  };
}
