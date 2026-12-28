// Live tactical radar minimap for Overworld, 3 enterable Buildings, and 3-floor Catacombs.
import { OVERWORLD_PORTALS } from './interiors.mjs';
import { SEAL_POSITIONS, SHRINE_POS, ELDER_POS, STELE_POS, ARCADE_PORTALS, riverCenterZ } from './world.mjs';

export function createMinimap(canvasEl) {
  if (!canvasEl) return { draw() {} };
  const g = canvasEl.getContext('2d');
  const W = canvasEl.width;
  const H = canvasEl.height;

  return {
    draw({ leader, mage, enemies, activeInterior, coopPeers = [], aria = null, seals = [false, false], chests = [], questTarget = null }) {
      if (!g || !leader) return;
      g.clearRect(0, 0, W, H);

      // Background
      g.fillStyle = activeInterior?.isPrologue ? 'rgba(10, 20, 44, 0.94)' : activeInterior?.isDungeon ? 'rgba(18, 12, 28, 0.92)' : activeInterior ? 'rgba(28, 22, 16, 0.92)' : 'rgba(12, 34, 24, 0.90)';
      g.fillRect(0, 0, W, H);

      let mapX, mapY;
      if (activeInterior) {
        const sx = (W - 20) / activeInterior.w;
        const sy = (H - 20) / activeInterior.d;
        const sc = Math.min(sx, sy);
        mapX = (wx) => W * 0.5 + wx * sc;
        mapY = (wz) => H * 0.5 + wz * sc;

        // Room outline
        g.strokeStyle = activeInterior.isPrologue ? '#6ef7ff' : activeInterior.isDungeon ? '#9d7bff' : '#f5cb5c';
        g.lineWidth = 2;
        g.strokeRect(
          mapX(-activeInterior.w * 0.5), mapY(-activeInterior.d * 0.5),
          activeInterior.w * sc, activeInterior.d * sc
        );
        // Exit / Next portals
        if (activeInterior.exitPos) {
          g.fillStyle = '#5ef5eb';
          g.beginPath(); g.arc(mapX(activeInterior.exitPos[0]), mapY(activeInterior.exitPos[1]), 4, 0, Math.PI * 2); g.fill();
        }
        if (activeInterior.prevPos) {
          g.fillStyle = '#c47dff';
          g.beginPath(); g.arc(mapX(activeInterior.prevPos[0]), mapY(activeInterior.prevPos[1]), 4, 0, Math.PI * 2); g.fill();
        }
        if (activeInterior.nextPos) {
          g.fillStyle = '#ffcf5c';
          g.beginPath(); g.arc(mapX(activeInterior.nextPos[0]), mapY(activeInterior.nextPos[1]), 4.5, 0, Math.PI * 2); g.fill();
        }
      } else {
        // Expanded 7-climate overworld (-56..56 x -48..54)
        mapX = (wx) => ((wx + 56) / 112) * (W - 10) + 5;
        mapY = (wz) => ((wz + 48) / 102) * (H - 10) + 5;

        // Translucent climate quadrant tints
        g.fillStyle = 'rgba(220, 168, 76, 0.28)'; // Désert d'Ocre (SE)
        g.fillRect(mapX(22), mapY(8), mapX(56) - mapX(22), mapY(54) - mapY(8));
        g.fillStyle = 'rgba(130, 224, 255, 0.26)'; // Toundra Boréale (NW)
        g.fillRect(mapX(-56), mapY(-48), mapX(-22) - mapX(-56), mapY(8) - mapY(-48));
        g.fillStyle = 'rgba(235, 84, 42, 0.28)'; // Caldeira d'Obsidienne (SW)
        g.fillRect(mapX(-56), mapY(12), mapX(-22) - mapX(-56), mapY(54) - mapY(12));
        g.fillStyle = 'rgba(104, 130, 210, 0.28)'; // Marais des Tempêtes (NE)
        g.fillRect(mapX(22), mapY(-48), mapX(56) - mapX(22), mapY(5) - mapY(-48));

        // River ribbon
        g.strokeStyle = '#38c7e8';
        g.lineWidth = 4;
        g.beginPath();
        for (let wx = -56; wx <= 56; wx += 4) {
          const px = mapX(wx), py = mapY(riverCenterZ(wx));
          if (wx === -56) g.moveTo(px, py); else g.lineTo(px, py);
        }
        g.stroke();

        // Bridge + East Ford
        g.fillStyle = '#d4a36a';
        g.fillRect(mapX(-2.5), mapY(9.8), 6, 7);
        g.fillRect(mapX(13.0), mapY(10.5), 5, 6);

        // Sanctuary arena ring
        g.strokeStyle = 'rgba(130, 255, 200, 0.55)';
        g.lineWidth = 1.4;
        g.beginPath(); g.arc(mapX(0), mapY(-21), 10, 0, Math.PI * 2); g.stroke();

        // Buildings & Dungeon portal
        for (const p of OVERWORLD_PORTALS) {
          g.fillStyle = p.color;
          g.fillRect(mapX(p.x) - 3, mapY(p.z) - 3, 6, 6);
        }
        // Gold Saucer Arcade Portals
        for (const ap of ARCADE_PORTALS) {
          const ax = mapX(ap.x), ay = mapY(ap.z);
          g.fillStyle = ap.color;
          g.beginPath();
          g.moveTo(ax, ay - 3.2);
          g.lineTo(ax + 3.2, ay);
          g.lineTo(ax, ay + 3.2);
          g.lineTo(ax - 3.2, ay);
          g.closePath();
          g.fill();
        }
        // Seals & Shrine & Stele & Elder
        SEAL_POSITIONS.forEach((s, i) => {
          g.fillStyle = seals[i] ? '#36e8c8' : '#ffcf5c';
          g.beginPath(); g.arc(mapX(s.x), mapY(s.z), 2.8, 0, Math.PI * 2); g.fill();
        });
        g.fillStyle = '#4af5e8';
        g.beginPath(); g.arc(mapX(SHRINE_POS.x), mapY(SHRINE_POS.z), 2.2, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#fff';
        g.beginPath(); g.arc(mapX(ELDER_POS.x), mapY(ELDER_POS.z), 2.2, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#ffe588';
        g.beginPath(); g.arc(mapX(STELE_POS.x), mapY(STELE_POS.z), 2.0, 0, Math.PI * 2); g.fill();
        // Persistent Chests: bright gold when unopened, hollow dim gold square when opened!
        for (const c of chests) {
          const cx = mapX(c.x), cy = mapY(c.z);
          if (c.opened) {
            g.strokeStyle = 'rgba(255, 218, 89, 0.5)';
            g.lineWidth = 1.1;
            g.strokeRect(cx - 2.2, cy - 2.2, 4.4, 4.4);
          } else {
            g.fillStyle = '#ffda59';
            g.fillRect(cx - 2.2, cy - 2.2, 4.4, 4.4);
          }
        }
      }

      // Enemies
      for (const e of enemies) {
        if (!e.alive) continue;
        g.fillStyle = e.isBoss || e.isArchon ? '#ff4466' : '#ff9457';
        g.beginPath(); g.arc(mapX(e.x), mapY(e.z), e.isBoss || e.isArchon ? 3.8 : 2.0, 0, Math.PI * 2); g.fill();
      }
      // Co-op Peers & Aria
      for (const p of coopPeers) {
        g.fillStyle = '#5ef5eb';
        g.beginPath(); g.arc(mapX(p.x), mapY(p.z), 2.8, 0, Math.PI * 2); g.fill();
      }
      if (aria?.active) {
        g.fillStyle = '#7dffb2';
        g.beginPath(); g.arc(mapX(aria.x), mapY(aria.z), 2.8, 0, Math.PI * 2); g.fill();
      }
      // Pulsing golden quest objective star on overworld
      if (!activeInterior && questTarget) {
        const qx = mapX(questTarget[0]), qy = mapY(questTarget[1]);
        const pulse = 4.2 + Math.sin(performance.now() * 0.008) * 1.4;
        g.strokeStyle = 'rgba(255, 232, 110, 0.85)';
        g.lineWidth = 1.4;
        g.beginPath(); g.arc(qx, qy, pulse, 0, Math.PI * 2); g.stroke();
        g.fillStyle = '#ffe866';
        g.beginPath();
        g.moveTo(qx, qy - 3.6);
        g.lineTo(qx + 3.0, qy);
        g.lineTo(qx, qy + 3.6);
        g.lineTo(qx - 3.0, qy);
        g.closePath();
        g.fill();
      }
      // Companion & Leader
      if (mage) {
        g.fillStyle = '#6ec8ff';
        g.beginPath(); g.arc(mapX(mage.x), mapY(mage.z), 2.5, 0, Math.PI * 2); g.fill();
      }
      g.fillStyle = '#ffffff';
      g.beginPath(); g.arc(mapX(leader.x), mapY(leader.z), 3.6, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#ffcf5c';
      g.lineWidth = 1.4;
      g.stroke();

      // Clean frame border
      g.strokeStyle = 'rgba(245, 203, 92, 0.55)';
      g.lineWidth = 2;
      g.strokeRect(1, 1, W - 2, H - 2);
    },
  };
}
