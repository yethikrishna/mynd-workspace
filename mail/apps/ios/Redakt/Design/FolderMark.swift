import RedaktKit
import SwiftUI

/// The web's folder silhouette: a tabbed back sheet, an overlapping front
/// sheet, and an optional badge. Tone comes from the collection's color or a
/// hash of its id, exactly as `folderToneForSeed` does.
struct FolderMark: View {
    var seed: String
    var color: String?
    var icon: String?
    var width: CGFloat = 20
    @Environment(\.colorScheme) private var scheme

    private var height: CGFloat { width * 17 / 20 }

    private var tone: Color {
        if let custom = Color(hex: color) { return custom }
        guard !seed.isEmpty else { return Theme.Folder.neutral }
        var hash: UInt32 = 0
        for scalar in seed.utf16 {
            hash = hash &* 31 &+ UInt32(scalar)
        }
        switch hash % 5 {
        case 0: return Theme.Folder.rose
        case 1: return Theme.Folder.amber
        case 2: return Theme.Folder.green
        case 3: return Theme.Folder.blue
        default: return Theme.Folder.violet
        }
    }

    var body: some View {
        let surface = Theme.surface
        ZStack(alignment: .bottom) {
            FolderBackShape()
                .fill(
                    LinearGradient(
                        colors: [tone.mix(with: .white, by: 0.28), tone.mix(with: surface, by: 0.36)],
                        startPoint: .top,
                        endPoint: .bottom
                    )
                )
                .opacity(0.72)
                .frame(width: width, height: height)
            RoundedRectangle(cornerRadius: width * 0.0875, style: .continuous)
                .fill(
                    LinearGradient(
                        colors: [tone.mix(with: .white, by: 0.42), tone.mix(with: surface, by: 0.16)],
                        startPoint: .top,
                        endPoint: .bottom
                    )
                )
                .frame(width: width * 0.95, height: height * 0.76)
                .overlay {
                    // Centered on the front sheet, the part that reads as the folder.
                    if let icon {
                        Glyph(Icon.collectionBadge(icon), size: width * 0.42)
                            .foregroundStyle(tone.mix(with: Theme.text, by: 0.42))
                    }
                }
        }
        .frame(width: width, height: height)
        .accessibilityHidden(true)
    }
}

/// The back sheet from the 160x120 SVG, scaled to the frame.
struct FolderBackShape: Shape {
    func path(in rect: CGRect) -> Path {
        let sx = rect.width / 160
        let sy = rect.height / 120
        func p(_ x: CGFloat, _ y: CGFloat) -> CGPoint {
            CGPoint(x: rect.minX + x * sx, y: rect.minY + y * sy)
        }
        var path = Path()
        path.move(to: p(6, 12))
        path.addCurve(to: p(16, 2), control1: p(6, 6.477), control2: p(10.477, 2))
        path.addLine(to: p(56, 2))
        path.addCurve(to: p(62, 6), control1: p(58.5, 2), control2: p(60.5, 3.5))
        path.addLine(to: p(66, 12))
        path.addCurve(to: p(72, 16), control1: p(67.5, 14.5), control2: p(69.5, 16))
        path.addLine(to: p(144, 16))
        path.addCurve(to: p(154, 26), control1: p(149.523, 16), control2: p(154, 20.477))
        path.addLine(to: p(154, 108))
        path.addCurve(to: p(144, 118), control1: p(154, 113.523), control2: p(149.523, 118))
        path.addLine(to: p(16, 118))
        path.addCurve(to: p(6, 108), control1: p(10.477, 118), control2: p(6, 113.523))
        path.closeSubpath()
        return path
    }
}

#Preview {
    HStack(spacing: 16) {
        FolderMark(seed: "receipts", icon: "star")
        FolderMark(seed: "travel", color: "#6595cf", icon: "globe", width: 32)
        FolderMark(seed: "", width: 16)
    }
    .padding()
}
