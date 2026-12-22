// The ruler closest to the glass. Asks macOS's own screen compositor what one window
// showed at each refresh of the display. It is given that one window, cut to the canvas,
// and sees nothing else on the screen. Needs macOS's Screen Recording permission.
//
// glass counter <pid> <x> <y> <side x> <side y>
//   Reads the frame number painted in the canvas's top left corner: 16 black or white
//   blocks, each of that size in points (16 unless the canvas is stretched), lowest bit first. Prints: time, frame number. A sample
//   without a new picture prints its status instead: idle, blank, suspended, started, stopped.
// glass holes <pid> <x> <y> <width> <height> <scale> <folder>
//   Counts pure magenta pixels in every picture. Prints: time, magenta pixels. Saves the
//   first three pictures that have any.
//
// x, y, width and height are in points on the screen. Times are microseconds on the same
// clock as Chrome's trace. Prints "ready" first, and stops when its input closes.
import CoreMedia
import CoreVideo
import Foundation
import ImageIO
import ScreenCaptureKit
import VideoToolbox

let args = CommandLine.arguments
let holes = args[1] == "holes"
let pid = pid_t(args[2])!, x = Double(args[3])!, y = Double(args[4])!
let blocks = 16
let size = holes ? CGSize(width: Double(args[5])!, height: Double(args[6])!) : CGSize(width: Double(blocks) * Double(args[5])!, height: Double(args[6])!)
let scale = holes ? Double(args[7])! : 1
var base = mach_timebase_info_data_t()
mach_timebase_info(&base)

final class Reader: NSObject, SCStreamOutput, SCStreamDelegate {
  var saved = 0
  func stream(_ s: SCStream, didStopWithError e: Error) { fputs("stopped: \(e)\n", stderr); exit(1) }
  func stream(_ s: SCStream, didOutputSampleBuffer b: CMSampleBuffer, of type: SCStreamOutputType) {
    let info = (CMSampleBufferGetSampleAttachmentsArray(b, createIfNecessary: false) as? [[SCStreamFrameInfo: Any]])?.first
    let status = info?[.status] as? Int ?? -1
    func micros(_ t: UInt64) -> UInt64 { t * UInt64(base.numer) / UInt64(base.denom) / 1000 }
    guard status == SCFrameStatus.complete.rawValue, let time = info?[.displayTime] as? UInt64, let image = b.imageBuffer else {
      // Kept, because a refresh without a picture is not a refresh nobody looked at.
      let names = ["complete", "idle", "blank", "suspended", "started", "stopped"], name = names.indices.contains(status) ? names[status] : "unknown"
      if let time = info?[.displayTime] as? UInt64 { print("\(micros(time)) \(name)") } else { print("\(micros(mach_absolute_time())) \(name) untimed") }
      return
    }
    CVPixelBufferLockBaseAddress(image, .readOnly)
    let row = CVPixelBufferGetBytesPerRow(image), w = CVPixelBufferGetWidth(image), h = CVPixelBufferGetHeight(image)
    let memory = CVPixelBufferGetBaseAddress(image)!
    var n = 0
    if holes {
      for line in 0..<h {
        let p = (memory + line * row).assumingMemoryBound(to: UInt32.self)
        var found: UInt32 = 0
        for i in 0..<w {        // 0xAARRGGBB; the same limits as isHole in picture.ts
          let c = p[i], r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255
          found &+= (r >= 245 ? 1 : 0) & (g <= 20 ? 1 : 0) & (b >= 245 ? 1 : 0)
        }
        n += Int(found)
      }
    } else {
      let p = memory.assumingMemoryBound(to: UInt8.self)
      for i in 0..<blocks where p[h / 2 * row + (i * 2 + 1) * w / (blocks * 2) * 4 + 1] > 127 { n |= 1 << i }
    }
    CVPixelBufferUnlockBaseAddress(image, .readOnly)
    let us = micros(time)
    print("\(us) \(n)")
    if holes && n > 0 && saved < 3 {
      saved += 1
      var picture: CGImage?
      VTCreateCGImageFromCVPixelBuffer(image, options: nil, imageOut: &picture)
      let file = URL(fileURLWithPath: args[8]).appendingPathComponent("hole-\(saved).png") as CFURL
      if let picture, let out = CGImageDestinationCreateWithURL(file, "public.png" as CFString, 1, nil) {
        CGImageDestinationAddImage(out, picture, nil)
        CGImageDestinationFinalize(out)
      }
    }
  }
}

guard CGPreflightScreenCaptureAccess() else { fputs("this terminal has no Screen Recording permission\n", stderr); exit(2) }
let content = try await SCShareableContent.excludingDesktopWindows(true, onScreenWindowsOnly: true)
// The window that holds the canvas's corner. In full screen Chrome has six windows, and one
// is the "press Esc" bubble: record that one, and the record ends when it goes, after 3 s.
let corner = CGPoint(x: x + 6, y: y + 6)
let windows = content.windows.filter { $0.owningApplication?.processID == pid && $0.windowLayer == 0 && $0.frame.contains(corner) }
guard let window = windows.max(by: { $0.frame.height < $1.frame.height }), let display = content.displays.first(where: { $0.frame.contains(corner) }) else {
  fputs("no window of process \(pid) holds the canvas\n", stderr); exit(1)
}
let config = SCStreamConfiguration()
config.sourceRect = CGRect(x: x - display.frame.minX, y: y - display.frame.minY, width: size.width, height: size.height)
config.width = Int(size.width * scale)
config.height = Int(size.height * scale)
config.pixelFormat = kCVPixelFormatType_32BGRA
config.colorSpaceName = CGColorSpace.sRGB
config.minimumFrameInterval = .zero
config.queueDepth = 8
config.showsCursor = false
let reader = Reader()
let stream = SCStream(filter: SCContentFilter(display: display, including: [window]), configuration: config, delegate: reader)
try stream.addStreamOutput(reader, type: .screen, sampleHandlerQueue: DispatchQueue(label: "glass"))
func capture() async throws {
  try await stream.startCapture()
  print("ready"); fflush(stdout)
  await Task.detached { while readLine() != nil {} }.value
  try await stream.stopCapture()
}
try await capture()
