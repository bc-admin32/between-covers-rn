package expo.modules.agesignal

import android.app.Activity
import com.google.android.gms.tasks.Task
import com.google.android.play.agesignals.AgeSignalsAccessRequest
import com.google.android.play.agesignals.AgeSignalsManagerFactory
import com.google.android.play.agesignals.AgeSignalsRequest
import com.google.android.play.agesignals.model.AgeSignalsStatus
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withTimeoutOrNull
import kotlin.coroutines.resume

/**
 * Google Play flavor: Play Age Signals 0.0.6. Public API checked against the
 * library's own classes (javap on the 0.0.6 AAR):
 *   AgeSignalsManagerFactory.create(Context): AgeSignalsManager
 *   requestAgeSignalsAccess(AgeSignalsAccessRequest{activity}): Task<AgeSignalsAccessResult>
 *     → ageSignalsStatus(): Integer  (AgeSignalsStatus SHARED / NOT_SHARED / VERIFICATION_REQUIRED)
 *   checkAgeSignals(AgeSignalsRequest): Task<AgeSignalsResult>
 *     → ageLower(), ageUpper(): Integer (nullable)
 *
 * Always asks (no getApplicableAgeFeatures / MANDATORY_SHARING check): BC is
 * 18+ everywhere. requestAgeSignalsAccess shows Play's prompt when needed;
 * only a SHARED answer is read. Anything else (not shared, verification
 * required, any AgeSignalsException such as APP_NOT_OWNED for a sideload or
 * PLAY_STORE_NOT_FOUND, a timeout) is "unknown", and the app falls back to
 * its own 18+ question. Nothing here throws.
 */
object AgeSignalBridge {
  const val ADULT = "adult"
  const val MINOR = "minor"
  const val UNKNOWN = "unknown"

  private const val AGE_GATE = 18
  // The access request can show Play's prompt, so it gets a long cap; the
  // read itself is quick.
  private const val ACCESS_TIMEOUT_MS = 120_000L
  private const val CHECK_TIMEOUT_MS = 15_000L

  fun isSupported(): Boolean = true

  suspend fun request(activity: Activity): String {
    val manager = AgeSignalsManagerFactory.create(activity.applicationContext)

    val access = withTimeoutOrNull(ACCESS_TIMEOUT_MS) {
      awaitOrNull(manager.requestAgeSignalsAccess(
        AgeSignalsAccessRequest.builder().setActivity(activity).build()
      ))
    } ?: return UNKNOWN
    if (access.ageSignalsStatus() != AgeSignalsStatus.SHARED) return UNKNOWN

    // One retry: covers the transient errors (network, service binding).
    val result = (1..2).firstNotNullOfOrNull {
      withTimeoutOrNull(CHECK_TIMEOUT_MS) {
        awaitOrNull(manager.checkAgeSignals(AgeSignalsRequest.builder().build()))
      }
    } ?: return UNKNOWN

    val upper = result.ageUpper()
    val lower = result.ageLower()
    return when {
      upper != null && upper < AGE_GATE -> MINOR
      lower != null && lower >= AGE_GATE -> ADULT
      else -> UNKNOWN
    }
  }

  // Task → suspend; failure or cancellation → null.
  private suspend fun <T> awaitOrNull(task: Task<T>): T? = suspendCancellableCoroutine { cont ->
    task.addOnSuccessListener { value -> if (cont.isActive) cont.resume(value) }
    task.addOnFailureListener { if (cont.isActive) cont.resume(null) }
    task.addOnCanceledListener { if (cont.isActive) cont.resume(null) }
  }
}
