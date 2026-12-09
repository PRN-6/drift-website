"""Arc-length parameterized Catmull-Rom road spline and procedural terrain noise."""

import math
import mathutils


def catmull_rom_point(p0, p1, p2, p3, t):
    """Evaluate a standard Catmull-Rom spline segment at parameter t in [0, 1]."""
    t2 = t * t
    t3 = t2 * t
    return 0.5 * (
        (2.0 * p1)
        + (-p0 + p2) * t
        + (2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3) * t2
        + (-p0 + 3.0 * p1 - 3.0 * p2 + p3) * t3
    )


def _hash2(ix, iy):
    n = ix * 374761393 + iy * 668265263
    n = (n ^ (n >> 13)) * 1274126177
    return ((n ^ (n >> 16)) & 0x7FFFFFFF) / 2147483647.0


def value_noise_2d(x, y):
    """Smooth deterministic 2D value noise in [0, 1]."""
    ix = math.floor(x)
    iy = math.floor(y)
    fx = x - ix
    fy = y - iy
    ux = fx * fx * (3.0 - 2.0 * fx)
    uy = fy * fy * (3.0 - 2.0 * fy)
    a = _hash2(ix, iy)
    b = _hash2(ix + 1, iy)
    c = _hash2(ix, iy + 1)
    d = _hash2(ix + 1, iy + 1)
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy


def fbm_2d(x, y, octaves=5, lacunarity=2.05, gain=0.5):
    """Fractional Brownian motion in roughly [-1, 1]."""
    total = 0.0
    amp = 0.5
    freq = 1.0
    norm = 0.0
    for _ in range(octaves):
        total += amp * (value_noise_2d(x * freq, y * freq) * 2.0 - 1.0)
        norm += amp
        amp *= gain
        freq *= lacunarity
    return total / norm if norm > 0.0 else 0.0


def ridged_fbm_2d(x, y, octaves=4, lacunarity=2.1, gain=0.52):
    """Sharp ridged alpine mountain noise in [0, 1]."""
    total = 0.0
    amp = 0.5
    freq = 1.0
    norm = 0.0
    for _ in range(octaves):
        n = 1.0 - abs(value_noise_2d(x * freq, y * freq) * 2.0 - 1.0)
        total += amp * (n * n)
        norm += amp
        amp *= gain
        freq *= lacunarity
    return total / norm if norm > 0.0 else 0.0


def smoothstep(edge0, edge1, x):
    if edge1 == edge0:
        return 0.0 if x < edge0 else 1.0
    t = max(0.0, min(1.0, (x - edge0) / (edge1 - edge0)))
    return t * t * (3.0 - 2.0 * t)


class RoadSampler:
    """Arc-length parameterized road curve with banking and fast spatial queries."""

    def __init__(self, control_points, num_samples=360, max_bank_deg=5.5):
        pts = [mathutils.Vector(p) for p in control_points]
        # Pad endpoints linearly so spline passes smoothly through first & last points
        padded = [pts[0] * 2.0 - pts[1]] + pts + [pts[-1] * 2.0 - pts[-2]]

        dense = []
        steps_per_seg = 40
        for i in range(1, len(padded) - 2):
            for j in range(steps_per_seg):
                t = j / float(steps_per_seg)
                dense.append(catmull_rom_point(padded[i - 1], padded[i], padded[i + 1], padded[i + 2], t))
        dense.append(pts[-1].copy())

        # Cumulative arc length
        cum = [0.0]
        for i in range(1, len(dense)):
            cum.append(cum[-1] + (dense[i] - dense[i - 1]).length)
        self.total_length = cum[-1]

        # Resample at uniform arc length intervals
        self.samples = []
        dense_idx = 0
        for k in range(num_samples):
            target_s = (k / float(num_samples - 1)) * self.total_length
            while dense_idx < len(cum) - 2 and cum[dense_idx + 1] < target_s:
                dense_idx += 1
            seg_len = cum[dense_idx + 1] - cum[dense_idx]
            alpha = (target_s - cum[dense_idx]) / seg_len if seg_len > 1e-8 else 0.0
            pos = dense[dense_idx].lerp(dense[dense_idx + 1], alpha)
            self.samples.append(pos)

        self.ds = self.total_length / float(num_samples - 1)
        self.tangents = []
        self.curvatures = []
        world_up = mathutils.Vector((0.0, 0.0, 1.0))

        for i in range(num_samples):
            p_prev = self.samples[max(0, i - 1)]
            p_next = self.samples[min(num_samples - 1, i + 1)]
            tan = (p_next - p_prev).normalized()
            self.tangents.append(tan)

        # Signed horizontal curvature (positive = left turn, negative = right turn)
        raw_kappa = []
        for i in range(num_samples):
            t_prev = self.tangents[max(0, i - 2)].xy.normalized()
            t_next = self.tangents[min(num_samples - 1, i + 2)].xy.normalized()
            cross = t_prev.x * t_next.y - t_prev.y * t_next.x
            span = max(1, min(num_samples - 1, i + 2) - max(0, i - 2)) * self.ds
            raw_kappa.append(cross / span)

        # Smooth curvature for natural highway superelevation
        win = 14
        max_bank_rad = math.radians(max_bank_deg)
        self.banks = []
        self.rights = []
        self.ups = []
        for i in range(num_samples):
            lo = max(0, i - win)
            hi = min(num_samples, i + win + 1)
            k_avg = sum(raw_kappa[lo:hi]) / float(hi - lo)
            self.curvatures.append(k_avg)
            # Positive k_avg (left turn) -> bank down toward left (-right side higher)
            bank = max(-max_bank_rad, min(max_bank_rad, k_avg * 2.4))
            self.banks.append(bank)

            tan = self.tangents[i]
            horiz_right = tan.cross(world_up).normalized()
            # Tilt right vector upward by bank angle around tangent
            rot = mathutils.Matrix.Rotation(bank, 3, tan)
            right = (rot @ horiz_right).normalized()
            up = right.cross(tan).normalized()
            self.rights.append(right)
            self.ups.append(up)

    def sample(self, dist_m):
        """Return dict with pos, tangent, right, up, bank_rad, curvature at arc-length dist_m."""
        clamped = max(0.0, min(self.total_length, dist_m))
        f_idx = clamped / self.ds
        i0 = min(len(self.samples) - 2, int(math.floor(f_idx)))
        alpha = f_idx - i0

        pos = self.samples[i0].lerp(self.samples[i0 + 1], alpha)
        tan = self.tangents[i0].lerp(self.tangents[i0 + 1], alpha).normalized()
        right = self.rights[i0].lerp(self.rights[i0 + 1], alpha).normalized()
        up = right.cross(tan).normalized()
        bank = self.banks[i0] * (1.0 - alpha) + self.banks[i0 + 1] * alpha
        curv = self.curvatures[i0] * (1.0 - alpha) + self.curvatures[i0 + 1] * alpha
        return {
            "pos": pos,
            "tangent": tan,
            "right": right,
            "up": up,
            "bank_rad": bank,
            "curvature": curv,
        }

    def closest_point(self, x, y):
        """Find closest spline sample in XY and return (dist_m_along_road, lateral_signed_dist, road_z).

        lateral_signed_dist > 0 means right/valley side; < 0 means left/mountain side.
        """
        best_i = 0
        best_d2 = 1e18
        # Coarse scan every 4 samples, then refine locally
        step = 4
        for i in range(0, len(self.samples), step):
            p = self.samples[i]
            d2 = (x - p.x) ** 2 + (y - p.y) ** 2
            if d2 < best_d2:
                best_d2 = d2
                best_i = i

        lo = max(0, best_i - step)
        hi = min(len(self.samples) - 1, best_i + step)
        for i in range(lo, hi + 1):
            p = self.samples[i]
            d2 = (x - p.x) ** 2 + (y - p.y) ** 2
            if d2 < best_d2:
                best_d2 = d2
                best_i = i

        # Segment projection around best_i
        i0 = max(0, best_i - 1)
        i1 = min(len(self.samples) - 1, best_i + 1)
        p0 = self.samples[i0]
        p1 = self.samples[i1]
        seg_xy = mathutils.Vector((p1.x - p0.x, p1.y - p0.y))
        seg_len2 = seg_xy.length_squared
        if seg_len2 > 1e-8:
            proj = ((x - p0.x) * seg_xy.x + (y - p0.y) * seg_xy.y) / seg_len2
            proj = max(0.0, min(1.0, proj))
        else:
            proj = 0.0

        dist_along = (i0 + proj * (i1 - i0)) * self.ds
        info = self.sample(dist_along)
        delta_xy = mathutils.Vector((x - info["pos"].x, y - info["pos"].y, 0.0))
        right_xy = mathutils.Vector((info["right"].x, info["right"].y, 0.0)).normalized()
        signed_lat = delta_xy.dot(right_xy)
        abs_dist = delta_xy.length
        lat = math.copysign(abs_dist, signed_lat) if abs_dist > 1e-6 else 0.0
        return dist_along, lat, info["pos"].z
