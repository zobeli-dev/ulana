package dev.zobeli.ulana.local

/**
 * The Rust runtime (`crates/ulana-jni`, which calls the C interface in
 * `crates/ulana-ffi`). Every call but [viewNew] and [viewFree] answers with
 * the runtime's JSON envelope, `{"ok": …}` or `{"error": {"kind", "message"}}`.
 * A view is not thread-safe: call it from one thread at a time.
 */
internal object UlanaNative {
  init {
    System.loadLibrary("ulana_jni")
  }

  /** Load a script. Returns 0 on failure and puts the error envelope in `errorOut[0]`. */
  @JvmStatic external fun viewNew(source: String, host: String?, state: String?, errorOut: Array<String?>): Long

  @JvmStatic external fun viewRender(view: Long, data: String?): String?

  @JvmStatic external fun viewEvent(view: Long, version: Long, id: String, value: String?): String?

  @JvmStatic external fun viewReload(view: Long, source: String): String?

  @JvmStatic external fun viewState(view: Long): String?

  @JvmStatic external fun viewTakeLogs(view: Long): String?

  @JvmStatic external fun viewFree(view: Long)
}
