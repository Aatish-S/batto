const fs = require('fs');
const path = require('path');

/**
 * Writes a file atomically: data goes to a temp file first and is then renamed over the target,
 * so a crash or power loss mid-write can never leave a half-written (corrupt) file behind.
 */
function writeFileAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(tmp, data);
    fs.renameSync(tmp, file);
  } catch (e) {
    try {
      fs.unlinkSync(tmp);
    } catch {
      /* ignore */
    }
    throw e;
  }
}

/**
 * Reads and parses a JSON file.
 * Returns `fallback` when the file does not exist. When the file exists but is corrupt it is
 * moved aside to `<file>.corrupt` (so the user's data is not silently destroyed) and `fallback` is returned.
 */
function readJsonSafe(file, fallback = null) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    return fallback;
  }
  try {
    return JSON.parse(text);
  } catch {
    try {
      fs.renameSync(file, file + '.corrupt');
    } catch {
      /* ignore */
    }
    return fallback;
  }
}

module.exports = { writeFileAtomic, readJsonSafe };
