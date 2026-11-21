Pod::Spec.new do |s|
  s.name           = 'AgeSignal'
  s.version        = '1.0.0'
  s.summary        = "Apple's Declared Age Range for the 18+ gate"
  s.description    = "Requests the person's age range (Declared Age Range, iOS 26+) for the 18+ gate."
  s.license        = 'UNLICENSED'
  s.author         = 'Between Covers'
  s.homepage       = 'https://betweencovers.app'
  # Matches the app's deployment target (16.4, Expo SDK 56+ minimum); the
  # API itself is iOS 26+ and is guarded with #available in AgeSignalModule.swift.
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  # Weak-linked: the framework doesn't exist below iOS 26, and a strong link
  # would stop the app from launching there.
  s.weak_frameworks = 'DeclaredAgeRange'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }

  s.source_files = "**/*.{h,m,swift}"
end
