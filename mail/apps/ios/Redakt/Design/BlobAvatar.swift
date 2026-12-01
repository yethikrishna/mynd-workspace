import SwiftUI

/// A port of the web client's Blobatar avatar: a soft round body with two
/// eyes, colored from a hash of the name. Same seed, same face, on both
/// clients. The traits below pin the shape the web uses; only the hue, tone
/// and the eyes vary per person.
struct BlobAvatar: View {
    var seed: String
    var size: CGFloat = 44

    private static let traits: [String: Double] = [
        "shape": 0.11,
        "body.r": 0.999,
        "body.ratio": 0,
        "body.n": 0,
        "eye.rx": 0.231,
        "eye.ratio": 0.51,
        "eye.n": 0.346,
        "eye.gap": 0.517,
    ]

    var body: some View {
        let face = Blob(seed: seed.isEmpty ? "?" : seed, traits: Self.traits)
        Canvas { context, canvasSize in
            // Drawn in Blobatar's 100pt space, enlarged the way the web does
            // so the body fills the circle.
            let scale = canvasSize.width / 100
            context.translateBy(x: canvasSize.width / 2, y: canvasSize.height / 2)
            context.scaleBy(x: scale * 1.28, y: scale * 1.28)
            context.translateBy(x: -50, y: -50)
            context.fill(face.bodyPath, with: .color(face.head))
            for eye in face.eyes {
                context.fill(eye, with: .color(face.eye))
            }
        }
        .frame(width: size, height: size)
        .background(face.background.opacity(0.35), in: Circle())
        .clipShape(Circle())
        .accessibilityHidden(true)
    }
}

// MARK: - Generator

private struct Blob {
    let head: Color
    let eye: Color
    let background: Color
    let bodyPath: Path
    let eyes: [Path]

    init(seed: String, traits: [String: Double]) {
        let random = KeyedRandom(seed: seed, traits: traits)
        let hue = random.num("hue", 0, 360)
        let palette = Palette(hue: hue, tone: random("tone"))
        head = palette.head.color
        eye = palette.eye.color
        background = palette.background.color

        // Shape "round": the only one the pinned traits can produce.
        let radius = random.num("body.r", 31, 38)
        let body = Superellipse(
            cx: 50 + random.jitter("body.x", 1.5),
            cy: 50 + random.jitter("body.y", 1.5),
            rx: radius,
            ry: radius * random.num("body.ratio", 0.92, 1.08),
            n: random.num("body.n", 1.9, 2.5),
            rotation: 0
        )
        bodyPath = body.path
        eyes = Blob.eyes(random, body: body, face: body).map(\.path)
    }

    private static func eyes(_ t: KeyedRandom, body r: Superellipse, face n: Superellipse) -> [Superellipse] {
        let c = r.rx
        let o = t.num("eye.rx", 0.075, 0.105) * c
        let e = t.num("eye.ratio", 1.9, 3.2)
        let a = t.num("eye.scale", 0.78, 1.24)
        let s = t.num("eye.stretch", 0.85, 1.18)
        let i = t.num("eye.gap", 0.1, 0.24) * c
        let l = o * max(1, a)
        let m = o * e * max(1, a * s)
        let u = l + c * 0.03 + i
        let x = t.jitter("gaze.x", 0.09) * n.rx
        let p = t.num("gaze.y", -0.2, 0.08) * n.ry
        let d = t.jitter("eye.dy", 0.04) * n.ry
        let h = hypot(l, m)
        let f = hypot((abs(x) + u + h) / n.rx, (abs(p) + abs(d) + h) / n.ry)
        let b = f > 0.9 ? 0.9 / f : 1
        let g = o * b
        let bigM = g * e
        let v = u * b
        let ft = max(0, min(1, i / m))
        let gt = min(12, asin(ft) * 180 / .pi)
        let lean = t.num("eye.lean", -1, 1) * gt
        let lean2 = max(-12, min(12, lean + t.jitter("eye.lean2", 3.5)))
        let ax = n.cx + x * b
        let fy = n.cy + p * b
        let eyeN = t.num("eye.n", 3.5, 6)
        return [
            Superellipse(cx: ax - v, cy: fy, rx: g, ry: bigM, n: eyeN, rotation: lean),
            Superellipse(cx: ax + v, cy: fy + d * b, rx: g * a, ry: bigM * a * s, n: eyeN, rotation: lean2),
        ]
    }
}

/// Blobatar's keyed PRNG: every value comes from hashing the seed with the
/// value's name, so the order of lookups never matters.
private struct KeyedRandom {
    private let base: UInt32
    private let traits: [String: Double]

    init(seed: String, traits: [String: Double]) {
        let text = seed.precomposedStringWithCanonicalMapping
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .lowercased()
        base = KeyedRandom.mix(1_779_033_703 ^ UInt32(truncatingIfNeeded: text.utf16.count), Array(text.utf8))
        self.traits = traits
    }

    private static func mix(_ start: UInt32, _ bytes: [UInt8]) -> UInt32 {
        var t = start
        for byte in bytes {
            t = (t ^ UInt32(byte)) &* 3_432_918_353
            t = (t << 13) | (t >> 19)
        }
        return t
    }

    private static func finalize(_ value: UInt32) -> UInt32 {
        var t = value
        t = (t ^ (t >> 16)) &* 2_246_822_507
        t = (t ^ (t >> 13)) &* 3_266_489_909
        return t ^ (t >> 16)
    }

    func callAsFunction(_ key: String) -> Double {
        if let fixed = traits[key] {
            return fixed > 0 ? (fixed < 1 ? fixed : 0.999999) : 0
        }
        let hashed = KeyedRandom.finalize(KeyedRandom.mix(KeyedRandom.mix(base, [255]), Array(key.utf8)))
        return Double(hashed) / 4_294_967_296
    }

    func num(_ key: String, _ low: Double, _ high: Double) -> Double {
        low + self(key) * (high - low)
    }

    func jitter(_ key: String, _ amount: Double) -> Double {
        (self(key) * 2 - 1) * amount
    }
}

/// A rounded superellipse, drawn with four cubic curves like the SVG.
private struct Superellipse {
    var cx: Double
    var cy: Double
    var rx: Double
    var ry: Double
    var n: Double
    var rotation: Double

    var path: Path {
        let a = min(1, (8 * pow(2, -1 / n) - 4) / 3)
        let l = rx * a
        let m = ry * a
        let points: [(Double, Double)] = [
            (rx, 0), (rx, m), (l, ry), (0, ry), (-l, ry), (-rx, m), (-rx, 0),
            (-rx, -m), (-l, -ry), (0, -ry), (l, -ry), (rx, -m), (rx, 0),
        ]
        let angle = rotation * .pi / 180
        let cosA = cos(angle)
        let sinA = sin(angle)
        func point(_ index: Int) -> CGPoint {
            let (x, y) = points[index]
            return CGPoint(x: cx + x * cosA - y * sinA, y: cy + x * sinA + y * cosA)
        }
        var path = Path()
        path.move(to: point(0))
        for index in stride(from: 1, to: 13, by: 3) {
            path.addCurve(to: point(index + 2), control1: point(index), control2: point(index + 1))
        }
        path.closeSubpath()
        return path
    }
}

// MARK: - Palette (OKLCH, as on the web)

private struct OKLCH {
    var l: Double
    var c: Double
    var h: Double

    /// Linear sRGB, pulled into gamut by reducing chroma.
    var linear: (Double, Double, Double) {
        var rgb = OKLCH.toLinear(self)
        if !OKLCH.inGamut(rgb) {
            var low = 0.0
            var high = c
            for _ in 0..<12 {
                let mid = (low + high) / 2
                if OKLCH.inGamut(OKLCH.toLinear(OKLCH(l: l, c: mid, h: h))) { low = mid } else { high = mid }
            }
            rgb = OKLCH.toLinear(OKLCH(l: l, c: low, h: h))
        }
        return (min(1, max(0, rgb.0)), min(1, max(0, rgb.1)), min(1, max(0, rgb.2)))
    }

    var luminance: Double {
        let (r, g, b) = linear
        return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }

    var color: Color {
        let (r, g, b) = linear
        func gamma(_ v: Double) -> Double {
            v <= 0.0031308 ? 12.92 * v : 1.055 * pow(v, 1 / 2.4) - 0.055
        }
        return Color(.sRGB, red: gamma(r), green: gamma(g), blue: gamma(b))
    }

    private static func toLinear(_ t: OKLCH) -> (Double, Double, Double) {
        let angle = t.h * .pi / 180
        let a = t.c * cos(angle)
        let b = t.c * sin(angle)
        let l1 = t.l + 0.3963377774 * a + 0.2158037573 * b
        let m1 = t.l - 0.1055613458 * a - 0.0638541728 * b
        let s1 = t.l - 0.0894841775 * a - 1.291485548 * b
        let l3 = l1 * l1 * l1
        let m3 = m1 * m1 * m1
        let s3 = s1 * s1 * s1
        return (
            4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3,
            -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3,
            -0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3
        )
    }

    private static func inGamut(_ rgb: (Double, Double, Double)) -> Bool {
        [rgb.0, rgb.1, rgb.2].allSatisfy { $0 >= -0.0001 && $0 <= 1.0001 }
    }

    static func contrast(_ a: OKLCH, _ b: OKLCH) -> Double {
        let x = a.luminance
        let y = b.luminance
        return (max(x, y) + 0.05) / (min(x, y) + 0.05)
    }

    /// Nudges lightness until `value` has at least `ratio` contrast on `over`.
    static func ensure(_ value: OKLCH, over: OKLCH, ratio: Double) -> OKLCH {
        if contrast(value, over) >= ratio { return value }
        let direction: Double = value.l >= over.l ? 1 : -1
        for step in [direction, -direction] {
            var candidate = value
            for _ in 0..<60 {
                candidate.l = min(1, max(0, candidate.l + step * 0.02))
                if contrast(candidate, over) >= ratio { return candidate }
                if candidate.l == 0 || candidate.l == 1 { break }
            }
        }
        let dark = OKLCH(l: 0, c: 0, h: value.h)
        let light = OKLCH(l: 1, c: 0, h: value.h)
        return contrast(dark, over) >= contrast(light, over) ? dark : light
    }
}

private struct Palette {
    let head: OKLCH
    let eye: OKLCH
    let background: OKLCH

    private static let tones: [(Double, Double, Double)] = [
        (0.2, 0.86, 0.085), (0.36, 0.9, 0.028), (0.62, 0.73, 0.135),
        (0.8, 0.62, 0.165), (0.93, 0.87, 0.16), (1, 0.34, 0.035),
    ]

    init(hue: Double, tone: Double) {
        let pick = Palette.tones.first { tone < $0.0 } ?? Palette.tones[0]
        let ink = OKLCH(l: 0.145, c: 0, h: 0)
        var head = OKLCH.ensure(OKLCH(l: pick.1, c: pick.2, h: hue), over: ink, ratio: 1.5)
        let background = OKLCH(l: 0.965, c: 0.01, h: hue)
        var eye = head.l >= 0.5 ? OKLCH(l: 0.17, c: 0.02, h: hue) : OKLCH(l: 0.97, c: 0.012, h: hue)
        head = OKLCH.ensure(head, over: background, ratio: 1.25)
        eye = OKLCH.ensure(eye, over: head, ratio: 4.5)
        self.head = head
        self.eye = eye
        self.background = background
    }
}

#Preview {
    HStack(spacing: 12) {
        ForEach(["Mira Chen", "Jordan Vale", "Priya Shah", "Luis Ortega", "Rosa Meridian", "Teo"], id: \.self) {
            BlobAvatar(seed: $0)
        }
    }
    .padding()
}
