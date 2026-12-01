import SwiftUI

/// Who sent it, at a glance: a logo for a company or service, a photo when
/// the server has one, otherwise a Blobatar face. Same input, same look,
/// everywhere.
struct Avatar: View {
    var name: String
    var email: String = ""
    var image: String? = nil
    var size: CGFloat = 44

    private var imageURL: URL? {
        guard let image, let url = URL(string: image), url.scheme?.hasPrefix("http") == true else { return nil }
        return url
    }

    var body: some View {
        Group {
            if let asset = BrandMark.asset(for: email) {
                Image(asset)
                    .resizable()
                    .interpolation(.high)
                    .scaledToFill()
            } else if let imageURL {
                AsyncImage(url: imageURL, transaction: Transaction(animation: .easeOut(duration: 0.2))) { phase in
                    if let picture = phase.image {
                        picture.resizable().scaledToFill()
                    } else {
                        face
                    }
                }
            } else {
                face
            }
        }
        .frame(width: size, height: size)
        .clipShape(Circle())
        .accessibilityHidden(true)
    }

    private var face: some View {
        BlobAvatar(seed: name.isEmpty ? email : name, size: size)
    }
}

#Preview {
    HStack {
        Avatar(name: "Luke Shiels", email: "luke@x.io")
        Avatar(name: "Mira Chen", email: "mira@fieldnotes.co", image: "https://i.pravatar.cc/160?u=mira%40fieldnotes.co")
        Avatar(name: "GitHub", email: "noreply@github.com", size: 40)
        Avatar(name: "Redakt", email: "hello@redakt.dev", size: 28)
    }
    .padding()
}
