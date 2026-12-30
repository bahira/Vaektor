// SRP: PNG header validation, IndexedDB custom skin storage & 16/32-cell sheet templates.
import { skinSlots, skinLimit } from '../core/sim.mjs';
import { migrateLegacyLocalStorageSkins } from '../storage/vault.mjs';

export function validSkinDimensions(width, height) {
  return (width === 192 && height === 192) || (width === 768 && height === 768) || (width === 1536 && height === 768);
}

export function parsePngHeader(bytes) {
  const buf = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes ?? 0);
  if (buf.byteLength < 24) return { valid: false, error: 'Choisis un fichier PNG valide.' };
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (
    view.getUint32(0) !== 0x89504e47 ||
    view.getUint32(4) !== 0x0d0a1a0a ||
    view.getUint32(12) !== 0x49484452
  ) {
    return { valid: false, error: 'Choisis un fichier PNG valide.' };
  }
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  if (!validSkinDimensions(width, height)) {
    return { valid: false, width, height, error: 'Dimensions attendues : 192 × 192, 768 × 768 ou 1536 × 768 px.' };
  }
  return { valid: true, width, height };
}

async function defaultLoadImage(src) {
  const image = new Image();
  image.src = src;
  await image.decode();
  if (!validSkinDimensions(image.naturalWidth, image.naturalHeight)) {
    throw new Error('Dimensions attendues : 192 × 192, 768 × 768 ou 1536 × 768 px.');
  }
  return image;
}

const LEGACY_CELLS_32 = [0, 0, 0, 1, 1, 2, 3, 3, 4, 4, 4, 5, 5, 5, 0, 0, 6, 6, 6, 6, 0, 1, 2, 3, 0, 4, 4, 5, 0, 7, 7, 0];

export function createSkinManager({
  skinStore,
  legacyStorage = globalThis.localStorage,
  loadImage = defaultLoadImage,
  tr = (key, vars) => key + (vars ? JSON.stringify(vars) : ''),
  onStatus = () => {},
  onChange = () => {},
} = {}) {
  const customSkins = new Map();
  let skinRequest = 0;

  function describe(slot) {
    const backend = skinStore?.backend === 'indexeddb' ? 'IndexedDB' : 'Mémoire';
    const msg = `${slot} · ${customSkins.has(slot) ? 'Skin personnalisé actif' : 'Skin d’origine'} (${backend})`;
    onStatus(msg);
    return msg;
  }

  async function hydrate(activeSlot = 'J1') {
    try {
      const mig = await migrateLegacyLocalStorageSkins(legacyStorage, skinStore);
      if (mig.migrated.length > 0) onStatus(tr('skins.migrated', { count: mig.migrated.length }));
    } catch {
      // Safe fallback if storage is unavailable.
    }
    for (const slot of skinSlots) {
      try {
        const stored = await skinStore.get(slot);
        if (typeof stored === 'string' && stored.startsWith('data:image/png;base64,')) {
          customSkins.set(slot, await loadImage(stored));
        }
      } catch {
        // Ignore corrupt skin record.
      }
    }
    describe(activeSlot);
    onChange();
    return customSkins.size;
  }

  async function importFile(slot, file, getActiveSlot = () => slot) {
    if (!file) return false;
    const req = ++skinRequest;
    const tell = (msg) => {
      if (req === skinRequest && getActiveSlot() === slot) onStatus(`${slot} · ${msg}`);
    };
    try {
      if (file.size > skinLimit) throw new Error('Le PNG dépasse 700 Kio.');
      const header = parsePngHeader(new Uint8Array(await file.slice(0, 24).arrayBuffer()));
      if (!header.valid) throw new Error(header.error);
      const src = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(new Blob([file], { type: 'image/png' }));
      });
      const image = await loadImage(src);
      if (req !== skinRequest) return false;
      customSkins.set(slot, image);
      await skinStore.set(slot, src);
      tell(tr('skins.saved', { slot }));
      onChange();
      return true;
    } catch (err) {
      tell(
        err instanceof Error && /^(Dimensions attendues|Le PNG dépasse|Choisis un fichier PNG)/.test(err.message)
          ? err.message
          : tr('err.skinInvalid'),
      );
      return false;
    }
  }

  async function clearSlot(slot) {
    ++skinRequest;
    customSkins.delete(slot);
    await skinStore.delete(slot);
    onStatus(tr('skins.removed', { slot }));
    onChange();
  }

  async function downloadTemplate(squadArt, mode = 16) {
    try {
      await squadArt.decode();
      const preview = document.createElement('canvas');
      if (mode === 32) {
        preview.width = 1536;
        preview.height = 768;
        const pen = preview.getContext('2d');
        for (const [idx, cell] of LEGACY_CELLS_32.entries()) {
          pen.drawImage(squadArt, (cell % 4) * 192, Math.floor(cell / 4) * 192, 192, 192, (idx % 8) * 192, Math.floor(idx / 8) * 192, 192, 192);
        }
        preview.toBlob((blob) => {
          if (!blob) return;
          const link = document.createElement('a');
          link.href = URL.createObjectURL(blob);
          link.download = 'Ashen_Veil_Modele_32.png';
          link.click();
          setTimeout(() => URL.revokeObjectURL(link.href), 1000);
        });
      } else {
        preview.width = preview.height = 768;
        preview.getContext('2d').drawImage(squadArt, 0, 0);
        const link = document.createElement('a');
        link.href = preview.toDataURL('image/png');
        link.download = 'Ashen_Veil_Modele_Skin_4v4.png';
        link.click();
      }
      return true;
    } catch {
      onStatus('Impossible d’exporter le modèle PNG.');
      return false;
    }
  }

  return {
    hydrate,
    importFile,
    clearSlot,
    downloadTemplate,
    describe,
    getImage: (slot) => customSkins.get(slot) ?? null,
    has: (slot) => customSkins.has(slot),
  };
}
