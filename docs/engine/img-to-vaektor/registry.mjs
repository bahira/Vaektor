// Generic validated extension registry (Open/Closed + Liskov Substitution principles).
// Zero external dependencies; works identically in Node and browsers.

/**
 * Create a contract-validated registry supporting clone() for isolated DIP testing.
 * Preserves prototype methods on class-instance registrations and trims IDs.
 * @template {{ id: string }} T
 * @param {string} kind - Human-readable registry name for diagnostics.
 * @param {(item: T) => void} [validateItem] - Throws TypeError if item violates LSP contract.
 */
export function createRegistry(kind, validateItem = null) {
  /** @type {Map<string, T>} */
  const map = new Map();

  function assertValid(item) {
    if (!item || typeof item !== 'object') {
      throw new TypeError(`[${kind}] entry must be an object`);
    }
    if (typeof item.id !== 'string' || item.id.trim().length === 0) {
      throw new TypeError(`[${kind}] entry must provide a non-empty string id`);
    }
    if (validateItem) validateItem(item);
  }

  function freezeEntry(item, id) {
    const proto = Object.getPrototypeOf(item);
    if (proto === null || proto === Object.prototype) {
      return Object.freeze({ ...item, id });
    }
    const clone = Object.assign(Object.create(proto), item);
    clone.id = id;
    return Object.freeze(clone);
  }

  function register(item) {
    assertValid(item);
    const id = item.id.trim();
    map.set(id, freezeEntry(item, id));
    return api;
  }

  function unregister(id) {
    return map.delete(typeof id === 'string' ? id.trim() : id);
  }

  function get(id) {
    return map.get(typeof id === 'string' ? id.trim() : id) ?? null;
  }

  function has(id) {
    return map.has(typeof id === 'string' ? id.trim() : id);
  }

  function list() {
    return Object.freeze(Array.from(map.values()));
  }

  function ids() {
    return Object.freeze(Array.from(map.keys()));
  }

  function entries() {
    return Array.from(map.entries());
  }

  function clone() {
    const next = createRegistry(kind, validateItem);
    for (const item of map.values()) next.register(item);
    return next;
  }

  const api = {
    kind,
    register,
    unregister,
    get,
    has,
    list,
    ids,
    entries,
    clone,
  };
  return api;
}
