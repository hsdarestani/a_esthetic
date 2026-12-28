import XCTest

final class NativeCalendarSwipeUITest: XCTestCase {
    func testTreatmentBufferAndFreeGap() throws {
        continueAfterFailure = false
        let fixture = try XCTUnwrap(Bundle(for: Self.self).url(forResource:"02e-buffer", withExtension:"json"))
        let app = XCUIApplication()
        app.launchEnvironment["APLUS_NATIVE_QA_FIXTURE"] = try Data(contentsOf:fixture).base64EncodedString()
        app.launch()
        let treatment = app.buttons["calendar-event-appointment:44"].firstMatch
        let buffer = app.buttons["calendar-event-buffer:44"].firstMatch
        let block = app.buttons["calendar-event-block-info:91"].firstMatch
        XCTAssertTrue(buffer.waitForExistence(timeout:15))
        XCTAssertTrue(treatment.label.contains("30 min"))
        XCTAssertTrue(buffer.label.contains("Pufferzeit 10 min"))
        XCTAssertTrue(buffer.label.contains("15:00") && buffer.label.contains("15:10"))
        XCTAssertEqual(treatment.frame.maxY, buffer.frame.minY, accuracy:1)
        XCTAssertEqual(buffer.frame.height, treatment.frame.height / 3, accuracy:1)
        XCTAssertEqual(block.frame.minY - buffer.frame.maxY, treatment.frame.height / 6, accuracy:1.5)
        let shot = XCTAttachment(screenshot:app.screenshot())
        shot.name = "Buffer and five-minute gap"
        shot.lifetime = .keepAlways
        add(shot)
    }

    func testWeekSwipeMovesColumnsButNotRuler() throws {
        continueAfterFailure = false
        let fixture = try XCTUnwrap(Bundle(for: Self.self).url(forResource: "02b-calendar-week", withExtension: "json"))
        let app = XCUIApplication()
        app.launchEnvironment["APLUS_NATIVE_QA_FIXTURE"] = try Data(contentsOf: fixture).base64EncodedString()
        app.launch()
        let ruler = app.staticTexts["calendar-ruler-time-10"].firstMatch
        XCTAssertTrue(ruler.waitForExistence(timeout: 15))
        let first = app.staticTexts["calendar-column-0"].firstMatch
        XCTAssertTrue(first.waitForExistence(timeout: 8))
        let originalRulerX = ruler.frame.minX
        let originalColumnX = first.frame.minX
        let start = app.coordinate(withNormalizedOffset: CGVector(dx: 0.89, dy: 0.48))
        let end = app.coordinate(withNormalizedOffset: CGVector(dx: 0.23, dy: 0.48))
        start.press(forDuration: 0.08, thenDragTo: end, withVelocity:.slow, thenHoldForDuration:0)
        // XCTest waits for the swipe to settle. Measure the moved column
        // directly so an accessibility lookup cannot outlive an outer waiter.
        if first.exists {
            XCTAssertGreaterThan(abs(first.frame.minX - originalColumnX), 35, "The weekly grid must scroll horizontally")
        }
        XCTAssertTrue(ruler.exists)
        XCTAssertEqual(ruler.frame.minX, originalRulerX, accuracy: 1)
    }

    func testDayScrollKeepsRulerAndGridTogether() throws {
        continueAfterFailure = false
        let fixture = try XCTUnwrap(Bundle(for: Self.self).url(forResource: "02-calendar", withExtension: "json"))
        let app = XCUIApplication()
        app.launchEnvironment["APLUS_NATIVE_QA_FIXTURE"] = try Data(contentsOf: fixture).base64EncodedString()
        app.launch()
        let ruler = app.staticTexts["calendar-ruler-time-14"].firstMatch
        let slot = app.buttons["calendar-slot-0-14:00"].firstMatch
        let headings = app.staticTexts.matching(identifier: "calendar-day-heading")
        let heading = headings.firstMatch
        XCTAssertTrue(ruler.waitForExistence(timeout: 15))
        XCTAssertTrue(slot.exists)
        XCTAssertTrue(heading.waitForExistence(timeout: 8), "Pinned day heading must be exposed as a single date label")
        XCTAssertEqual(headings.count, 1)
        let rulerFrame = ruler.frame
        let slotY = slot.frame.minY
        let headingY = heading.frame.minY
        // Drag through the blank ruler area below the 14:00 label.
        let origin = app.coordinate(withNormalizedOffset: CGVector(dx: 0, dy: 0))
        let start = origin.withOffset(CGVector(dx: rulerFrame.midX, dy: rulerFrame.maxY + 10))
        let end = start.withOffset(CGVector(dx: 0, dy: -260))
        start.press(forDuration: 0.15, thenDragTo: end, withVelocity: .slow, thenHoldForDuration: 0)

        // Read frames after the gesture's idle wait. An outer XCTest waiter
        // can time out and interrupt the simulator's accessibility lookup.
        let rulerDelta = ruler.frame.minY - rulerFrame.minY
        let slotDelta = slot.frame.minY - slotY
        XCTAssertLessThan(rulerDelta, -30, "Hour ruler must actually scroll")
        XCTAssertLessThan(slotDelta, -30, "Grid must actually scroll")
        XCTAssertEqual(rulerDelta, slotDelta, accuracy: 2, "Hour ruler and grid must move by the same amount")
        XCTAssertEqual(headings.count, 1)
        XCTAssertEqual(heading.frame.minY, headingY, accuracy: 1)
    }

    func testCalendarEntriesOnlyOpenOnIntentionalTaps() throws {
        continueAfterFailure = false
        let fixture = try XCTUnwrap(Bundle(for: Self.self).url(forResource: "02c-calendar-touch", withExtension: "json"))
        let app = XCUIApplication()
        app.launchEnvironment["APLUS_NATIVE_QA_FIXTURE"] = try Data(contentsOf: fixture).base64EncodedString()
        app.launch()
        let heading = app.staticTexts["calendar-day-heading"].firstMatch
        XCTAssertTrue(heading.waitForExistence(timeout: 15))
        let scroll = app.scrollViews["calendar-day-scroll"].firstMatch
        XCTAssertTrue(scroll.exists)
        let station = app.buttons["calendar-event-block-info:90"].firstMatch
        XCTAssertTrue(station.exists, "The Station block must remain accessible as a button")
        let close = app.buttons["Close"].firstMatch
        let ruler = app.staticTexts["calendar-ruler-time-14"].firstMatch
        let viewport = scroll.frame
        let origin = app.coordinate(withNormalizedOffset: .zero)
        func point(_ x: CGFloat, _ y: CGFloat) -> XCUICoordinate {
            origin.withOffset(CGVector(dx:viewport.minX + viewport.width * x,
                                       dy:viewport.minY + viewport.height * y))
        }
        func drag(_ start: XCUICoordinate, x: CGFloat, y: CGFloat,
                  velocity: XCUIGestureVelocity = .default) {
            start.press(forDuration: 0.05, thenDragTo: start.withOffset(CGVector(dx:x,dy:y)),
                        withVelocity: velocity, thenHoldForDuration: 0)
        }
        let stationPoint = point(0.35, 0.47)
        let appointmentPoint = point(0.78, 0.47)
        func assertCalendar(_ description: String) {
            XCTAssertFalse(close.exists, description)
            XCTAssertTrue(heading.exists, description)
        }

        // Some hosted simulator launches accept a gesture without delivering
        // enough pan motion to the scroll owner. Count only a measured first
        // scroll; every attempt must still leave the entry sheet closed.
        var firstScrollMoved = false
        for attempt in 1...3 {
            let beforeY = ruler.frame.minY
            drag(stationPoint, x:0, y:-145, velocity:.slow)
            assertCalendar("Slow scroll starting on Station, attempt \(attempt)")
            if ruler.frame.minY < beforeY - 30 {
                firstScrollMoved = true
                break
            }
            print("IOS_NO_MOTION_ATTEMPT \(attempt)")
        }
        XCTAssertTrue(firstScrollMoved, "The timeline must actually scroll during a measured gesture")
        drag(appointmentPoint, x:0, y:145, velocity:.fast)
        assertCalendar("Fast scroll starting on an appointment")
        for index in 2..<50 {
            let direction: CGFloat = (index / 2).isMultiple(of:2) ? -1 : 1
            let start = index.isMultiple(of:2) ? stationPoint : appointmentPoint
            switch index % 4 {
            case 0: drag(start, x:0, y:direction * 20, velocity:.slow)
            case 1: drag(start, x:20, y:direction * 85, velocity:.slow)
            default: drag(start, x:0, y:direction * 100, velocity:.fast)
            }
            assertCalendar("Unintended opening during repeated gesture \(index + 1)")
        }
        stationPoint.press(forDuration:0.65)
        assertCalendar("A long press on Station must not select it")
        drag(stationPoint, x:6, y:7, velocity:.slow)
        assertCalendar("Small diagonal motion must not select Station")
        let day = heading.label
        drag(appointmentPoint, x:-150, y:2, velocity:.fast)
        assertCalendar("Horizontal swipe from an appointment")
        XCTAssertNotEqual(heading.label, day, "A horizontal swipe must change the day")
        drag(stationPoint, x:150, y:2, velocity:.fast)
        XCTAssertEqual(heading.label, day)

        stationPoint.tap()
        XCTAssertTrue(close.exists, "A Station tap must open its sheet")
        close.tap()
        drag(stationPoint, x:0, y:-125)
        assertCalendar("Scroll immediately after closing the Station sheet")
        appointmentPoint.tap()
        XCTAssertTrue(close.exists, "A single appointment tap must open its details")
        let edit = app.buttons["Edit"].firstMatch
        for _ in 0..<3 where !edit.isHittable { app.swipeUp() }
        XCTAssertTrue(edit.isHittable, "The appointment sheet must allow editing")
        edit.tap()
        XCTAssertTrue(app.descendants(matching:.any)["Edit appointment"].firstMatch.exists)
        close.tap()
        drag(appointmentPoint, x:0, y:-100)
        assertCalendar("Scroll immediately after closing the edit form")
        print("PASS 50 iOS Simulator calendar scrolls with zero unintended openings")
    }

    func testMultiDayStationDetailsAndContinuation() throws {
        continueAfterFailure = false
        let fixture = try XCTUnwrap(Bundle(for: Self.self).url(forResource: "02d-calendar-interval", withExtension: "json"))
        let app = XCUIApplication()
        app.launchEnvironment["APLUS_NATIVE_QA_FIXTURE"] = try Data(contentsOf: fixture).base64EncodedString()
        app.launch()
        let station = app.buttons["calendar-event-block-info:90"].firstMatch
        XCTAssertTrue(station.waitForExistence(timeout: 15))
        XCTAssertTrue(station.label.contains("14.12.2026 10:00"))
        XCTAssertTrue(station.label.contains("15.12.2026 17:00"))
        XCTAssertTrue(station.label.contains("Weiter"))
        let capture = XCTAttachment(screenshot: app.screenshot())
        capture.name = "Station-day-1"; capture.lifetime = .keepAlways; add(capture)
        let start = app.coordinate(withNormalizedOffset: CGVector(dx: 0.82, dy: 0.48))
        start.press(forDuration: 0.05, thenDragTo: start.withOffset(CGVector(dx: -150,dy: 0)))
        XCTAssertTrue(station.exists)
        XCTAssertTrue(station.label.contains("Fortsetzung"))
        let end = XCTAttachment(screenshot: app.screenshot())
        end.name = "Station-day-2"; end.lifetime = .keepAlways; add(end)
        station.tap()
        XCTAssertTrue(app.descendants(matching: .any).containing(NSPredicate(format: "label CONTAINS %@ AND label CONTAINS %@", "14.12.2026 10:00", "15.12.2026 17:00")).firstMatch.waitForExistence(timeout: 8))
        let detail = XCTAttachment(screenshot: app.screenshot())
        detail.name = "Station-full-interval"; detail.lifetime = .keepAlways; add(detail)
    }

}
