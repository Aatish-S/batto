// Known Razer wireless mice. PIDs and transaction IDs follow the OpenRazer project.
// If a device's transaction ID is wrong, Batto automatically tries the other common ones.

const VENDOR_ID = 0x1532;

const DEVICES = [
  // --- DeathAdder ---
  { pid: 0x00b6, name: 'DeathAdder V3 Pro', connection: 'wired', tid: 0x1f },
  { pid: 0x00b7, name: 'DeathAdder V3 Pro', connection: 'wireless', tid: 0x1f },
  { pid: 0x00c2, name: 'DeathAdder V3 Pro', connection: 'wired', tid: 0x1f },
  { pid: 0x00c3, name: 'DeathAdder V3 Pro', connection: 'wireless', tid: 0x1f },
  { pid: 0x00c4, name: 'DeathAdder V3 HyperSpeed', connection: 'wired', tid: 0x1f },
  { pid: 0x00c5, name: 'DeathAdder V3 HyperSpeed', connection: 'wireless', tid: 0x1f },
  { pid: 0x007c, name: 'DeathAdder V2 Pro', connection: 'wired', tid: 0x3f },
  { pid: 0x007d, name: 'DeathAdder V2 Pro', connection: 'wireless', tid: 0x3f },
  { pid: 0x009c, name: 'DeathAdder V2 X HyperSpeed', connection: 'wireless', tid: 0x1f },

  // --- Viper ---
  { pid: 0x00c0, name: 'Viper V3 Pro', connection: 'wired', tid: 0x1f },
  { pid: 0x00c1, name: 'Viper V3 Pro', connection: 'wireless', tid: 0x1f },
  { pid: 0x00b8, name: 'Viper V3 HyperSpeed', connection: 'wireless', tid: 0x1f },
  { pid: 0x00a5, name: 'Viper V2 Pro', connection: 'wired', tid: 0x1f },
  { pid: 0x00a6, name: 'Viper V2 Pro', connection: 'wireless', tid: 0x1f },
  { pid: 0x007a, name: 'Viper Ultimate', connection: 'wired', tid: 0x3f },
  { pid: 0x007b, name: 'Viper Ultimate', connection: 'wireless', tid: 0x3f },
  { pid: 0x00a1, name: 'Viper Mini SE', connection: 'wireless', tid: 0x1f },

  // --- Basilisk ---
  { pid: 0x00aa, name: 'Basilisk V3 Pro', connection: 'wired', tid: 0x1f },
  { pid: 0x00ab, name: 'Basilisk V3 Pro', connection: 'wireless', tid: 0x1f },
  { pid: 0x00cc, name: 'Basilisk V3 Pro 35K', connection: 'wired', tid: 0x1f },
  { pid: 0x00cd, name: 'Basilisk V3 Pro 35K', connection: 'wireless', tid: 0x1f },
  { pid: 0x0086, name: 'Basilisk Ultimate', connection: 'wired', tid: 0x1f },
  { pid: 0x0088, name: 'Basilisk Ultimate', connection: 'wireless', tid: 0x1f },
  { pid: 0x0083, name: 'Basilisk X HyperSpeed', connection: 'wireless', tid: 0x1f },

  // --- Cobra / Naga / Orochi ---
  { pid: 0x00af, name: 'Cobra Pro', connection: 'wired', tid: 0x1f },
  { pid: 0x00b0, name: 'Cobra Pro', connection: 'wireless', tid: 0x1f },
  { pid: 0x008f, name: 'Naga Pro', connection: 'wired', tid: 0x1f },
  { pid: 0x0090, name: 'Naga Pro', connection: 'wireless', tid: 0x1f },
  { pid: 0x00a7, name: 'Naga V2 Pro', connection: 'wired', tid: 0x1f },
  { pid: 0x00a8, name: 'Naga V2 Pro', connection: 'wireless', tid: 0x1f },
  { pid: 0x0094, name: 'Orochi V2', connection: 'wireless', tid: 0x1f },

  // --- Mouse docks / misc ---
  { pid: 0x0073, name: 'Mamba Wireless', connection: 'wired', tid: 0x3f },
  { pid: 0x0072, name: 'Mamba Wireless', connection: 'wireless', tid: 0x3f },
];

const byPid = new Map(DEVICES.map((d) => [d.pid, d]));

function lookup(pid) {
  return byPid.get(pid) || null;
}

/** Unique model list (wired + wireless PIDs listed individually) for the settings UI. */
function supported() {
  return DEVICES.map(({ pid, name, connection }) => ({ pid, name, connection }));
}

module.exports = { VENDOR_ID, DEVICES, lookup, supported };
