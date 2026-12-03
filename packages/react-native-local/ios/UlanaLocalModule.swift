import ExpoModulesCore
import Foundation
import UlanaCore

/// The Expo module `UlanaLocal`: the Rust runtime (`UlanaCore`, the C
/// interface in `crates/ulana-ffi`) for JavaScript. Values cross as JSON
/// text and every answer is the runtime's envelope, `{"ok": …}` or
/// `{"error": {"kind", "message"}}`, which `src/LocalView.ts` reads. The
/// Android module (`UlanaLocalModule.kt`) answers the same way.
///
/// Views are numbered handles. JavaScript releases each one; the rest go
/// when the module does, such as on a reload of the app's JavaScript.
public final class UlanaLocalModule: Module {
  private let lock = NSLock()
  private var views: [Int: OpaquePointer] = [:]
  private var last = 0

  public func definition() -> ModuleDefinition {
    Name("UlanaLocal")

    // Every call is synchronous on the JavaScript thread, like LocalSession
    // on the main actor in Swift. The runtime caps each at 100 ms.
    Function("create") { (source: String, host: String, state: String?) -> String in
      self.lock.lock()
      defer { self.lock.unlock() }
      var error: UnsafeMutablePointer<CChar>?
      let view = withOptionalCString(state) { ulana_view_new(source, host, $0, &error) }
      guard let view else { return take(error) }
      self.last += 1
      self.views[self.last] = view
      return #"{"ok":\#(self.last)}"#
    }

    Function("render") { (view: Int, data: String?) -> String in
      self.with(view) { handle in withOptionalCString(data) { ulana_view_render(handle, $0) } }
    }

    Function("event") { (view: Int, version: Double, id: String, value: String?) -> String in
      self.with(view) { handle in
        withOptionalCString(value) { ulana_view_event(handle, UInt64(max(0, version)), id, $0) }
      }
    }

    Function("reload") { (view: Int, source: String) -> String in
      self.with(view) { ulana_view_reload($0, source) }
    }

    Function("state") { (view: Int) -> String in
      self.with(view) { ulana_view_state($0) }
    }

    Function("takeLogs") { (view: Int) -> String in
      self.with(view) { ulana_view_take_logs($0) }
    }

    Function("release") { (view: Int) in
      self.lock.lock()
      defer { self.lock.unlock() }
      if let handle = self.views.removeValue(forKey: view) {
        ulana_view_free(handle)
      }
    }

    OnDestroy {
      self.lock.lock()
      defer { self.lock.unlock() }
      for handle in self.views.values {
        ulana_view_free(handle)
      }
      self.views.removeAll()
    }
  }

  private func with(_ view: Int, _ call: (OpaquePointer) -> UnsafeMutablePointer<CChar>?) -> String {
    lock.lock()
    defer { lock.unlock() }
    guard let handle = views[view] else {
      return #"{"error":{"kind":"argument","message":"view \#(view) was released; create it again"}}"#
    }
    return take(call(handle))
  }
}

private func withOptionalCString<T>(_ text: String?, _ body: (UnsafePointer<CChar>?) -> T) -> T {
  guard let text else { return body(nil) }
  return text.withCString { body($0) }
}

/// Read and free a string the runtime returned.
private func take(_ pointer: UnsafeMutablePointer<CChar>?) -> String {
  guard let pointer else {
    return #"{"error":{"kind":"internal","message":"the runtime gave no answer"}}"#
  }
  defer { ulana_string_free(pointer) }
  return String(cString: pointer)
}
