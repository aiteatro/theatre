import AppKit
import WebKit

// AITeatro · safari.swift · The stage in the engine of Safari (macOS), off the screen and without an iPhone.
// It clicks on the entrance, takes pictures of the page and prints errors and the number of frames.
//   swiftc -O tools/safari/safari.swift -o /tmp/safari
//   /tmp/safari https://schism.aiteatro.com/ 390 844 /tmp/phone_ 5 12 20 28 36 44
// The address, the width, the height, the prefix of the pictures, seconds after the click.
// Mind that at the live address this is a viewer: the house will call somebody for it.
let a = CommandLine.arguments
let W = Double(a[2])!
let H = Double(a[3])!
let times = a.dropFirst(5).map { Double($0)! }
class D: NSObject, WKNavigationDelegate, WKScriptMessageHandler {
  func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
    print("page:", m.body)
  }
  func webView(_ w: WKWebView, didFinish n: WKNavigation!) { print("loaded", w.url!.absoluteString) }
  func webView(_ w: WKWebView, didFail n: WKNavigation!, withError e: Error) { print("ERROR", e) }
  func webView(_ w: WKWebView, didFailProvisionalNavigation n: WKNavigation!, withError e: Error) {
    print("ERROR", e)
  }
}
setbuf(stdout, nil)
let app = NSApplication.shared
app.setActivationPolicy(.prohibited)
let d = D()
let c = WKWebViewConfiguration()
c.websiteDataStore = .nonPersistent()
let js = """
  (() => {
    const say = t => webkit.messageHandlers.log.postMessage(String(t).slice(0, 400));
    addEventListener('error', e => {
      const what = e.message || (e.target && e.target.src);
      say('ERROR ' + what + ' ' + (e.filename || '') + ':' + (e.lineno || ''));
    }, true);
    addEventListener('unhandledrejection', e => say('REJECTED ' + ((e.reason && e.reason.stack) || e.reason)));
    for (const k of ['error', 'warn']) {
      const original = console[k].bind(console);
      console[k] = (...x) => { say(k + ' ' + x.join(' ')); original(...x); };
    }
    let n = 0;
    const frame = () => { n++; requestAnimationFrame(frame); };
    requestAnimationFrame(frame);
    window.__frames = () => { const x = n; n = 0; return x; };
  })();
  """
c.userContentController.addUserScript(
  WKUserScript(source: js, injectionTime: .atDocumentStart, forMainFrameOnly: true))
c.userContentController.add(d, name: "log")
let w = WKWebView(frame: NSRect(x: 0, y: 0, width: W, height: H), configuration: c)
w.navigationDelegate = d
let engine = "AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6"
w.customUserAgent =
  W < 600
  ? "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) \(engine) Mobile/15E148 Safari/604.1"
  : "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) \(engine) Safari/605.1.15"
if w.responds(to: Selector(("_setWindowOcclusionDetectionEnabled:"))) {
  w.setValue(false, forKey: "windowOcclusionDetectionEnabled")
}
let o = NSWindow(
  contentRect: NSRect(x: -6000, y: -6000, width: W, height: H), styleMask: [.borderless], backing: .buffered,
  defer: false)
o.contentView = w
o.orderBack(nil)
o.setFrameOrigin(NSPoint(x: -6000, y: -6000))
w.load(URLRequest(url: URL(string: a[1])!))
let click = ProcessInfo.processInfo.environment["CLICK"] ?? "document.querySelector('#enter').click()"
let t0 = Date()
func after(_ s: Double, _ f: @escaping () -> Void) {
  DispatchQueue.main.asyncAfter(deadline: .now() + s, execute: f)
}
func waitForIt() {
  w.evaluateJavaScript(
    """
    document.readyState === 'complete' && !!document.querySelector('#enter') &&
      document.querySelector('#enter').offsetHeight > 0
    """
  ) { r, _ in
    if (r as? Bool) != true {
      after(0.3, waitForIt)
      return
    }
    after(2) {
      w.evaluateJavaScript(
        """
        [document.visibilityState, devicePixelRatio, innerWidth + '×' + innerHeight,
          document.querySelector('#enter').innerText].join(' | ')
        """
      ) { r, e in print("state:", r ?? e!, String(format: "after %.1f s", Date().timeIntervalSince(t0))) }
      w.takeSnapshot(with: WKSnapshotConfiguration()) { i, e in store(i, "0") }
      after(1) {
        w.evaluateJavaScript("window.__frames&&__frames();" + click + ";1") { r, e in
          if let e = e { print("click:", e) }
        }
        shoot()
      }
    }
  }
}
func store(_ i: NSImage?, _ m: String) {
  guard let i = i, let t = i.tiffRepresentation, let b = NSBitmapImageRep(data: t) else {
    print("no picture", m)
    return
  }
  try! b.representation(using: .jpeg, properties: [.compressionFactor: 0.85])!.write(
    to: URL(fileURLWithPath: a[4] + m + ".jpg"))
}
func shoot() {
  for s in times {
    after(s) {
      w.evaluateJavaScript(
        """
        (document.querySelector('#captions') || document.body).innerText.replace(/\\s+/g, ' ').slice(0, 200) +
          ' | frames ' + __frames()
        """
      ) { r, e in print("+\(Int(s)) s:", r ?? e!) }
      w.takeSnapshot(with: WKSnapshotConfiguration()) { i, e in
        store(i, "\(Int(s))")
        if s == times.last { after(0.5) { exit(0) } }
      }
    }
  }
}
waitForIt()
app.run()
