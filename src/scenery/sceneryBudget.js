const MiB = 1024 ** 2;

// Estimates for replaceable scenery only, not a browser or device limit.
// Keep a quarter of the pool for near packs while a distant page is in use.
// A lease spans the request, decode, upload and lifetime of its replacement.
export function sceneryBudget(
    mobile = false,
    limit = (mobile ? 128 : 192) * MiB
) {
    const pages = pool(limit);
    const terrain = pool((mobile ? 5 : 8) * MiB);
    // Geometry and map browsing cannot spend the memory needed for contact.
    const safety = pool((mobile ? 16 : 24) * MiB);
    // Geometry formerly had only a distance limit. Cap its typed arrays
    // independently so a dense district cannot starve the pages needed for
    // its own replacement. GPU mirrors are measured separately.
    const geometry = pool((mobile ? 96 : 128) * MiB);
    return {
        reserve: pages.reserve,
        geometry,
        terrain,
        safety,
        stats() {
            const mesh = geometry.stats(),
                contact = safety.stats();
            return {
                ...pages.stats(),
                terrainBytes: terrain.stats().streamBytes,
                terrainPeakBytes: terrain.stats().streamPeak,
                terrainPendingBytes: terrain.stats().streamPendingBytes,
                contactBytes: contact.streamBytes,
                contactPeak: contact.streamPeak,
                contactPendingBytes: contact.streamPendingBytes,
                contactLimit: contact.streamLimit,
                contactDeferrals: contact.streamDeferrals,
                districtBytes: mesh.streamBytes,
                districtPeak: mesh.streamPeak,
                districtLimit: mesh.streamLimit,
                districtDeferrals: mesh.streamDeferrals
            };
        }
    };
}

/** @param {number} limit */
function pool(limit) {
    let used = 0,
        peak = 0,
        pending = 0,
        denied = 0;
    /** @param {number} resident @param {number} [scratch] @param {boolean} [near] */
    function reserve(resident, scratch = 0, near = false) {
        const bytes = resident + scratch;
        if (!Number.isSafeInteger(bytes) || resident < 0 || scratch < 0)
            throw RangeError('Invalid scenery reservation');
        if (used + bytes > limit * (near ? 1 : 0.75)) {
            denied++;
            return null;
        }
        used += bytes;
        pending += bytes;
        peak = Math.max(peak, used);
        let loading = true,
            live = true;
        return {
            ready(actual = resident) {
                if (!live || !loading) return;
                if (
                    !Number.isSafeInteger(actual) ||
                    actual < 0 ||
                    actual > resident
                )
                    throw RangeError('Invalid resident size');
                pending -= bytes;
                used -= bytes - actual;
                resident = actual;
                loading = false;
            },
            release() {
                if (!live) return;
                live = false;
                if (loading) pending -= bytes;
                used -= loading ? bytes : resident;
            }
        };
    }
    return {
        reserve,
        /** @param {number} bytes @param {boolean} near */
        fits: (bytes, near) => used + bytes <= limit * (near ? 1 : 0.75),
        stats: () => ({
            streamLimit: limit,
            streamBytes: used,
            streamPeak: peak,
            streamPendingBytes: pending,
            streamDeferrals: denied
        })
    };
}
/** @typedef {ReturnType<typeof sceneryBudget>} Budget */
/** @typedef {ReturnType<Budget['reserve']>} Lease */
