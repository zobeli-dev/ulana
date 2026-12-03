require 'json'

package = JSON.parse(File.read(File.join(__dir__, '..', 'package.json')))

# The Rust runtime, built by scripts/build-xcframework.sh from the repository
# root. It is in the npm package; in a clone it has to be built once.
runtime = File.join(__dir__, 'UlanaCore.xcframework')
unless File.exist?(runtime)
  raise "[UlanaLocal] #{runtime} is missing. In a clone of " \
        'https://github.com/zobeli-dev/ulana, run scripts/build-xcframework.sh first.'
end

Pod::Spec.new do |s|
  s.name           = 'UlanaLocal'
  s.version        = package['version']
  s.summary        = package['description']
  s.description    = package['description']
  s.license        = package['license']
  s.author         = 'Ulana'
  s.homepage       = package['homepage']
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: 'https://github.com/zobeli-dev/ulana.git' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = '*.swift'
  s.vendored_frameworks = 'UlanaCore.xcframework'
  s.libraries = 'c++'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
