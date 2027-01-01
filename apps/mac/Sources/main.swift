import AppKit

let app = NSApplication.shared
let delegate = TVMMacApp()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
