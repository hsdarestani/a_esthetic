// A+ Esthetic V3: reference-matched native SimplyBook-style calendar.
// Isolated from V2; retains existing authenticated Book read/write actions.
// Native UI owns no patient data, booking state or credentials.
import SwiftUI
import UIKit.UIGestureRecognizerSubclass

private struct StaffCalendarVerticalOffset: PreferenceKey {
    static var defaultValue: CGFloat = 0
    static func reduce(value: inout CGFloat, nextValue: () -> CGFloat) { value = nextValue() }
}

struct StaffSimplyBookV3: View {
    @ObservedObject var state: StaffScreenState
    let model: [String: Any]

    @State private var showNavigation = false
    @State private var showFilters = false
    @State private var showActions = false
    @State private var showViewModes = false
    @State private var verticalOffset: CGFloat = 0
    @StateObject private var calendarTouches = StaffCalendarTouches()
    @Namespace private var timelineVerticalSpace

    private let navy = Color(red: 32/255, green: 43/255, blue: 61/255)
    private let pink = Color(red: 249/255, green: 27/255, blue: 82/255)
    private let appointmentBlue = Color(red: 0.0/255, green: 125.0/255, blue: 166.0/255)
    private let amber = Color(red: 255/255, green: 190/255, blue: 103/255)
    private let blue = Color(red: 0/255, green: 153/255, blue: 200/255)
    private let rule = Color(red: 220/255, green: 226/255, blue: 234/255)
    private let rulerFill = Color(red: 246/255, green: 247/255, blue: 251/255)
    private let ink = Color(red: 42/255, green: 48/255, blue: 58/255)

    private let rulerWidth: CGFloat = 56
    private let hourHeight: CGFloat = 82
    private let referenceWeekColumnWidth: CGFloat = 165
    private var firstHour: Int { model["firstHour"] as? Int ?? 10 }
    private var lastHour: Int { model["lastHour"] as? Int ?? 20 }
    private var hourCount: Int { max(1,lastHour-firstHour) }
    private var firstMinute: Int { firstHour*60 }
    private func navigate(_ action: String, forward: Bool) {
        var transaction = Transaction(animation: nil)
        transaction.disablesAnimations = true
        withTransaction(transaction) { fire(action) }
    }
    private func navigateTo(_ day: String) {
        navigate("date:"+day, forward: day >= selectedDate)
    }
    private var weekSwipe: some Gesture {
        DragGesture(minimumDistance: 24, coordinateSpace: .global)
            .onEnded { drag in
                let dx = drag.translation.width
                let predicted = drag.predictedEndTranslation.width
                guard (abs(dx)>65 || (abs(dx)>28 && abs(predicted)>110)), abs(dx)>abs(drag.translation.height)*1.8 else {
                    return
                }
                let forward=dx < 0
                navigate(forward ? "week-next" : "week-prev", forward: forward)
            }
    }

    private var mode: String { model["mode"] as? String ?? "day" }
    private var selectedDate: String { model["date"] as? String ?? "" }
    private var week: [String] { model["week"] as? [String] ?? [] }
    private var columns: [[String: Any]] { model["columns"] as? [[String: Any]] ?? [] }
    private var events: [[String: Any]] { model["events"] as? [[String: Any]] ?? [] }
    private var bands: [[String: Any]] { model["bands"] as? [[String: Any]] ?? [] }
    private var providers: [[String: Any]] { model["providers"] as? [[String: Any]] ?? [] }
    private var services: [[String: Any]] { model["services"] as? [[String: Any]] ?? [] }
    private var selectedProvider: String { model["provider"] as? String ?? "all" }
    private var selectedService: String { model["service"] as? String ?? "all" }
    private var english: Bool { model["language"] as? String == "en" }

    private func t(_ de: String, _ en: String) -> String { english ? en : de }
    private func text(_ row: [String: Any], _ key: String) -> String { row[key] as? String ?? "" }
    private func number(_ row: [String: Any], _ key: String) -> Int {
        if let n = row[key] as? NSNumber { return n.intValue }
        return row[key] as? Int ?? 0
    }
    private func fire(_ action: String) { state.send?(action, [:]) }

    private func formatDate(_ raw: String, _ pattern: String) -> String {
        let input = DateFormatter()
        input.locale = Locale(identifier: "en_US_POSIX")
        input.timeZone = TimeZone(identifier: "Europe/Berlin")
        input.dateFormat = "yyyy-MM-dd"
        guard let date = input.date(from: raw) else { return raw }
        let output = DateFormatter()
        output.locale = Locale(identifier: "de_DE")
        output.timeZone = input.timeZone
        output.dateFormat = pattern
        return output.string(from: date)
    }
    private var monthTitle: String { formatDate(selectedDate, "LLLL yyyy") }
    private var modeName: String {
        switch mode {
        case "week": return t("Woche", "Week")
        case "provider": return t("Behandler", "Provider")
        case "service": return t("Behandlung", "Service")
        default: return t("Tagesansicht", "Day view")
        }
    }

    var body: some View {
        GeometryReader { geometry in
            VStack(spacing: 0) {
                topBar
                dateNavigator
                dateStrip
                    .transaction { $0.animation = nil; $0.disablesAnimations = true }
                Rectangle().fill(rule).frame(height: 0.6)
                // Keep the scroll view identity across day changes. The model
                // replaces the date and events atomically, never cross-fades two days.
                if mode == "day" {
                    dayTimeline(availableWidth: geometry.size.width)
                } else {
                    timeline(availableWidth: geometry.size.width)
                }
                actionFooter
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(.white)
            .overlay(alignment: .bottomTrailing) {
                if showActions {
                    Color.black.opacity(0.24).ignoresSafeArea().onTapGesture { showActions=false }
                    VStack(alignment:.leading,spacing:0) {
                        HStack { Text(t("Hinzufügen","Add")).font(.headline); Spacer(); Button { showActions=false } label: { Image(systemName:"xmark").frame(width:44,height:44) } }
                            .foregroundColor(.white).padding(.leading,16).background(navy)
                        createAction("calendar.badge.plus",t("Termin buchen","Add booking"),t("Neue Buchung erstellen","Create a booking"),pink,"new-appointment")
                        Divider()
                        createAction("note.text",t("Notiz / Sperrzeit","Note / block"),t("Kalenderzeit reservieren","Reserve calendar time"),blue,"new-block")
                        Divider()
                        createAction("clock",t("Arbeitszeiten","Working hours"),t("Verfügbarkeit bearbeiten","Edit availability"),navy,"availability")
                    }.background(Color.white).clipShape(RoundedRectangle(cornerRadius:16)).shadow(color:.black.opacity(0.18),radius:15,y:6)
                        .frame(maxWidth:360).padding(16).transition(.move(edge:.bottom).combined(with:.opacity))
                }
            }
            .confirmationDialog(t("Kalenderansicht", "Calendar view"), isPresented: $showViewModes, titleVisibility: .visible) {
                Button(t("Tagesansicht", "Day view")) { fire("cal-mode:day") }
                Button(t("Woche", "Week")) { fire("cal-mode:week") }
                Button(t("Behandler", "Provider")) { fire("cal-mode:provider") }
                Button(t("Behandlung", "Service")) { fire("cal-mode:service") }
                Button(t("Abbrechen", "Cancel"), role: .cancel) { }
            }
            .sheet(isPresented: $showFilters) { filterSheet }
            .sheet(isPresented: $showNavigation) { navigationSheet }
            .preferredColorScheme(.light)
        }
    }

    private var actionFooter: some View {
        HStack {
            Spacer()
            Button { showActions = true } label: {
                Image(systemName: "plus")
                    .font(.system(size: 25, weight: .medium))
                    .foregroundStyle(.white)
                    .frame(width: 48, height: 48)
                    .background(blue, in: Circle())
            }
            .accessibilityLabel(t("Neuen Termin erstellen", "New booking"))
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 5)
        .background(.white)
        .overlay(alignment: .top) { Rectangle().fill(rule).frame(height: 1) }
    }

    private func createAction(_ icon: String,_ title: String,_ detail: String,_ color: Color,_ id: String) -> some View {
        Button { showActions=false; fire(id) } label: {
            HStack(spacing:14) {
                Image(systemName:icon).font(.system(size:20,weight:.medium)).foregroundColor(.white).frame(width:42,height:42).background(color,in:RoundedRectangle(cornerRadius:10))
                VStack(alignment:.leading,spacing:4) { StaffWordText(title).font(.system(size:16,weight:.semibold)).foregroundColor(ink); StaffWordText(detail).font(.caption).foregroundColor(.gray) }
                Spacer(); Image(systemName:"chevron.right").font(.caption.weight(.semibold)).foregroundColor(.gray)
            }.padding(14).contentShape(Rectangle())
        }.buttonStyle(.plain)
    }

    private var topBar: some View {
        HStack(spacing: 0) {
            Button { showNavigation = true } label: {
                Image(systemName: "line.3.horizontal")
                    .font(.system(size: 18, weight: .medium))
                    .frame(width: 44, height: 48)
            }
            .accessibilityLabel(t("Navigation öffnen", "Open navigation"))
            Text(t("Kalender","Calendar")+" (\(modeName))")
                .font(.system(size: 15, weight: .semibold))
                .lineLimit(1)
                .padding(.leading, 5)
            Spacer(minLength: 0)
            Button { showViewModes = true } label: {
                Image(systemName: "calendar")
                    .font(.system(size: 19, weight: .regular))
                    .frame(width: 44, height: 48)
            }
            .accessibilityLabel(t("Kalenderansicht ändern", "Change calendar view"))
            Button { showFilters = true } label: {
                Image(systemName: "line.3.horizontal.decrease")
                    .font(.system(size: 19))
                    .rotationEffect(.degrees(180))
                    .frame(width: 44, height: 48)
            }
            .accessibilityLabel(t("Filter öffnen", "Open filters"))
        }
        .foregroundStyle(.white)
        .background(navy)
    }

    private var dateNavigator: some View {
        HStack(spacing: 0) {
            Button { navigate(mode == "day" ? "day-prev" : "week-prev",forward:false) } label: {
                Image(systemName: "chevron.left")
                    .font(.system(size: 17, weight: .medium))
                    .frame(width: 56, height: 53)
            }
            Spacer(minLength: 0)
            Text(monthTitle)
                .font(.system(size: 15, weight: .regular))
                .foregroundStyle(ink)
                .accessibilityAddTraits(.isHeader)
            Spacer(minLength: 0)
            Button { navigate(mode == "day" ? "day-next" : "week-next",forward:true) } label: {
                Image(systemName: "chevron.right")
                    .font(.system(size: 17, weight: .medium))
                    .frame(width: 56, height: 53)
            }
        }
        .foregroundStyle(ink)
        .background(.white)
    }

    private var dateStrip: some View {
        HStack(spacing: 0) {
            ForEach(week, id: \.self) { day in
                let active = mode == "week" || day == selectedDate
                Button {
                    if day != selectedDate { navigateTo(day) }
                } label: {
                    VStack(spacing: 5) {
                        Text(formatDate(day, "EE"))
                            .font(.system(size: 12, weight: .regular))
                            .foregroundStyle(ink.opacity(0.85))
                        Text(formatDate(day, "dd"))
                            .font(.system(size: 12, weight: active ? .medium : .regular))
                            .foregroundStyle(active ? .white : ink.opacity(0.82))
                            .frame(maxWidth: .infinity)
                            .frame(height: 32)
                            .background(active ? pink : Color.clear,
                                        in: mode == "week" ? AnyShape(Capsule()) : AnyShape(Circle()))
                    }
                    .frame(maxWidth: .infinity)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel(formatDate(day, "EEEE dd MMMM yyyy"))
                .accessibilityAddTraits(day == selectedDate ? [.isSelected] : [])
            }
        }
        .padding(.horizontal, 10)
        .padding(.bottom, 6)
        .background(.white)
        .simultaneousGesture(weekSwipe)
    }

    // Daily view has exactly one native vertical scroll owner. The ruler and
    // events are physical siblings in its content, so they cannot drift during
    // scrolling, deceleration or bounce, and no preference callback is needed.
    private func dayTimeline(availableWidth: CGFloat) -> some View {
        let width = max(1, availableWidth - rulerWidth)
        return VStack(spacing: 0) {
            HStack(spacing: 0) {
                rulerFill.frame(width: rulerWidth, height: 39)
                Text(formatDate(selectedDate, "EEEE, dd.MM.yyyy"))
                    .font(.system(size: 12, weight: .medium))
                    .foregroundStyle(ink)
                    .frame(width: width, height: 39)
                    .accessibilityIdentifier("calendar-day-heading")
            }
            .background(.white)
            Rectangle().fill(rule).frame(height: 0.6)
            ScrollView(.vertical, showsIndicators: true) {
                HStack(alignment: .top, spacing: 0) {
                    hourRuler
                        .contentShape(Rectangle())
                    if let column = columns.first {
                        gridColumn(index: 0, column: column, width: width)
                            .background(StaffCalendarTouchRegion(router: calendarTouches, swipe: { forward in
                                navigate(forward ? "day-next" : "day-prev", forward: forward)
                            }).allowsHitTesting(false))
                    } else {
                        Color.white.frame(width: width, height: hourHeight * CGFloat(hourCount))
                    }
                }
                .frame(height: hourHeight * CGFloat(hourCount), alignment: .top)
                .transaction { $0.animation = nil; $0.disablesAnimations = true }
            }
            .accessibilityIdentifier("calendar-day-scroll")
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .background(.white)
    }

    private func timeline(availableWidth: CGFloat) -> some View {
        let width: CGFloat = mode == "day"
            ? max(200, availableWidth - rulerWidth)
            : referenceWeekColumnWidth
        // The left ruler is a sibling, not a child, of the horizontal viewport.
        // Only vertical movement is synchronized with the right-hand grid.
        return HStack(alignment: .top, spacing: 0) {
            VStack(spacing: 0) {
                Color.white.frame(height: 39)
                Rectangle().fill(rule).frame(height: 0.6)
                GeometryReader { _ in
                    hourRuler.offset(y: verticalOffset)
                }
                .clipped()
            }
            .frame(width: rulerWidth)
            .background(rulerFill)
            .zIndex(1)
            ScrollView(.horizontal, showsIndicators: false) {
                VStack(spacing: 0) {
                    HStack(spacing: 0) {
                    ForEach(Array(columns.enumerated()), id: \.offset) { index, col in
                        Text(columnHeading(col))
                            .font(.system(size: 12, weight: .medium))
                            .foregroundStyle(ink)
                            .frame(width: width, height: 39)
                            .overlay(alignment: .leading) { Rectangle().fill(rule).frame(width: 0.6) }
                            .accessibilityIdentifier("calendar-column-\(index)")
                    }
                    }
                    .background(.white)
                    Rectangle().fill(rule).frame(height: 0.6)
                    ScrollView(.vertical, showsIndicators: false) {
                        HStack(alignment: .top, spacing: 0) {
                            ForEach(Array(columns.enumerated()), id: \.offset) { index, column in
                                gridColumn(index: index, column: column, width: width)
                            }
                        }
                        .frame(height: hourHeight * CGFloat(hourCount), alignment: .top)
                        .background {
                            GeometryReader { proxy in
                                Color.clear.preference(key: StaffCalendarVerticalOffset.self,
                                                       value: proxy.frame(in: .named(timelineVerticalSpace)).minY)
                            }
                        }
                    }
                    .coordinateSpace(name: timelineVerticalSpace)
                }
            }
            .clipped()
        }
        .onPreferenceChange(StaffCalendarVerticalOffset.self) { offset in
            var transaction = Transaction()
            transaction.disablesAnimations = true
            withTransaction(transaction) { verticalOffset = offset }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .background(.white)
    }

    private func columnHeading(_ column: [String: Any]) -> String {
        if mode == "week" {
            return formatDate(text(column, "date"), "EEE dd.MM")
        }
        if mode == "day" {
            return formatDate(selectedDate, "EEEE, dd.MM.yyyy")
        }
        return text(column, "title")
    }

    private var hourRuler: some View {
        VStack(spacing: 0) {
            ForEach(firstHour..<lastHour, id: \.self) { hour in
                Text(String(format: "%02d:00", hour))
                    .font(.system(size: 11, weight: .medium))
                    .foregroundStyle(ink.opacity(0.83))
                    .frame(width: rulerWidth - 6, height: hourHeight, alignment: .topTrailing)
                    .padding(.trailing, 5)
                    .id("ruler-\(String(format: "%02d", hour))")
                    .accessibilityIdentifier("calendar-ruler-time-\(hour)")
            }
        }
        .frame(width: rulerWidth)
        .background(rulerFill)
    }

    private func gridColumn(index: Int, column: [String: Any], width: CGFloat) -> some View {
        ZStack(alignment: .topLeading) {
            Color.white
            ForEach(Array(bands.filter { number($0,"column") == index }.enumerated()), id: \.offset) { _, band in
                Rectangle().fill(Color(red: 1, green: 0.98, blue: 0.92))
                    .frame(height: CGFloat(max(0, number(band,"upper") - number(band,"lower"))) * hourHeight / 60)
                    .offset(y: CGFloat(number(band,"lower")-firstMinute) * hourHeight / 60)
                    .allowsHitTesting(false)
            }
            // Draw grid above availability bands so working hours never erase
            // the 15-minute subdivisions.
            ForEach(0..<(hourCount*4), id: \.self) { quarter in
                Rectangle().fill(quarter % 4 == 0 ? ink.opacity(0.22) : ink.opacity(0.10))
                    .frame(height: quarter % 4 == 0 ? 0.9 : 0.5)
                    .offset(y: CGFloat(quarter) * hourHeight / 4)
                    .allowsHitTesting(false)
            }
            ForEach(0..<(hourCount*4), id: \.self) { slot in
                let slotTime = String(format: "%02d:%02d", firstHour+slot/4, (slot%4)*15)
                Color.clear.frame(width: width, height: hourHeight / 4)
                    .modifier(StaffCalendarTap(router: calendarTouches, priority: 0,
                                               label: t("Zeit", "Time") + " " + slotTime,
                                               identifier: "calendar-slot-\(index)-\(slotTime)") {
                        let staff = mode == "provider" ? text(column, "ref") : selectedProvider
                        fire("slot:" + text(column, "date") + ":" + slotTime + ":" + staff)
                    })
                    .offset(y: CGFloat(slot) * hourHeight / 4)
            }
            ForEach(Array(events.filter { number($0,"column") == index }.enumerated()), id: \.offset) { order, event in
                appointmentBlock(event, columnWidth: width, priority: order + 1)
            }
            Rectangle().fill(rule).frame(width: 0.6)
                .frame(maxWidth: .infinity, alignment: .leading)
                .allowsHitTesting(false)
        }
        .frame(width: width, height: hourHeight * CGFloat(hourCount))
        .clipped()
    }

    private func appointmentBlock(_ event: [String: Any], columnWidth: CGFloat, priority: Int) -> some View {
        let start = number(event,"lower")
        let finish = number(event,"upper")
        let laneCount = max(number(event,"lanes"),1)
        let lane = number(event,"lane")
        let width = columnWidth / CGFloat(laneCount)
        let inset: CGFloat = min(3, width / 4)
        let height = max(1, CGFloat(max(1,finish-start)) * hourHeight / 60)
        let kind = text(event,"kind")
        let isBuffer = kind == "buffer"
        let isNote = kind == "note"
        let isAppointment = kind == "appointment"
        let title = text(event,"title")
        let detail = text(event,"detail")
        let duration = text(event,"duration")
        let name = isAppointment && !detail.isEmpty ? title+" / "+detail : title
        let displayTitle = isAppointment && !duration.isEmpty ? duration+" · "+name : name
        let multiDay = event["multiDay"] as? Bool ?? false
        let marker = text(event,"continuationLabel")
        let before = event["continuesBefore"] as? Bool ?? false
        let after = event["continuesAfter"] as? Bool ?? false
        let time = multiDay ? text(event,"intervalLabel") : text(event,"start") + " – " + text(event,"end")
        let compactTitle = (before ? "↑ " : "") + displayTitle + (after ? " ↓" : "")
        let id = text(event, "id")
        return VStack(alignment: isAppointment ? .leading : .center, spacing: 2) {
                if isBuffer && height >= 10 {
                    Text(title+" · "+time)
                        .font(.system(size: 10, weight: .semibold)).lineLimit(1).minimumScaleFactor(0.8)
                } else if height >= 14 {
                    Text(compactTitle)
                        .font(.system(size: 11, weight: .semibold))
                        .lineLimit(height >= 39 ? 2 : 1)
                        .truncationMode(.tail)
                }
                if !isBuffer && height >= 55 {
                    if !marker.isEmpty {
                        Text(marker).font(.system(size: 10, weight: .semibold)).lineLimit(1)
                    }
                    if multiDay {
                        Text(text(event,"startLabel"))
                            .font(.system(size: 10)).lineLimit(2)
                        Text(text(event,"endLabel"))
                            .font(.system(size: 10)).lineLimit(2)
                    } else {
                        Text(time)
                            .font(.system(size: 10, weight: .regular))
                            .lineLimit(1)
                            .minimumScaleFactor(0.8)
                    }
                }
                Spacer(minLength: 0)
            }
            .foregroundStyle(isAppointment ? Color.white : ink)
            .padding(.horizontal, 4)
            .padding(.top, isBuffer ? 0 : 2)
            .frame(width: max(1,width-2*inset), height: height, alignment: .topLeading)
            .background(isAppointment ? appointmentBlue : isBuffer ? Color(red: 1, green: 158.0/255, blue: 72.0/255) : isNote ? Color(red: 1, green: 244.0/255, blue: 172.0/255) : kind == "block" ? Color(red: 227.0/255, green: 171.0/255, blue: 91.0/255) : amber)
            .clipShape(RoundedRectangle(cornerRadius: 3))
            .overlay(RoundedRectangle(cornerRadius: 3).stroke(.white.opacity(0.65), lineWidth: 0.6))
            .overlay(alignment: .bottomTrailing) {
                if after && height >= 14 {
                    Text("↓").font(.system(size: 10, weight: .bold))
                        .foregroundStyle(isAppointment ? Color.white : ink)
                        .padding(3).allowsHitTesting(false)
                }
            }
            .clipped()
        .modifier(StaffCalendarTap(router: calendarTouches, priority: priority,
                                   label: displayTitle + " " + time + " " + marker, identifier: "calendar-event-" + id) {
            if !id.isEmpty { fire(event["action"] as? String ?? id) }
        })
        .offset(x: CGFloat(lane) * width + inset, y: CGFloat(start-firstMinute) * hourHeight / 60)
    }

    private var filterSheet: some View {
        NavigationView {
            List {
                Section(t("Behandler", "Provider")) {
                    Button(t("Alle", "All")) { showFilters=false;fire("cal-provider:all") }
                    ForEach(Array(providers.enumerated()), id: \.offset) { _, item in
                        Button(text(item,"label")) {
                            showFilters=false
                            fire("cal-provider:"+text(item,"id"))
                        }
                    }
                }
                Section(t("Behandlung", "Service")) {
                    Button(t("Alle", "All")) { showFilters=false;fire("cal-service:all") }
                    ForEach(Array(services.enumerated()), id: \.offset) { _, item in
                        Button(text(item,"label")) {
                            showFilters=false
                            fire("cal-service:"+text(item,"id"))
                        }
                    }
                }
                Section {
                    Button(t("Zum heutigen Tag", "Today")) {
                        showFilters=false
                        fire("cal-today")
                    }
                    Button(t("Arbeitszeiten", "Availability")) {
                        showFilters=false
                        fire("availability")
                    }
                }
            }
            .navigationTitle(t("Filter", "Filter"))
            .navigationBarItems(trailing: Button(t("Fertig", "Done")) { showFilters=false })
        }

    }

    private var navigationSheet: some View {
        NavigationView {
            List {
                Button(t("Übersicht", "Home")) { showNavigation=false;fire("home") }
                Button(t("Kalender", "Calendar")) { showNavigation=false;fire("calendar") }
                Button(t("Patienten", "Patients")) { showNavigation=false;fire("patients") }
                Button(t("Einstellungen", "Settings")) { showNavigation=false;fire("settings") }
            }
            .navigationTitle("A+ ESTHETIC")
            .navigationBarItems(trailing: Button(t("Schließen", "Close")) { showNavigation=false })
        }

    }
}

private struct StaffCalendarTap: ViewModifier {
    let router: StaffCalendarTouches
    let priority: Int
    let label: String
    let identifier: String
    let action: () -> Void

    func body(content: Content) -> some View {
        content.background(StaffCalendarTouchRegion(router: router, priority: priority,
                                                   tap: action).allowsHitTesting(false))
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(label)
            .accessibilityIdentifier(identifier)
            .accessibilityAddTraits(.isButton)
            .accessibilityAction { action() }
    }
}

// These markers provide live geometry without taking touches away from the
// scroll view. One native tap recognizer covers the entire visible timeline.
private struct StaffCalendarTouchRegion: UIViewRepresentable {
    let router: StaffCalendarTouches
    var priority = 0
    var tap: (() -> Void)? = nil
    var swipe: ((Bool) -> Void)? = nil

    func makeUIView(context: Context) -> Region {
        let region = Region()
        region.isUserInteractionEnabled = false
        region.isAccessibilityElement = false
        return region
    }

    func updateUIView(_ region: Region, context: Context) {
        region.router = router
        region.priority = priority
        region.tap = tap
        region.swipe = swipe
        region.register()
    }

    final class Region: UIView {
        weak var router: StaffCalendarTouches?
        var priority = 0
        var tap: (() -> Void)?
        var swipe: ((Bool) -> Void)?

        override func didMoveToWindow() {
            super.didMoveToWindow()
            register()
        }

        func register() {
            guard window != nil else { return }
            var ancestor = superview
            while let view = ancestor {
                if let scroll = view as? UIScrollView {
                    router?.register(self, in: scroll)
                    return
                }
                ancestor = view.superview
            }
        }
    }
}

private final class StaffCalendarTouches: NSObject, ObservableObject, UIGestureRecognizerDelegate {
    private weak var scroll: UIScrollView?
    private let regions = NSHashTable<StaffCalendarTouchRegion.Region>.weakObjects()
    private weak var swipeRegion: StaffCalendarTouchRegion.Region?
    private lazy var tap = StaffCalendarTapRecognizer(target: self, action: #selector(tapped))
    private lazy var pan = UIPanGestureRecognizer(target: self, action: #selector(panned))

    func register(_ region: StaffCalendarTouchRegion.Region, in owner: UIScrollView) {
        if scroll !== owner {
            scroll?.removeGestureRecognizer(tap)
            scroll?.removeGestureRecognizer(pan)
            scroll = owner
            tap.cancelsTouchesInView = false
            tap.delaysTouchesBegan = false
            tap.delaysTouchesEnded = false
            owner.addGestureRecognizer(tap)
        }
        if region.swipe != nil, pan.view !== owner {
            // Grouped views use their own native horizontal ScrollView.
            pan.maximumNumberOfTouches = 1
            pan.delegate = self
            owner.addGestureRecognizer(pan)
            owner.panGestureRecognizer.require(toFail: pan)
        }
        regions.add(region)
    }

    @objc private func tapped(_ gesture: StaffCalendarTapRecognizer) {
        guard let scroll, let start = gesture.startLocation else { return }
        let target = regions.allObjects.filter { region in
            region.tap != nil && region.isDescendant(of: scroll)
                && region.bounds.contains(region.convert(start, from: nil))
                && region.bounds.contains(gesture.location(in: region))
        }.max { $0.priority < $1.priority }
        target?.tap?()
    }

    func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldReceive touch: UITouch) -> Bool {
        guard let scroll else { return false }
        swipeRegion = regions.allObjects.first { region in
            region.swipe != nil && region.isDescendant(of: scroll)
                && region.bounds.contains(touch.location(in: region))
        }
        return swipeRegion != nil
    }

    func gestureRecognizerShouldBegin(_ gestureRecognizer: UIGestureRecognizer) -> Bool {
        let velocity = pan.velocity(in: scroll)
        return abs(velocity.x) > abs(velocity.y) * 1.8
    }

    @objc private func panned(_ gesture: UIPanGestureRecognizer) {
        guard gesture.state == .ended else { return }
        let delta = gesture.translation(in: scroll)
        let projectedX = delta.x + gesture.velocity(in: scroll).x * 0.15
        guard (abs(delta.x) > 65 || (abs(delta.x) > 28 && abs(projectedX) > 110)),
              abs(delta.x) > abs(delta.y) * 1.8 else { return }
        swipeRegion?.swipe?(delta.x < 0)
    }
}

// This discrete recognizer observes motion without delaying the scroll view.
// Measure in window coordinates so a moving or bouncing grid cannot mask motion.
private final class StaffCalendarTapRecognizer: UIGestureRecognizer {
    private let slopSquared: CGFloat = 8 * 8
    private let maximumDuration: TimeInterval = 0.4
    private var start: (location: CGPoint, timestamp: TimeInterval)?
    private var initialOffset: CGPoint?
    var startLocation: CGPoint? { start?.location }

    override func reset() {
        super.reset()
        start = nil
        initialOffset = nil
    }

    override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent) {
        guard start == nil, touches.count == 1, let touch = touches.first else {
            state = .failed
            return
        }
        start = (touch.location(in: nil), touch.timestamp)
        initialOffset = (view as? UIScrollView)?.contentOffset
    }

    override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent) {
        guard let touch = touches.first else { return }
        if (event.coalescedTouches(for: touch) ?? [touch]).contains(where: { !isTapSample($0) })
            || !isTapSample(touch) {
            state = .failed
        }
    }

    override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent) {
        guard let touch = touches.first, isTapSample(touch),
              initialOffset == (view as? UIScrollView)?.contentOffset else {
            state = .failed
            return
        }
        state = .recognized
    }

    override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent) {
        state = .failed
    }

    private func isTapSample(_ touch: UITouch) -> Bool {
        guard let start else { return false }
        let point = touch.location(in: nil)
        let dx = point.x - start.location.x
        let dy = point.y - start.location.y
        return dx * dx + dy * dy < slopSquared
            && touch.timestamp - start.timestamp < maximumDuration
    }
}

// A shape-eraser avoids view-type ambiguity between Capsule and Circle.
private struct AnyShape: Shape {
    private let draw: (CGRect) -> Path
    init<S: Shape>(_ shape: S) { draw = { rect in shape.path(in: rect) } }
    func path(in rect: CGRect) -> Path { draw(rect) }
}
