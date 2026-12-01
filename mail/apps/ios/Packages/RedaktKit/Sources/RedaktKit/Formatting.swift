import Foundation

/// Date and size formatting that matches `@redakt/core/format`, localized.
public enum RedaktFormat {
    /// Time today, otherwise "Sep 14". Used in list rows.
    public static func shortWhen(_ date: Date, now: Date = .now, calendar: Calendar = .current) -> String {
        if calendar.isDate(date, inSameDayAs: now) {
            return date.formatted(.dateTime.hour().minute())
        }
        return date.formatted(.dateTime.month(.abbreviated).day())
    }

    /// "Today", "Yesterday", "August 28", or "August 28, 2025" across years.
    public static func day(_ date: Date, now: Date = .now, calendar: Calendar = .current) -> String {
        let start = calendar.startOfDay(for: date)
        let today = calendar.startOfDay(for: now)
        let days = calendar.dateComponents([.day], from: start, to: today).day ?? 0
        if days == 0 { return "Today" }
        if days == 1 { return "Yesterday" }
        if calendar.component(.year, from: date) == calendar.component(.year, from: now) {
            return date.formatted(.dateTime.month(.wide).day())
        }
        return date.formatted(.dateTime.month(.wide).day().year())
    }

    /// "9:41 AM". Used in message cards.
    public static func time(_ date: Date) -> String {
        date.formatted(.dateTime.hour().minute())
    }

    /// "Sep 14, 9:41 AM".
    public static func when(_ date: Date) -> String {
        date.formatted(.dateTime.month(.abbreviated).day().hour().minute())
    }

    /// "9:41 AM" today, otherwise the date and time.
    public static func whenOrTime(_ date: Date, now: Date = .now, calendar: Calendar = .current) -> String {
        calendar.isDate(date, inSameDayAs: now) ? time(date) : when(date)
    }

    /// "512 B", "12 KB", "1.4 MB". Same thresholds as the web.
    public static func bytes(_ size: Int) -> String {
        if size < 1024 { return "\(size) B" }
        if size < 1024 * 1024 { return "\(Int((Double(size) / 1024).rounded())) KB" }
        return String(format: "%.1f MB", Double(size) / (1024 * 1024))
    }
}

/// How much air sits between two messages in a thread. Mirrors
/// `messageSpacing` in `@redakt/core/mail/message-grouping`.
public enum MessageSpacing: Sendable {
    case `default`, compact, separated

    public static let nearbySenderWindow: TimeInterval = 30 * 60

    public static func between(_ previous: Message?, _ current: Message, calendar: Calendar = .current) -> MessageSpacing {
        guard let previous else { return .default }
        let previousDate = previous.dateValue
        let currentDate = current.dateValue
        if !calendar.isDate(previousDate, inSameDayAs: currentDate) { return .separated }
        let previousSender = previous.from.email.trimmingCharacters(in: .whitespaces).lowercased()
        let currentSender = current.from.email.trimmingCharacters(in: .whitespaces).lowercased()
        if previousSender != currentSender { return .separated }
        return abs(currentDate.timeIntervalSince(previousDate)) <= nearbySenderWindow ? .compact : .default
    }
}

public enum MessageCopy {
    /// "to me", "to me and Mira Chen", "to Mira Chen and 2 others".
    public static func audience(of message: Message, userEmail: String) -> String? {
        let names = (message.to + (message.cc ?? [])).map { address in
            address.email == userEmail ? "me" : address.label
        }
        if names.isEmpty { return nil }
        if names.count <= 2 { return "to " + names.joined(separator: " and ") }
        return "to \(names[0]) and \(names.count - 1) others"
    }
}
