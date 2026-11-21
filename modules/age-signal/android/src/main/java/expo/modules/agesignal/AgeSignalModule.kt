package expo.modules.agesignal

import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// Store age signal for the 18+ gate (lib/ageSignal.ts). The work is in
// AgeSignalBridge, which has one implementation per build flavor:
//   src/googlePlay: Play Age Signals
//   src/amazon:     stub, always "unknown" (Fire OS has no Play services)
class AgeSignalModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("AgeSignal")

    Function("isSupported") {
      AgeSignalBridge.isSupported()
    }

    // Coroutine { -> } for a suspend body; explicit zero-arg arity, same as
    // modules/adm-push/AdmPushModule.kt.
    AsyncFunction("requestAgeSignal") Coroutine { ->
      val activity = appContext.currentActivity ?: return@Coroutine AgeSignalBridge.UNKNOWN
      return@Coroutine try {
        AgeSignalBridge.request(activity)
      } catch (e: Exception) {
        AgeSignalBridge.UNKNOWN
      }
    }
  }
}
