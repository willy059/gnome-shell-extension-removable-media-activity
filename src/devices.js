// SPDX-License-Identifier: GPL-2.0-or-later
// List of removable devices, kept up to date by UDisks2 (plugging, unplugging).

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const UDISKS = 'org.freedesktop.UDisks2';

function getProperty(proxy, name) {
    return proxy?.get_cached_property(name)?.recursiveUnpack() ?? null;
}

function getDevicePath(block) {
    const bytes = block.get_cached_property('Device')?.deepUnpack();
    return bytes ? new TextDecoder().decode(new Uint8Array(bytes)).replace(/\0+$/, '') : '';
}

export class DeviceMonitor {
    #client = null;
    #handlerIds = [];
    #timeoutId = 0;
    #cancellable = new Gio.Cancellable();
    #onChanged;

    /** @param {(devices: Array<{name: string, type: string}>) => void} onChanged */
    constructor(onChanged) {
        this.#onChanged = onChanged;
        Gio.DBusObjectManagerClient.new_for_bus(
            Gio.BusType.SYSTEM, Gio.DBusObjectManagerClientFlags.NONE,
            UDISKS, '/org/freedesktop/UDisks2', null, this.#cancellable,
            (_source, result) => this.#onConnected(result));
    }

    #onConnected(result) {
        let client;
        try {
            client = Gio.DBusObjectManagerClient.new_for_bus_finish(result);
        } catch (e) {
            if (!e.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                console.error(`Removable Media Activity: cannot reach UDisks2: ${e.message}`);
            return;
        }
        if (this.#cancellable.is_cancelled())
            return;

        this.#client = client;
        for (const signal of ['object-added', 'object-removed', 'interface-added',
            'interface-removed', 'interface-proxy-properties-changed', 'notify::name-owner'])
            this.#handlerIds.push(client.connect(signal, () => this.#queueUpdate()));
        this.#onChanged(this.#listDevices());
    }

    // Plugging a device emits a burst of signals: read the list once, at the end.
    #queueUpdate() {
        if (this.#timeoutId)
            return;
        this.#timeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 150, () => {
            this.#timeoutId = 0;
            this.#onChanged(this.#listDevices());
            return GLib.SOURCE_REMOVE;
        });
    }

    #listDevices() {
        const devices = [];
        for (const object of this.#client.get_objects()) {
            const block = object.get_interface(`${UDISKS}.Block`);
            // Whole disks only, with a medium inside (an empty reader has size 0).
            if (!block || object.get_interface(`${UDISKS}.Partition`) || !getProperty(block, 'Size'))
                continue;

            const drivePath = getProperty(block, 'Drive');
            if (!drivePath || drivePath === '/')
                continue;
            const type = this.#getType(this.#client.get_interface(drivePath, `${UDISKS}.Drive`));
            if (type)
                devices.push({name: getDevicePath(block).replace(/^\/dev\//, ''), type});
        }
        return devices.sort((a, b) => a.name.localeCompare(b.name));
    }

    #getType(drive) {
        const bus = getProperty(drive, 'ConnectionBus');
        // Soldered eMMC storage is on the "sdio" bus too, but it is not removable.
        const isInternalReader = bus === 'sdio' && getProperty(drive, 'Removable');
        if (bus !== 'usb' && !isInternalReader)
            return null;
        const media = [getProperty(drive, 'Media'), ...getProperty(drive, 'MediaCompatibility') ?? []];
        return isInternalReader || media.some(m => /^flash_(sd|mmc)/.test(m ?? '')) ? 'sd' : 'usb';
    }

    destroy() {
        this.#cancellable.cancel();
        if (this.#timeoutId)
            GLib.source_remove(this.#timeoutId);
        this.#timeoutId = 0;
        for (const id of this.#handlerIds)
            this.#client.disconnect(id);
        this.#handlerIds = [];
        this.#client = null;
    }
}
