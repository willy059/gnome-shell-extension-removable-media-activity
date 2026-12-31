// SPDX-License-Identifier: GPL-2.0-or-later
// One icon per USB drive or SD card: white when idle, blue when reading, orange
// when writing. A click opens a menu with the speeds and an eject button.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import St from 'gi://St';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';

import {ActivityTracker, parseDiskstats} from './activity.js';
import {DeviceItem} from './deviceItem.js';
import {DeviceMonitor} from './devices.js';
import {MountManager} from './mounts.js';

const DISKSTATS = '/proc/diskstats';
const INTERVAL_MS = 250;

export default class RemovableMediaActivity extends Extension {
    enable() {
        this._entries = new Map();
        this._cancellable = new Gio.Cancellable();
        this._file = Gio.File.new_for_path(DISKSTATS);
        this._reading = false;
        this._timeoutId = 0;

        this._button = new PanelMenu.Button(0, this.metadata.name);
        this._box = new St.BoxLayout({style_class: 'panel-status-indicators-box'});
        this._button.add_child(this._box);
        this._button.hide();
        Main.panel.addToStatusArea(this.uuid, this._button);

        this._mounts = new MountManager(() => this._updateDescriptions());
        this._devices = new DeviceMonitor(devices => this._setDevices(devices));
    }

    disable() {
        this._devices.destroy();
        this._devices = null;
        this._mounts.destroy();
        this._mounts = null;
        this._cancellable.cancel();
        this._cancellable = null;
        this._stopPolling();
        this._button.destroy();
        this._button = null;
        this._box = null;
        this._entries = null;
        this._file = null;
    }

    _setDevices(devices) {
        const keys = new Set(devices.map(d => `${d.type}:${d.name}`));
        for (const [key, entry] of this._entries) {
            if (!keys.has(key)) {
                entry.icon.destroy();
                entry.item.destroy();
                this._entries.delete(key);
            }
        }
        for (const {name, type} of devices) {
            const key = `${type}:${name}`;
            if (this._entries.has(key))
                continue;
            const gicon = Gio.icon_new_for_string(`${this.path}/icons/activity-${type}-symbolic.svg`);
            const icon = new St.Icon({gicon, style_class: 'system-status-icon removable-media-idle'});
            this._box.add_child(icon);
            const entry = {name, type, icon, state: 'idle', tracker: new ActivityTracker()};
            entry.item = new DeviceItem(gicon, () => this._eject(entry));
            this._button.menu.addMenuItem(entry.item);
            this._entries.set(key, entry);
        }
        this._updateDescriptions();

        this._button.visible = this._entries.size > 0;
        // Nothing is polled while no device is plugged in.
        if (this._entries.size > 0) {
            this._startPolling();
        } else {
            this._button.menu.close();
            this._stopPolling();
        }
    }

    _updateDescriptions() {
        for (const entry of this._entries.values()) {
            entry.item.setDescription(this._mounts.describe(entry));
            entry.item.setActivity(entry.state, entry.tracker.speeds);
        }
    }

    async _eject(entry) {
        entry.item.setBusy(true);
        await this._mounts.eject(entry);
        // The row is gone if the device was removed in the meantime.
        if (this._entries && [...this._entries.values()].includes(entry))
            entry.item.setBusy(false);
    }

    _startPolling() {
        if (this._timeoutId)
            return;
        this._timeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, INTERVAL_MS, () => {
            this._poll();
            return GLib.SOURCE_CONTINUE;
        });
    }

    _stopPolling() {
        if (this._timeoutId)
            GLib.source_remove(this._timeoutId);
        this._timeoutId = 0;
    }

    _poll() {
        if (this._reading)
            return;
        this._reading = true;
        const cancellable = this._cancellable;
        this._file.load_contents_async(cancellable, (file, result) => {
            let text;
            try {
                const [, contents] = file.load_contents_finish(result);
                text = new TextDecoder().decode(contents);
            } catch (e) {
                if (!cancellable.is_cancelled())
                    console.error(`${this.metadata.name}: ${e.message}`);
            }
            // The extension was disabled (and maybe enabled again) during the read.
            if (cancellable.is_cancelled())
                return;
            this._reading = false;
            if (text)
                this._updateActivity(parseDiskstats(text));
        });
    }

    _updateActivity(counters) {
        const now = GLib.get_monotonic_time() / 1000;
        for (const entry of this._entries.values()) {
            const state = entry.tracker.update(counters.get(entry.name), now);
            if (state !== entry.state) {
                entry.icon.remove_style_class_name(`removable-media-${entry.state}`);
                entry.icon.add_style_class_name(`removable-media-${state}`);
                entry.state = state;
            }
            if (this._button.menu.isOpen)
                entry.item.setActivity(state, entry.tracker.speeds);
        }
    }
}
