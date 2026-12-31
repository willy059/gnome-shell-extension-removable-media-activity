# Removable Media Activity

GNOME Shell extension that shows one top bar icon per USB drive or SD card.

![Icons and menu](docs/menu.png)

| Icon colour | Meaning |
|---|---|
| White | Idle |
| Blue | Reading |
| Orange | Writing (takes precedence over reading) |

SD cards get an SD card icon, everything else on USB gets a USB drive icon. The icons only appear while a device is plugged in.

Click an icon to see the read and write speeds of each device and to eject it:

- **USB drive**: unmounted, then powered off when the hardware allows it.
- **SD card**: unmounted only, so that the reader stays available.

A white icon does not mean that everything has been written: Linux may still hold data in memory. Always eject before unplugging.

## Requirements

GNOME Shell 51, with UDisks2 and GVfs (installed by default with GNOME).

## Installation

### Arch Linux (AUR)

The [gnome-shell-extension-removable-media-activity](https://aur.archlinux.org/packages/gnome-shell-extension-removable-media-activity) package is available on the AUR, for example with `paru`:

```sh
paru -S gnome-shell-extension-removable-media-activity
```

### Other distributions

Download the zip from the [releases page](https://github.com/willy059/gnome-shell-extension-removable-media-activity/releases), then:

```sh
gnome-extensions install removable-media-activity@willy059.github.io.shell-extension.zip
```

### Enable it

With either method, log out and back in, then:

```sh
gnome-extensions enable removable-media-activity@willy059.github.io
```

To build the zip yourself, run `./build.sh` (needs `python3` and `msgfmt`).

## How it works

- `devices.js` lists removable devices through UDisks2 and follows plugging and unplugging.
- `activity.js` compares the counters of `/proc/diskstats` four times per second, only while a device is present. This does not access the disks.
- `mounts.js` gets names and ejects through GVfs, like Files does.
- `deviceItem.js` is a menu row, `extension.js` ties everything together.

## About the code

The idea, the expected behaviour and the real-world testing are by willy059. The code was written with [Claude Code](https://claude.com/claude-code), an AI assistant.

## En français

Une icône par clé USB ou carte SD dans la barre du haut : blanche au repos, bleue en lecture, orange en écriture. Un clic affiche les débits et permet d'éjecter le support. L'extension est traduite en français.

## License

[GPL-2.0-or-later](LICENSE)
