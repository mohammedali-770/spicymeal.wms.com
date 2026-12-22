import Darwin
import ExpoModulesCore

// Milliseconds since the phone started, counting while it sleeps. Changing the date or time in Settings does not
// move it. "boot" is different after every restart, because the count starts again from zero.
public class SteadyClockModule: Module {
  public func definition() -> ModuleDefinition {
    Name("SteadyClock")

    Function("read") { () -> [String: Any] in
      return [
        "ms": Double(clock_gettime_nsec_np(CLOCK_MONOTONIC_RAW)) / 1_000_000,
        "boot": SteadyClockModule.bootSession()
      ]
    }
  }

  private static func bootSession() -> String {
    var size = 0
    guard sysctlbyname("kern.bootsessionuuid", nil, &size, nil, 0) == 0, size > 0 else { return "" }
    var value = [CChar](repeating: 0, count: size)
    guard sysctlbyname("kern.bootsessionuuid", &value, &size, nil, 0) == 0 else { return "" }
    return String(cString: value)
  }
}
