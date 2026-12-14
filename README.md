# Batto

A small Windows widget that shows your Razer mouse battery on the desktop and in the tray. It reads the mouse directly over USB HID, so you don't need Razer Synapse running.

[![CI](https://github.com/Aatish-S/batto/actions/workflows/build.yml/badge.svg)](https://github.com/Aatish-S/batto/actions/workflows/build.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

![The five widget styles on battery, charging and at low battery](docs/widget-styles.png)

<sub>Rendered from Batto's widget code with sample values.</sub>

## What it does

### Desktop widget
- Five styles: ring, bar, pill, battery and minimal.
- Dark, light, glass and custom themes, with your own colours for high, medium, low and charging.
- Change the size, opacity, font, corner radius and ring thickness, and choose which labels show.
- Drag it anywhere. It snaps to screen edges, and you can lock it, keep it on top or make it click-through.
- Hide it automatically while the battery is above a level you choose.
- Animations while charging.

### Mouse settings
- Set the DPI from presets or type your own, and pick a 125, 500 or 1000 Hz polling rate. The tray menu has the DPI presets too.
- The mouse stores the values itself. If Razer Synapse is running, it may put its own back.
- Batto does not edit the DPI stages used by the button on the mouse.
- Tested on a DeathAdder V3 Pro. Polling rates above 1000 Hz are not supported.

### Battery estimates
- Time left on battery and time until full.
- Batto fits a line through the recent readings to work out the rate, and remembers your average charge and drain rates between restarts.

### Alerts
- Low and critical battery alerts, with repeats if you want them.
- A full charge alert at any level. Set it to 80% and Batto tells you when to unplug. Batto does not control charging itself.
- Windows notifications, built-in sounds, a flashing widget and quiet hours at night.

### History
- A battery chart for the last 6 hours, 24 hours, 3 days, 7 days or 14 days.
- Export the log as CSV.

### Tray and shortcuts
- The tray icon can show the live percentage.
- `Ctrl+Alt+B` shows or hides the widget, and you can change the shortcut.
- Start with Windows (off by default).
- Export your settings to a file and import them on another PC.

## Supported mice

| Family | Models |
|---|---|
| DeathAdder | V3 Pro, V3 HyperSpeed, V2 Pro, V2 X HyperSpeed |
| Viper | V3 Pro, V3 HyperSpeed, V2 Pro, Ultimate, Mini SE |
| Basilisk | V3 Pro, V3 Pro 35K, Ultimate, X HyperSpeed |
| Others | Cobra Pro, Naga Pro, Naga V2 Pro, Orochi V2, Mamba Wireless |

I built Batto around the DeathAdder V3 Pro. The device IDs for other models follow the [OpenRazer](https://github.com/openrazer/openrazer) project. If yours is missing or reads wrong, open an issue and paste the output of **Device → Copy diagnostics**.

## Run it

You need Windows 10 or 11 (64-bit) and [Node.js](https://nodejs.org/) 18 or newer.

```powershell
git clone https://github.com/Aatish-S/batto.git
cd batto
.\Batto.cmd
```

`Batto.cmd` installs the dependencies the first time and then starts the widget. No mouse to hand? `.\Batto.cmd --demo` plays a simulated charge and drain cycle.

| Command | What it does |
|---|---|
| `npm start` | Start the widget |
| `npm run demo` | Start with a simulated battery |
| `npm run shortcut` | Add Desktop and Start menu shortcuts |
| `npm run probe` | List connected Razer devices and their raw battery replies |
| `npm test` | Run the unit tests |
| `.\build-installer.ps1` | Build the installer and portable `.exe` into `dist/` |

## How it reads the battery

Batto sends a 90-byte HID feature report to the mouse (command class `0x07`, id `0x80` for battery level and `0x84` for charging state) and reads the reply. The level arrives as 0 to 255 and Batto converts it to a percentage. The protocol code is in [`src/razer.js`](src/razer.js).

## Privacy

Batto has no telemetry and makes no network requests of its own. Settings and battery history stay in your Windows user data folder.

## Project layout

| Path | Contents |
|---|---|
| `src/razer.js`, `src/devices.js` | HID protocol and supported devices |
| `src/estimator.js`, `src/history.js` | Time estimates and the battery log |
| `src/main.js`, `src/store.js` | Electron app, alerts and validated settings |
| `src/renderer/` | Widget and settings screens |
| `test/` | Unit tests |

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) to add a mouse.

## License

[MIT](LICENSE). Batto is an independent project and is not affiliated with or endorsed by Razer.
