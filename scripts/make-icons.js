// Converts assets/logo-source.jpg (or logo.png) into high-resolution PNGs and a Windows .ico file for installers.
// Run with:  npx electron scripts/make-icons.js
const { app, nativeImage } = require('electron');
const fs = require('fs');
const path = require('path');

function createIco(pngBuffers) {
  const count = pngBuffers.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type 1 = icon
  header.writeUInt16LE(count, 4);

  const dirEntries = [];
  let offset = 6 + count * 16;

  for (const { size, buffer } of pngBuffers) {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size >= 256 ? 0 : size, 0); // width (0 = 256)
    entry.writeUInt8(size >= 256 ? 0 : size, 1); // height (0 = 256)
    entry.writeUInt8(0, 2); // palette
    entry.writeUInt8(0, 3); // reserved
    entry.writeUInt16LE(1, 4); // planes
    entry.writeUInt16LE(32, 6); // bpp
    entry.writeUInt32LE(buffer.length, 8); // image size
    entry.writeUInt32LE(offset, 12); // offset
    dirEntries.push(entry);
    offset += buffer.length;
  }

  return Buffer.concat([header, ...dirEntries, ...pngBuffers.map((p) => p.buffer)]);
}

app.whenReady().then(() => {
  const dir = path.join(__dirname, '..', 'assets');
  const candidates = ['logo-source.jpg', 'logo.jpg', 'logo.png', 'logo-source.png'].map((f) => path.join(dir, f));
  const src = candidates.find((p) => fs.existsSync(p));

  if (!src) {
    console.error('No source logo found in assets/. Expected logo-source.jpg or logo.png');
    app.exit(1);
    return;
  }

  const img = nativeImage.createFromPath(src);
  if (img.isEmpty()) {
    console.error('Could not decode image from', src);
    app.exit(1);
    return;
  }

  const pngSizes = [512, 256, 128, 64, 48, 32, 16];
  const rendered = [];

  for (const size of pngSizes) {
    const buf = img.resize({ width: size, height: size, quality: 'best' }).toPNG();
    rendered.push({ size, buffer: buf });
  }

  // Write primary PNG icons
  fs.writeFileSync(path.join(dir, 'logo.png'), rendered.find((r) => r.size === 512).buffer);
  fs.writeFileSync(path.join(dir, 'icon-256.png'), rendered.find((r) => r.size === 256).buffer);
  fs.writeFileSync(path.join(dir, 'tray-32.png'), rendered.find((r) => r.size === 32).buffer);

  // Write multi-resolution Windows ICO (256, 128, 64, 48, 32, 16)
  const icoBuffers = rendered.filter((r) => r.size <= 256);
  const ico = createIco(icoBuffers);
  fs.writeFileSync(path.join(dir, 'icon.ico'), ico);

  console.log('Successfully generated assets/logo.png, icon-256.png, tray-32.png, and assets/icon.ico!');
  app.quit();
});
