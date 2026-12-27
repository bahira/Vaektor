// Live tactical radar minimap for Overworld, 3 enterable Buildings, and 3-floor Catacombs.
import { OVERWORLD_PORTALS } from './interiors.mjs';
import { SEAL_POSITIONS, SHRINE_POS, ELDER_POS, STELE_POS, riverCenterZ } from './world.mjs';

export function createMinimap(canvasEl) {
  if (!canvasEl) return { draw() {} };
  const g = canvasEl.getContext('2d');
  const W = canvasEl.width;
  const H = canvasEl.height;

  return {
    draw({ leader, mage, enemies, activeInterior, coopPeers = [], aria = null, seals = [false, false], chests = [] }) {
      if (!g || !leader) return;
      g.clearRect(0, 0, W, H);

      // Background
      g.fillStyle = activeInterior?.isDungeon ? 'rgba(18, 12, 28, 0.92)' : activeInterior ? 'rgba(28, 22, 16, 0.92)' : 'rgba(12, 34, 24, 0.90)';
      g.fillRect(0, 0, W, H);

      let mapX, mapY;
      if (activeInterior) {
        const sx = (W - 20) / activeInterior.w;
        const sy = (H - 20) / activeInterior.d;
        const sc = Math.min(sx, sy);
        mapX = (wx) => W * 0.5 + wx * sc;
        mapY = (wz) => H * 0.5 + wz * sc;

        // Room outline
        g.strokeStyle = activeInterior.isDungeon ? '#9d7bff' : '#f5cb5c';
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
        // Expanded overworld (-34..34 x -30..40)
        mapX = (wx) => ((wx + 34) / 68) * (W - 10) + 5;
        mapY = (wz) => ((wz + 30) / 70) * (H - 10) + 5;

        // River ribbon
        g.strokeStyle = '#38c7e8';
        g.lineWidth = 5;
        g.beginPath();
        for (let wx = -34; wx <= 34; wx += 4) {
          const px = mapX(wx), py = mapY(riverCenterZ(wx));
          if (wx === -34) g.moveTo(px, py); else g.lineTo(px, py);
        }
        g.stroke();

        // Bridge + East Ford
        g.fillStyle = '#d4a36a';
        g.fillRect(mapX(-2.5), mapY(9.8), 9, 10);
        g.fillRect(mapX(13.0), mapY(10.5), 7, 8);

        // Sanctuary arena ring
        g.strokeStyle = 'rgba(130, 255, 200, 0.55)';
        g.lineWidth = 1.4;
        g.beginPath(); g.arc(mapX(0), mapY(-21), 14, 0, Math.PI * 2); g.stroke();

        // Buildings & Dungeon portal
        for (const p of OVERWORLD_PORTALS) {
          g.fillStyle = p.color;
          g.fillRect(mapX(p.x) - 3.5, mapY(p.z) - 3.5, 7, 7);
        }
        // Seals & Shrine & Stele & Elder
        SEAL_POSITIONS.forEach((s, i) => {
          g.fillStyle = seals[i] ? '#36e8c8' : '#ffcf5c';
          g.beginPath(); g.arc(mapX(s.x), mapY(s.z), 3.2, 0, Math.PI * 2); g.fill();
        });
        g.fillStyle = '#4af5e8';
        g.beginPath(); g.arc(mapX(SHRINE_POS.x), mapY(SHRINE_POS.z), 2.5, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#fff';
        g.beginPath(); g.arc(mapX(ELDER_POS.x), mapY(ELDER_POS.z), 2.4, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#ffe588';
        g.beginPath(); g.arc(mapX(STELE_POS.x), mapY(STELE_POS.z), 2.2, 0, Math.PI * 2); g.fill();
        for (const c of chests) {
          if (c.opened) continue;
          g.fillStyle = '#ffda59';
          g.fillRect(mapX(c.x) - 2, mapY(c.z) - 2, 4, 4);
        }
      }

      // Enemies
      for (const e of enemies) {
        if (!e.alive) continue;
        g.fillStyle = e.isBoss || e.isArchon ? '#ff4466' : '#ff9457';
        g.beginPath(); g.arc(mapX(e.x), mapY(e.z), e.isBoss || e.isArchon ? 4.2 : 2.3, 0, Math.PI * 2); g.fill();
      }
      // Co-op Peers & Aria
      for (const p of coopPeers) {
        g.fillStyle = '#5ef5eb';
        g.beginPath(); g.arc(mapX(p.x), mapY(p.z), 3.0, 0, Math.PI * 2); g.fill();
      }
      if (aria?.active) {
        g.fillStyle = '#7dffb2';
        g.beginPath(); g.arc(mapX(aria.x), mapY(aria.z), 3.0, 0, Math.PI * 2); g.fill();
      }
      // Companion & Leader
      if (mage) {
        g.fillStyle = '#6ec8ff';
        g.beginPath(); g.arc(mapX(mage.x), mapY(mage.z), 2.8, 0, Math.PI * 2); g.fill();
      }
      g.fillStyle = '#ffffff';
      g.beginPath(); g.arc(mapX(leader.x), mapY(leader.z), 3.8, 0, Math.PI * 2); g.fill();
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
