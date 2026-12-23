package fr.letempsdunsite.ludotheque;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Rect;
import android.util.Base64;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.mlkit.genai.common.DownloadCallback;
import com.google.mlkit.genai.common.FeatureStatus;
import com.google.mlkit.genai.common.GenAiException;
import com.google.mlkit.genai.prompt.GenerateContentRequest;
import com.google.mlkit.genai.prompt.GenerateContentResponse;
import com.google.mlkit.genai.prompt.Generation;
import com.google.mlkit.genai.prompt.TextPart;
import com.google.mlkit.genai.prompt.java.GenerativeModelFutures;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * IA du téléphone : Gemini Nano pour répondre, ML Kit pour lire le texte d'une boîte.
 * Tout se passe sur l'appareil. Équivalent iPhone : ios/App/App/PhoneAiPlugin.swift.
 */
@CapacitorPlugin(name = "PhoneAi")
public class PhoneAiPlugin extends Plugin {

    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private GenerativeModelFutures model;

    private synchronized GenerativeModelFutures model() {
        if (model == null) model = GenerativeModelFutures.from(Generation.INSTANCE.getClient());
        return model;
    }

    @PluginMethod
    public void status(PluginCall call) {
        worker.execute(() -> {
            String state = "unavailable";
            try {
                int status = model().checkStatus().get();
                if (status == FeatureStatus.AVAILABLE) state = "available";
                else if (status == FeatureStatus.DOWNLOADABLE) state = "downloadable";
                else if (status == FeatureStatus.DOWNLOADING) state = "downloading";
            } catch (Throwable e) {
                // Téléphone sans Gemini Nano : l'app utilise son moteur intégré.
            }
            JSObject result = new JSObject();
            result.put("state", state);
            call.resolve(result);
        });
    }

    @PluginMethod
    public void prepare(PluginCall call) {
        worker.execute(() -> {
            try {
                model()
                    .download(
                        new DownloadCallback() {
                            @Override
                            public void onDownloadStarted(long bytes) {}

                            @Override
                            public void onDownloadProgress(long bytes) {}

                            @Override
                            public void onDownloadCompleted() {
                                call.resolve();
                            }

                            @Override
                            public void onDownloadFailed(GenAiException e) {
                                call.reject("Téléchargement impossible", e);
                            }
                        }
                    );
            } catch (Throwable e) {
                call.reject("IA du téléphone indisponible");
            }
        });
    }

    @PluginMethod
    public void generate(PluginCall call) {
        String prompt = call.getString("system", "") + "\n\n" + call.getString("prompt", "");
        worker.execute(() -> {
            try {
                GenerateContentRequest request = new GenerateContentRequest.Builder(new TextPart(prompt)).build();
                GenerateContentResponse response = model().generateContent(request).get();
                JSObject result = new JSObject();
                result.put("text", response.getCandidates().get(0).getText());
                call.resolve(result);
            } catch (Throwable e) {
                call.reject("L'IA du téléphone n'a pas répondu");
            }
        });
    }

    @PluginMethod
    public void readText(PluginCall call) {
        worker.execute(() -> {
            try {
                byte[] bytes = Base64.decode(call.getString("image", ""), Base64.DEFAULT);
                Bitmap bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
                if (bitmap == null) {
                    call.reject("Image illisible");
                    return;
                }
                TextRecognizer reader = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
                reader
                    .process(InputImage.fromBitmap(bitmap, 0))
                    .addOnSuccessListener(text -> {
                        JSArray lines = new JSArray();
                        for (Text.TextBlock block : text.getTextBlocks()) {
                            for (Text.Line line : block.getLines()) {
                                Rect box = line.getBoundingBox();
                                JSObject item = new JSObject();
                                item.put("text", line.getText());
                                item.put("height", box == null ? 0 : (double) box.height() / bitmap.getHeight());
                                lines.put(item);
                            }
                        }
                        JSObject result = new JSObject();
                        result.put("lines", lines);
                        call.resolve(result);
                    })
                    .addOnFailureListener(e -> call.reject("Lecture impossible", e))
                    .addOnCompleteListener(done -> reader.close());
            } catch (Throwable e) {
                call.reject("Lecture impossible");
            }
        });
    }

    @Override
    protected void handleOnDestroy() {
        worker.shutdown();
    }
}
