package expo.modules.agesignal

import android.app.Activity

/**
 * Amazon (Fire OS) flavor: no Google Play, so there is no age signal to ask
 * for. Always "unknown" and the app falls back to its own 18+ question.
 *
 * Per-flavor file, not a src/main default: flavor source sets are additive,
 * so a class in both would be declared twice (same as modules/adm-push).
 */
object AgeSignalBridge {
  const val ADULT = "adult"
  const val MINOR = "minor"
  const val UNKNOWN = "unknown"

  fun isSupported(): Boolean = false

  @Suppress("UNUSED_PARAMETER")
  suspend fun request(activity: Activity): String = UNKNOWN
}
