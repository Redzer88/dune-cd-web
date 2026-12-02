// dmove: post RELATIVE mouse motion to the system (what DOSBox's captured mouse reads).
// Usage: dmove <dx> <dy> [steps] [delay_ms]   (dx, dy in raw mouse counts; positive = right/down on screen)
//        dmove warp <x> <y>                   (put the system cursor at screen x,y, e.g. over the DOSBox window)
//        dmove aim <px> <py>                  (move the game pointer by half-scale screenshot pixels)
//        dmove click                          (left click at the current pointer)
// Needs the macOS Accessibility permission for the app that launches it (System Settings > Privacy & Security > Accessibility).
import Foundation
import CoreGraphics
import ApplicationServices

func post(_ type: CGEventType, dx: Int64, dy: Int64) {
    let loc = CGEvent(source: nil)?.location ?? CGPoint(x: 0, y: 0)
    guard let e = CGEvent(mouseEventSource: nil, mouseType: type, mouseCursorPosition: loc, mouseButton: .left) else { return }
    e.setIntegerValueField(.mouseEventDeltaX, value: dx)
    e.setIntegerValueField(.mouseEventDeltaY, value: dy)
    e.post(tap: .cghidEventTap)
}

let a = CommandLine.arguments
if a.count >= 4 && a[1] == "warp", let x = Double(a[2]), let y = Double(a[3]) {
    CGWarpMouseCursorPosition(CGPoint(x: x, y: y)); CGAssociateMouseAndMouseCursorPosition(1); print("warped"); exit(0)
}
if a.count >= 2 && a[1] == "click" {
    let loc = CGEvent(source: nil)?.location ?? CGPoint(x: 0, y: 0)
    for t in [CGEventType.leftMouseDown, CGEventType.leftMouseUp] {
        CGEvent(mouseEventSource: nil, mouseType: t, mouseCursorPosition: loc, mouseButton: .left)?.post(tap: .cghidEventTap)
        usleep(30_000)
    }
    exit(0)
}
if a.count >= 4 && a[1] == "aim", let px = Double(a[2]), let py = Double(a[3]) {
    // px, py: distance to move the GAME pointer in half-scale screenshot pixels (app_screenshot scale 0.5 of the 960x748 window).
    // Calibrated on DOSBox Staging 0.83: 0.667 px per count horizontally, 1.0 vertically.
    let cx = Int64((px / 0.667).rounded()), cy = Int64((py / 1.0).rounded())
    let n = max(1, Int(max(abs(cx), abs(cy)) / 6))
    var sx: Int64 = 0, sy: Int64 = 0
    for i in 1...n {
        let tx = cx * Int64(i) / Int64(n), ty = cy * Int64(i) / Int64(n)
        post(.mouseMoved, dx: tx - sx, dy: ty - sy); sx = tx; sy = ty; usleep(10_000)
    }
    print("aimed \(px),\(py) px = \(cx),\(cy) counts"); exit(0)
}
guard a.count >= 3, let dx = Int64(a[1]), let dy = Int64(a[2]) else {
    print("usage: dmove <dx> <dy> [steps] [delay_ms] | dmove click"); exit(2)
}
let steps = a.count > 3 ? max(1, Int(a[3]) ?? 1) : 1
let delay = a.count > 4 ? (Int(a[4]) ?? 8) : 8
var sx: Int64 = 0, sy: Int64 = 0
for i in 1...steps {
    let tx = dx * Int64(i) / Int64(steps), ty = dy * Int64(i) / Int64(steps)
    post(.mouseMoved, dx: tx - sx, dy: ty - sy)
    sx = tx; sy = ty
    usleep(UInt32(delay) * 1000)
}
print("moved \(dx),\(dy) in \(steps) steps; trusted=\(AXIsProcessTrusted())")
