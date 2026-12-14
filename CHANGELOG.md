# Changelog

## Unreleased

### Added
- Mouse page: read and set DPI and the polling rate (125, 500, 1000 Hz), with DPI presets in the tray menu.

## 1.1.0

### Fixed
- **Build config**: `npm run dist` failed because the installer name used an undefined `${target}` macro. NSIS and portable now have their own artifact names (`Batto-Setup-<version>.exe`, `Batto-Portable-<version>.exe`).
- **CI**: `package-lock.json` was git-ignored, so `npm ci` and the npm cache step could never work. The lockfile is now tracked. The release step also gained the `contents: write` permission it needs.
- **Durations**: 59.7 minutes was shown as "60m" (and could show "0h 60m"); it now rolls over to "1h".
- **Critical alerts** no longer stop repeating when the "low battery" alert is turned off.
- **Auto-hide**: showing the widget from the tray or hotkey while auto-hide was hiding it did nothing; it now overrides auto-hide until the battery state changes.
- Possible crash when a display was removed before the widget window existed.
- Settings/history files could be corrupted by a crash mid-write; writes are now atomic and a damaged file is kept as `*.corrupt`.
- History pruning was quadratic on large histories.
- `setup.ps1` referenced a hard-coded path from the author's machine.
- Device page only offered four DeathAdder PIDs as "Preferred device"; it now lists every supported model.

### Added
- Easy ways to start: double-click `Batto.cmd` launcher (auto-installs on first run), `npm run shortcut` to create Desktop / Start menu shortcuts.
- Export / import settings (General page).
- "Copy diagnostics for a bug report" button (Device page).
- Pause polling while the PC is asleep.
- Unit tests (`npm test`) for the estimator, alert logic, settings validation, storage and the Razer protocol helpers; a syntax checker (`npm run check`).
- CI runs tests before building; releases are published by a dedicated least-privilege job.
- Issue templates, CONTRIBUTING guide.

### Security
- Renderer windows are sandboxed and cannot open popups or navigate away from the bundled UI.
- All settings coming from the UI or an imported file are validated, clamped and whitelisted.

## 1.0.0
- Initial release.
