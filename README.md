# 🔋 Batto

<div align="center">
  <img src="assets/logo.png" width="128" height="128" alt="Batto Logo" style="border-radius: 28px;" />
  <p><strong>A sleek, lightweight desktop widget to track your Razer mouse battery percentage, charging speeds, and health.</strong></p>

  [![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
  [![CI](https://github.com/Aatish-S/batto/actions/workflows/build.yml/badge.svg)](https://github.com/Aatish-S/batto/actions/workflows/build.yml)
  [![Platform: Windows](https://img.shields.io/badge/Platform-Windows-0078D6.svg)](#-quick-start)
  [![Electron](https://img.shields.io/badge/Electron-45-47848F.svg?logo=electron)](https://electronjs.org)
  [![Synapse: Not required](https://img.shields.io/badge/Razer%20Synapse-Not%20Required-44D62C.svg)](#)
</div>

---

Batto directly communicates with your Razer mouse over USB HID feature reports. It gives you an always-visible, customizable battery widget on your desktop and in your system tray—**without needing heavy background bloatware or Razer Synapse**.

Tailored for the **Razer DeathAdder V3 Pro**, with plug-and-play support for Viper, Basilisk, Cobra, and Naga mice.

---

## ✨ Features

### 🖥️ Desktop Widget
* **5 Display Styles**:
  * **Ring**: Circular radial meter with central percentage and animated charging orb.
  * **Bar**: Clean horizontal progress bar with device title and status text.
  * **Pill**: Ultra-compact badge designed for desktop corners.
  * **Battery**: Classic horizontal battery shell with dynamic fluid level.
  * **Minimal**: Raw percentage and bolt counter with drop glow.
* **Fluid Positioning**:
  * Drag and place anywhere on multi-monitor setups.
  * Snap-to-edge support for magnetic dock alignment.
  * **Lock Position**, **Always-on-Top**, and **Click-Through** mode toggles.
  * **Smart Auto-Hide**: Optionally hide the widget when your mouse is above a set threshold (e.g. > 80%).

### ⚡ Enhanced Charging Animation
* **Orbital Energy Particle**: Luminous energy orb traveling smoothly along the radial arc while charging.
* **Neon Plasma Wave**: Dynamic flowing liquid gradient and laser light sweep across the bar and battery meters.
* **Electric Bolt Pulse**: High-voltage neon green and electric cyan breathing luminescence.
* **Ambient Breathing Aura**: Gentle glowing card bloom while power is delivered.

### ⏱️ Charging Estimator & Longevity Target
* **Smart Time-to-Full & Run-Time**: Uses linear regression (least squares) across charge sessions to project exact minutes remaining.
* **Adaptive Learning**: Remembers past discharge and charging rates across reboots via exponential moving averages (EMA).
* **Battery Care Target**: Set custom charge limits (e.g. 80% or 90%) with alerts to maximize lithium-ion lifespan.

### 🔔 Custom Alerts & Audio
* **Auditory Chimes**: Built-in Web Audio chime, beep, and rising notification alerts (no external audio files required).
* **Attention Cues**: Visual card flashes when battery hits low or critical thresholds.
* **Full & State Notifications**: Windows toast alerts when charging starts, disconnects, or hits your full target.
* **Quiet Hours**: Schedule silent notification periods during night hours.

### 🧰 Quality of Life
* **Export / Import Settings**: Move your whole look-and-feel between PCs as a single JSON file (General → Export settings).
* **Copy Diagnostics**: One click on the Device page copies a ready-to-paste report for GitHub issues.
* **Full Device Picker**: Choose your preferred mouse from every supported model, not just one.
* **Smart Auto-Hide Override**: If auto-hide is hiding the widget, the tray click / hotkey shows it anyway instead of doing nothing.
* **Sleep-Friendly**: Polling pauses while the PC sleeps and refreshes right after it wakes.
* **Crash-Safe Storage**: Settings and history are written atomically; a damaged file is set aside as `*.corrupt` instead of being lost.
* **Hardened Windows**: Sandboxed renderers, validated settings, and no navigation away from the bundled UI.

### 📊 Historical Analytics & System Tray
* **Interactive Charting**: Canvas-based battery drain history with 6-hour, 24-hour, 3-day, and 14-day views.
* **CSV Export**: Export battery log data with timestamps, levels, and charge states.
* **Live System Tray Badge**: System tray icon turns into a dynamic 32×32 live percentage indicator.

---

## 🖱️ Supported Devices

| Model | Wired Mode PID | Wireless 2.4GHz Dongle PID |
| :--- | :---: | :---: |
| **DeathAdder V3 Pro** | `0x00B6` / `0x00C2` | `0x00B7` / `0x00C3` |
| **DeathAdder V3 HyperSpeed** | `0x00C4` | `0x00C5` |
| **DeathAdder V2 Pro** | `0x007C` | `0x007D` |
| **DeathAdder V2 X HyperSpeed** | — | `0x009C` |
| **Viper V3 Pro** | `0x00C0` | `0x00C1` |
| **Viper V2 Pro** | `0x00A5` | `0x00A6` |
| **Viper Ultimate** | `0x007A` | `0x007B` |
| **Basilisk V3 Pro / 35K** | `0x00AA` / `0x00CC` | `0x00AB` / `0x00CD` |
| **Basilisk Ultimate** | `0x0086` | `0x0088` |
| **Cobra Pro** | `0x00AF` | `0x00B0` |
| **Naga Pro / V2 Pro** | `0x008F` / `0x00A7` | `0x0090` / `0x00A8` |

---

## 🚀 Quick Start

### 1. Requirements
* Windows 10 / 11 (64-bit)
* [Node.js](https://nodejs.org/) v18+ (tested up through Node v24)

### 2. Setup & Run
```powershell
# Clone the repository
git clone https://github.com/Aatish-S/batto.git
cd batto

# Run the automated setup script
powershell -ExecutionPolicy Bypass -File .\setup.ps1

# Start Batto
npm start
```

### 3. Starting Batto easily

| Method | How |
| :--- | :--- |
| **Double-click** | Open the folder and double-click **`Batto.cmd`**. It installs dependencies on the first run, then starts the widget with no console window. Use `Batto.cmd --demo` for the simulated battery cycle. |
| **Desktop & Start menu shortcut** | Run `npm run shortcut` once. You'll get a *Batto* icon on your Desktop and in the Start menu. |
| **Start with Windows** | Open Batto's settings → *General* → **Start with Windows**. |
| **Global hotkey** | Press `Ctrl+Alt+B` (changeable in settings) to show/hide the widget. |
| **Installer** | Build `Batto-Setup-<version>.exe` (see below) for a normal install with shortcuts. |

Batto keeps running in the system tray when you close its windows; use the tray icon to reopen settings or quit.

* **Demo Simulation**: Run `npm run demo` to watch a simulated discharge/charge cycle and preview all animations and alerts without needing the physical mouse plugged in.
* **Hardware Probe**: Run `npm run probe` to inspect connected HID devices and check raw battery packets in your console.
* **Tests & Checks**: Run `npm test` for the unit tests and `npm run check` for a syntax check of every source file.

---

## 📦 Building the Installer (.exe)

Batto packages into both a standard **Windows NSIS Installer** and a standalone **Portable Executable** using `electron-builder`.

To build the installers:

```powershell
.\build-installer.ps1
```

Once the build completes, your installers will be available in the `dist/` directory:
* `dist/Batto-Setup-<version>.exe` — Windows setup wizard with start menu & desktop shortcut.
* `dist/Batto-Portable-<version>.exe` — Single-file executable (no installation required).

---

## 🛠️ GitHub Actions CI/CD

This repository includes a ready-to-use GitHub Actions workflow (`.github/workflows/build.yml`).

Every push and pull request runs the syntax check and unit tests, then builds the Windows app.

Push a git version tag to publish a release:
```powershell
git tag v1.1.0
git push origin v1.1.0
```
GitHub Actions will compile the Windows app and attach the `.exe` installers to a new GitHub Release.

---

## 🤝 Contributing

Got a Razer mouse that isn't listed? Open a **Device support request** issue and paste the output of *Device → Copy diagnostics for a bug report*. See [CONTRIBUTING.md](CONTRIBUTING.md) for how to add a device PID.

---

## 📄 License

This project is licensed under the [MIT License](LICENSE).
