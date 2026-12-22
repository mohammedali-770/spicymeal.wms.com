Pod::Spec.new do |s|
  s.name           = 'SteadyClock'
  s.version        = '1.0.0'
  s.summary        = 'Time since the phone started, which changing the phone clock does not touch'
  s.description    = s.summary
  s.license        = 'UNLICENSED'
  s.author         = 'First Taste'
  s.homepage       = 'https://portal.spicymeal.com.sa'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = '**/*.{h,m,mm,swift}'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES'
  }
end
