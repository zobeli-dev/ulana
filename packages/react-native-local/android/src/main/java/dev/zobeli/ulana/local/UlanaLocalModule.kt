package dev.zobeli.ulana.local

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private const val NO_ANSWER = """{"error":{"kind":"internal","message":"the runtime gave no answer"}}"""

/**
 * The Expo module `UlanaLocal`: the Rust runtime for JavaScript. Values cross
 * as JSON text and every answer is the runtime's envelope, which
 * `src/LocalView.ts` reads. The iOS module (`UlanaLocalModule.swift`)
 * answers the same way.
 *
 * Views are numbered handles. JavaScript releases each one; the rest go when
 * the module does, such as on a reload of the app's JavaScript.
 */
class UlanaLocalModule : Module() {
  private val lock = Any()
  private val views = HashMap<Int, Long>()
  private var last = 0

  override fun definition() = ModuleDefinition {
    Name("UlanaLocal")

    // Every call is synchronous on the JavaScript thread. The runtime caps
    // each at 100 ms.
    Function("create") { source: String, host: String, state: String? ->
      synchronized(lock) {
        val error = arrayOfNulls<String>(1)
        val handle = UlanaNative.viewNew(source, host, state, error)
        if (handle == 0L) {
          error[0] ?: NO_ANSWER
        } else {
          last += 1
          views[last] = handle
          """{"ok":$last}"""
        }
      }
    }

    Function("render") { view: Int, data: String? ->
      with(view) { UlanaNative.viewRender(it, data) }
    }

    Function("event") { view: Int, version: Double, id: String, value: String? ->
      with(view) { UlanaNative.viewEvent(it, version.toLong().coerceAtLeast(0), id, value) }
    }

    Function("reload") { view: Int, source: String ->
      with(view) { UlanaNative.viewReload(it, source) }
    }

    Function("state") { view: Int ->
      with(view) { UlanaNative.viewState(it) }
    }

    Function("takeLogs") { view: Int ->
      with(view) { UlanaNative.viewTakeLogs(it) }
    }

    Function("release") { view: Int ->
      synchronized(lock) {
        views.remove(view)?.let { UlanaNative.viewFree(it) }
      }
      Unit
    }

    OnDestroy {
      synchronized(lock) {
        views.values.forEach { UlanaNative.viewFree(it) }
        views.clear()
      }
    }
  }

  private fun with(view: Int, call: (Long) -> String?): String =
    synchronized(lock) {
      val handle = views[view]
        ?: return@synchronized """{"error":{"kind":"argument","message":"view $view was released; create it again"}}"""
      call(handle) ?: NO_ANSWER
    }
}
