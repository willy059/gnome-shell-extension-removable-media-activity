// SPDX-License-Identifier: GPL-2.0-or-later
// Names, mounts and ejection, through the same service as Files (GVfs).

import Gio from 'gi://Gio';

import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {ShellMountOperation} from 'resource:///org/gnome/shell/ui/shellMountOperation.js';

const SIGNALS = ['mount-added', 'mount-removed', 'mount-changed',
    'volume-added', 'volume-removed', 'drive-connected', 'drive-disconnected', 'drive-changed'];

export class MountManager {
    #monitor = Gio.VolumeMonitor.get();
    #handlerIds;

    /** @param {() => void} onChanged */
    constructor(onChanged) {
        this.#handlerIds = SIGNALS.map(s => this.#monitor.connect(s, () => onChanged()));
    }

    #findDrive(name) {
        return this.#monitor.get_connected_drives()
            .find(d => d.get_identifier('unix-device') === `/dev/${name}`) ?? null;
    }

    /**
     * @param {{name: string, type: string}} device
     * @returns {{title: string, mounted: boolean, ejectable: boolean}}
     */
    describe({name, type}) {
        const drive = this.#findDrive(name);
        const volumes = drive?.get_volumes() ?? [];
        const mounts = volumes.map(v => v.get_mount()).filter(m => m);
        const names = (mounts.length ? mounts : volumes).map(v => v.get_name());
        return {
            title: names.join(', ') || drive?.get_name() || name,
            mounted: mounts.length > 0,
            ejectable: mounts.length > 0 || (type === 'usb' && !!drive?.can_stop()),
        };
    }

    /**
     * USB drive: unmount, then power off. Card in a reader: only unmount,
     * because powering off would make the reader itself disappear.
     *
     * @param {{name: string, type: string}} device
     */
    async eject({name, type}) {
        const drive = this.#findDrive(name);
        if (!drive)
            return;
        const {title} = this.describe({name, type});
        try {
            if (type === 'usb' && drive.can_stop()) {
                await this.#run(drive, 'stop', 'stop_finish');
            } else if (type === 'usb' && drive.can_eject()) {
                await this.#run(drive, 'eject_with_operation', 'eject_with_operation_finish');
            } else {
                for (const volume of drive.get_volumes()) {
                    const mount = volume.get_mount();
                    if (mount) {
                        await this.#run(mount,
                            'unmount_with_operation', 'unmount_with_operation_finish');
                    }
                }
            }
            // GNOME's own notification goes away with the operation: show a lasting one.
            Main.notify(title, _('You can now remove this device.'));
        } catch (e) {
            // FAILED_HANDLED: the user already answered in a GNOME dialog.
            if (!e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.FAILED_HANDLED))
                Main.notifyError(_('Could not eject %s').format(title), e.message);
        }
    }

    #run(object, method, finish) {
        // No drive to watch: GNOME only uses it to close its dialogs when the
        // device goes away, and close() below takes care of that.
        const operation = new ShellMountOperation({get_drive: () => null});
        return new Promise((resolve, reject) => {
            object[method](Gio.MountUnmountFlags.NONE, operation.mountOp, null, (o, result) => {
                try {
                    resolve(o[finish](result));
                } catch (e) {
                    reject(e);
                } finally {
                    operation.close();
                }
            });
        });
    }

    destroy() {
        for (const id of this.#handlerIds)
            this.#monitor.disconnect(id);
        this.#handlerIds = [];
    }
}
