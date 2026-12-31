// SPDX-License-Identifier: GPL-2.0-or-later
// One menu row: icon, name, speeds and eject button.

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';

import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

const formatSpeed = bytes => `${GLib.format_size(Math.round(bytes))}/s`;

export const DeviceItem = GObject.registerClass(
class DeviceItem extends PopupMenu.PopupBaseMenuItem {
    _init(gicon, onEject) {
        super._init({activate: false, hover: false});
        this._mounted = true;

        this.add_child(new St.Icon({gicon, style_class: 'popup-menu-icon'}));

        const labels = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'removable-media-labels',
            x_expand: true,
        });
        this._title = new St.Label({style_class: 'removable-media-title'});
        this._detail = new St.Label({style_class: 'removable-media-detail'});
        labels.add_child(this._title);
        labels.add_child(this._detail);
        this.add_child(labels);
        this.label_actor = this._title;

        this._ejectButton = new St.Button({
            style_class: 'icon-button flat',
            icon_name: 'media-eject-symbolic',
            accessible_name: _('Eject'),
            can_focus: true,
            y_align: Clutter.ActorAlign.CENTER,
        });
        this._ejectButton.connect('clicked', () => onEject());
        this.add_child(this._ejectButton);
    }

    setDescription({title, mounted, ejectable}) {
        this._title.text = title;
        this._mounted = mounted;
        this._ejectButton.visible = ejectable;
    }

    setBusy(busy) {
        this._ejectButton.reactive = !busy;
        this._ejectButton.opacity = busy ? 100 : 255;
    }

    setActivity(state, {read, write}) {
        this._detail.text = !this._mounted && state === 'idle'
            ? _('Unmounted')
            : _('Read %s  ·  Write %s').format(formatSpeed(read), formatSpeed(write));
    }
});
