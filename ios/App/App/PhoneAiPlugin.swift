import Capacitor
import Foundation
import Vision
#if canImport(FoundationModels)
import FoundationModels
#endif

/// IA du téléphone : Apple Intelligence pour répondre, Vision pour lire le texte d'une boîte.
/// Tout se passe sur l'appareil. Équivalent Android : PhoneAiPlugin.java.
@objc(PhoneAiPlugin)
public class PhoneAiPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "PhoneAiPlugin"
    public let jsName = "PhoneAi"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "prepare", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "generate", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readText", returnType: CAPPluginReturnPromise)
    ]

    @objc func status(_ call: CAPPluginCall) {
        call.resolve(["state": state()])
    }

    private func state() -> String {
        #if canImport(FoundationModels)
        if #available(iOS 26.0, *) {
            let model = SystemLanguageModel.default
            guard model.supportsLocale(Locale(identifier: "fr_FR")) else { return "unavailable" }
            switch model.availability {
            case .available: return "available"
            case .unavailable(.modelNotReady): return "downloading"
            default: return "unavailable"
            }
        }
        #endif
        return "unavailable"
    }

    /// iOS télécharge son modèle tout seul quand Apple Intelligence est activé.
    @objc func prepare(_ call: CAPPluginCall) {
        call.resolve()
    }

    @objc func generate(_ call: CAPPluginCall) {
        #if canImport(FoundationModels)
        if #available(iOS 26.0, *) {
            let system = call.getString("system") ?? ""
            let prompt = call.getString("prompt") ?? ""
            Task {
                do {
                    let session = LanguageModelSession(instructions: system)
                    let answer = try await session.respond(to: prompt)
                    call.resolve(["text": answer.content])
                } catch {
                    call.reject("L'IA du téléphone n'a pas répondu")
                }
            }
            return
        }
        #endif
        call.reject("IA du téléphone indisponible")
    }

    @objc func readText(_ call: CAPPluginCall) {
        guard let data = Data(base64Encoded: call.getString("image") ?? "", options: .ignoreUnknownCharacters) else {
            call.reject("Image illisible")
            return
        }
        DispatchQueue.global(qos: .userInitiated).async {
            let request = VNRecognizeTextRequest()
            request.recognitionLevel = .accurate
            request.recognitionLanguages = ["fr-FR", "en-US"]
            // Un titre de jeu n'est pas un mot du dictionnaire : pas de correction automatique.
            request.usesLanguageCorrection = false
            do {
                try VNImageRequestHandler(data: data).perform([request])
                // Vision compte les hauteurs depuis le bas de l'image : on remet les lignes dans l'ordre de lecture.
                let found = (request.results ?? []).sorted { $0.boundingBox.maxY > $1.boundingBox.maxY }
                let lines: [[String: Any]] = found.compactMap { line in
                    guard let text = line.topCandidates(1).first?.string else { return nil }
                    return ["text": text, "height": Double(line.boundingBox.height)]
                }
                call.resolve(["lines": lines])
            } catch {
                call.reject("Lecture impossible")
            }
        }
    }
}
