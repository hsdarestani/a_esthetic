import XCTest

final class NativeCalendarSwipeUITest: XCTestCase {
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
        start.press(forDuration: 0.08, thenDragTo: end)
        // Wait until the scroll gesture settles. The test is not satisfied by
        // a fixed screenshot: the date column must actually move.
        let moved = NSPredicate { _, _ in !first.exists || abs(first.frame.minX - originalColumnX) > 35 }
        let result = XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: moved, object: nil)], timeout: 5)
        XCTAssertEqual(result, .completed)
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
        let end = start.withOffset(CGVector(dx: 0, dy: -130))
        start.press(forDuration: 0.05, thenDragTo: end, withVelocity: .slow, thenHoldForDuration: 0.2)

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

}
