// SPDX-License-Identifier: GPL-2.0-or-later
// Reads /proc/diskstats counters and decides which state to show.

// Minimum time a colour stays on, so that a short access is still visible.
const HOLD_MS = 600;

// Speeds are averaged over this duration.
const WINDOW_MS = 1000;

// Unit used by /proc/diskstats, whatever the disk.
const BYTES_PER_SECTOR = 512;

/**
 * Sectors read and written, per disk.
 *
 * @param {string} text contents of /proc/diskstats
 * @returns {Map<string, {read: number, written: number}>}
 */
export function parseDiskstats(text) {
    const counters = new Map();
    for (const line of text.split('\n')) {
        const fields = line.trim().split(/\s+/);
        if (fields.length >= 10)
            counters.set(fields[2], {read: Number(fields[5]), written: Number(fields[9])});
    }
    return counters;
}

/** Activity of one device, from the evolution of its counters. */
export class ActivityTracker {
    #previous = null;
    #readUntil = 0;
    #writeUntil = 0;
    #samples = [];

    /**
     * @param {{read: number, written: number}|undefined} counters current sample
     * @param {number} now monotonic clock, in ms
     * @returns {'idle'|'read'|'write'} writing takes precedence over reading
     */
    update(counters, now) {
        if (counters && this.#previous) {
            if (counters.read > this.#previous.read)
                this.#readUntil = now + HOLD_MS;
            if (counters.written > this.#previous.written)
                this.#writeUntil = now + HOLD_MS;
        }
        this.#previous = counters ?? null;
        this.#remember(counters, now);

        if (now < this.#writeUntil)
            return 'write';
        return now < this.#readUntil ? 'read' : 'idle';
    }

    /** Average speeds over the last second, in bytes per second. */
    get speeds() {
        const first = this.#samples[0];
        const last = this.#samples.at(-1);
        const seconds = first ? (last.time - first.time) / 1000 : 0;
        if (seconds <= 0)
            return {read: 0, write: 0};
        const speed = key => Math.max(0, last[key] - first[key]) * BYTES_PER_SECTOR / seconds;
        return {read: speed('read'), write: speed('written')};
    }

    #remember(counters, time) {
        if (!counters) {
            this.#samples = [];
            return;
        }
        this.#samples.push({time, ...counters});
        // Keep one sample at least WINDOW_MS old as the starting point.
        while (this.#samples.length > 2 && time - this.#samples[1].time >= WINDOW_MS)
            this.#samples.shift();
    }
}
