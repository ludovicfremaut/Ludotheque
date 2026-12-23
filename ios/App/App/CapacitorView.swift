import Capacitor
import SwiftUI
import WebKit

/// Écran de l'app, avec le module maison `PhoneAiPlugin`.
class LudothequeViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(PhoneAiPlugin())
        #if DEBUG
        if let script = ProcessInfo.processInfo.environment["LUDO_CHECK"] { check(script) }
        #endif
    }

    #if DEBUG
    /// Vérification automatique dans le simulateur : scripts/app-check-ios.sh. Absent de la version des stores.
    private func check(_ script: String) {
        DispatchQueue.main.asyncAfter(deadline: .now() + 2) { [weak self] in
            // La page de l'app doit être chargée : le premier démarrage du simulateur est lent.
            guard let web = self?.webView, web.url?.scheme == "capacitor", !web.isLoading else {
                self?.check(script)
                return
            }
            web.callAsyncJavaScript(script, arguments: [:], in: nil, in: .page) { result in
                var report: String
                switch result {
                case .success(let value):
                    report = value as? String ?? "{\"error\":\"réponse vide\"}"
                case .failure(let error):
                    let detail = (error as NSError).userInfo["WKJavaScriptExceptionMessage"] as? String ?? "\(error)"
                    let json = try? JSONSerialization.data(withJSONObject: ["error": detail])
                    report = json.flatMap { String(data: $0, encoding: .utf8) } ?? "{\"error\":\"inconnue\"}"
                }
                let file = FileManager.default.temporaryDirectory.appendingPathComponent("ludo-check.json")
                try? report.write(to: file, atomically: true, encoding: .utf8)
            }
        }
    }
    #endif
}

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        LudothequeViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}
