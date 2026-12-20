// Minimal non-executable PE headers for architecture detection tests.
module.exports = function peFixture(dll = false, bits = 64) {
  const b = Buffer.alloc(512);
  b.write('MZ');
  b.writeUInt32LE(128, 60);
  b.write('PE', 128);
  b.writeUInt16LE(bits === 64 ? 0x8664 : 0x14c, 132);
  b.writeUInt16LE(dll ? 0x2002 : 2, 150);
  b.writeUInt16LE(bits === 64 ? 0x20b : 0x10b, 152);
  return b;
};
