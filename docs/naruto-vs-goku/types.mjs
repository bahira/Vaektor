// Shared helpers for fight simulation (zero DOM / rendering dependencies).
export const emptyButtons = () => ({
  left: false, right: false, up: false, down: false, block: false, dash: false,
  light: false, heavy: false, sp1: false, sp2: false, ult: false, transform: false, charge: false,
});
