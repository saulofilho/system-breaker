// Opens the studio in this Mac's own WebKit, the engine of Safari, without touching Safari: swift tools/webkit.swift http://127.0.0.1:9433/
import WebKit
let base = CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "http://127.0.0.1:9433/"
let check = """
const until = async (f, what) => { for (let i = 0; i < 100; i++) { if (await f()) return; await new Promise(r => setTimeout(r, 100)); } throw new Error('waited for: ' + what); };
const key = (k, code) => (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: k, code, bubbles: true, cancelable: true })), says = () => document.getElementById('say').textContent, o = [];
await until(() => window.breaker, 'the studio'); const b = breaker, app = document.getElementById('app').getBoundingClientRect();
o.push('screen ' + Math.round(app.width) + ' x ' + Math.round(app.height) + ' in ' + innerWidth + ' x ' + innerHeight);
const n = document.querySelector('#l-seq > div'), h = n.getBoundingClientRect().width / (n.textContent.length || 1); o.push('columns even: ' + [...document.querySelectorAll('#l-seq > div')].every(d => Math.abs(d.getBoundingClientRect().height - n.getBoundingClientRect().height) < .5));
key(' ', 'Space'); await until(() => b.audio.playing && b.audio.tele?.voices > 0, 'sound'); let top = 0; for (let i = 0; i < 20; i++) { await new Promise(r => setTimeout(r, 100)); for (const v of b.audio.tele.scope) top = Math.max(top, Math.abs(v)); } if (!(top > .05)) throw new Error('silence'); o.push('plays, peak ' + top.toFixed(2));
key('g', 'KeyG'); key('Enter', 'Enter'); await until(() => b.H.p.gen?.style || b.H.done.length > 0, 'generate'); o.push('generates'); key('w', 'KeyW'); await until(() => b.H.p.song.length > 3, 'a song'); o.push('writes a song of ' + b.H.p.song.length + ' parts');
key(' ', 'Space'); await until(() => !b.audio.playing, 'stop'); key('Escape', 'Escape'); HTMLAnchorElement.prototype.click = function () { window.given = this.download; }; b.H.edit('short', [[['song'], b.H.p.song.slice(0, 1)]]); key('o', 'KeyO'); key('e', 'KeyE'); await until(() => window.given, 'export: ' + says()); o.push('exports ' + given + ', ' + b.out.last.blob.size + ' bytes');
key('Escape', 'Escape'); key('q', 'KeyQ'); if (!document.getElementById('app').classList.contains('performing')) throw new Error('live'); key('Escape', 'Escape'); key('i', 'KeyI'); key('Enter', 'Enter'); await new Promise(r => setTimeout(r, 300)); o.push('MIDI: ' + says()); key('Escape', 'Escape');
await new Promise(r => setTimeout(r, 2500)); const saved = await new Promise((ok, no) => { const r = indexedDB.open('system-breaker', 1); r.onsuccess = () => { const q = r.result.transaction('project').objectStore('project').get('current'); q.onsuccess = () => ok(!!q.result); }; r.onerror = no; }); o.push('saved: ' + saved); return o.join('\\n');
"""
let front = "const until = async (f) => { const t = Date.now(); while (!f()) { if (Date.now() - t > 12000) throw new Error(document.getElementById('note').textContent); await new Promise(r => setTimeout(r, 100)); } }, b = document.getElementById('play'); await until(() => document.body.dataset.ready === '1'); b.click(); await until(() => b.textContent === 'Stop'); b.click(); await until(() => b.textContent !== 'Stop'); return 'front page plays';"   // a hidden window draws nothing, so the moving steps are not looked at
class Run: NSObject, WKNavigationDelegate {
  let view: WKWebView; var page = 0
  override init() { let c = WKWebViewConfiguration(); c.mediaTypesRequiringUserActionForPlayback = []; c.websiteDataStore = .nonPersistent(); view = WKWebView(frame: NSRect(x: 0, y: 0, width: 1440, height: 900), configuration: c); super.init(); view.navigationDelegate = self; view.load(URLRequest(url: URL(string: base + "play/")!)) }
  func shot(_ n: String, _ then: @escaping () -> Void) { guard CommandLine.arguments.count > 2 else { return then() }; view.takeSnapshot(with: nil) { i, _ in if let t = i?.tiffRepresentation, let d = NSBitmapImageRep(data: t)?.representation(using: .png, properties: [:]) { try? d.write(to: URL(fileURLWithPath: CommandLine.arguments[2] + "/" + n)) }; then() } }
  func webView(_ w: WKWebView, didFinish n: WKNavigation!) {
    w.callAsyncJavaScript(page == 0 ? check : front, arguments: [:], in: nil, in: .page) { r in
      switch r { case .success(let v): print(v); case .failure(let e): print("FAILED", (e as NSError).userInfo["WKJavaScriptExceptionMessage"] ?? e); exit(1) }
      self.shot(self.page == 0 ? "webkit-studio.png" : "webkit-front.png") { if self.page == 1 { exit(0) }; self.page = 1; w.load(URLRequest(url: URL(string: base)!)) }
    }
  }
}
let app = NSApplication.shared; app.setActivationPolicy(.prohibited)
let run = Run(), window = NSWindow(contentRect: NSRect(x: -5000, y: -5000, width: 1440, height: 900), styleMask: [], backing: .buffered, defer: false); window.contentView = run.view; window.orderBack(nil)
DispatchQueue.main.asyncAfter(deadline: .now() + 60) { print("FAILED: a minute went by"); exit(1) }; app.run()
