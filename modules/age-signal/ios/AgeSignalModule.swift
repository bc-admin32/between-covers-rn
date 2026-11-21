import ExpoModulesCore
#if canImport(DeclaredAgeRange)
import DeclaredAgeRange
#endif

// Apple's Declared Age Range for the 18+ gate (lib/ageSignal.ts).
//
// API checked against Apple's documentation (DeclaredAgeRange, iOS 26.0):
//   func requestAgeRange(ageGates threshold1: Int, _ threshold2: Int? = nil,
//     _ threshold3: Int? = nil, in viewController: UIViewController)
//     async throws -> AgeRangeService.Response
//   enum Response { case sharing(range: AgeRange), case declinedSharing }
//   struct AgeRange { var lowerBound: Int?; var upperBound: Int? }
//
// One age gate (18), so a shared range is either below 18 (upperBound 17) or
// 18 and up (lowerBound 18). Declined, not available, any error, or iOS
// below 26 → "unknown", and the app falls back to its own 18+ question.
// Requires the com.apple.developer.declared-age-range entitlement (app.json).
public class AgeSignalModule: Module {
  public func definition() -> ModuleDefinition {
    Name("AgeSignal")

    Function("isSupported") { () -> Bool in
      #if canImport(DeclaredAgeRange)
      if #available(iOS 26.0, *) {
        return true
      }
      #endif
      return false
    }

    AsyncFunction("requestAgeSignal") { (promise: Promise) in
      #if canImport(DeclaredAgeRange)
      if #available(iOS 26.0, *) {
        Task { @MainActor in
          promise.resolve(await self.requestAgeRange())
        }
        return
      }
      #endif
      promise.resolve("unknown")
    }
  }

  #if canImport(DeclaredAgeRange)
  @available(iOS 26.0, *)
  @MainActor
  private func requestAgeRange() async -> String {
    guard let viewController = appContext?.utilities?.currentViewController() else {
      return "unknown"
    }
    do {
      let response = try await AgeRangeService.shared.requestAgeRange(ageGates: 18, in: viewController)
      switch response {
      case .sharing(let range):
        if let upper = range.upperBound, upper < 18 {
          return "minor"
        }
        if let lower = range.lowerBound, lower >= 18 {
          return "adult"
        }
        return "unknown"
      case .declinedSharing:
        return "unknown"
      @unknown default:
        return "unknown"
      }
    } catch {
      // declinedOnboarding, invalidAccount, network, notAvailable,
      // invalidRequest: no signal.
      return "unknown"
    }
  }
  #endif
}
