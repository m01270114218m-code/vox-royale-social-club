package com.sadachat.app;

import android.os.CancellationSignal;
import android.util.Base64;

import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.GetCredentialException;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.libraries.identity.googleid.GetGoogleIdOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;
import com.google.android.libraries.identity.googleid.GoogleIdTokenParsingException;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "NativeGoogleAuth")
public class NativeGoogleAuth extends Plugin {
    private final ExecutorService executor = Executors.newSingleThreadExecutor();

    @PluginMethod
    public void signIn(PluginCall call) {
        final String webClientId = call.getString("webClientId");
        if (webClientId == null || webClientId.trim().isEmpty()) {
            call.reject("Google Web Client ID is missing");
            return;
        }

        final String rawNonce = createNonce();
        final String hashedNonce = sha256Base64Url(rawNonce);
        final CredentialManager manager = CredentialManager.create(getActivity());

        final GetGoogleIdOption option = new GetGoogleIdOption.Builder()
                .setFilterByAuthorizedAccounts(false)
                .setServerClientId(webClientId)
                .setAutoSelectEnabled(false)
                .setNonce(hashedNonce)
                .build();

        final GetCredentialRequest request = new GetCredentialRequest.Builder()
                .addCredentialOption(option)
                .build();

        manager.getCredentialAsync(
                getActivity(),
                request,
                new CancellationSignal(),
                executor,
                new androidx.credentials.CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                    @Override
                    public void onResult(GetCredentialResponse result) {
                        try {
                            Credential credential = result.getCredential();
                            if (!(credential instanceof CustomCredential)) {
                                call.reject("Google credential was not returned");
                                return;
                            }
                            CustomCredential custom = (CustomCredential) credential;
                            if (!GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(custom.getType())) {
                                call.reject("Unexpected Google credential type");
                                return;
                            }
                            GoogleIdTokenCredential google = GoogleIdTokenCredential.createFrom(custom.getData());
                            JSObject out = new JSObject();
                            out.put("idToken", google.getIdToken());
                            out.put("nonce", rawNonce);
                            call.resolve(out);
                        } catch (GoogleIdTokenParsingException e) {
                            call.reject("تعذر قراءة بيانات حساب Google", e);
                        } catch (Exception e) {
                            call.reject("فشل تسجيل الدخول بحساب Google", e);
                        }
                    }

                    @Override
                    public void onError(GetCredentialException e) {
                        call.reject(e.getMessage() == null ? "تم إلغاء تسجيل الدخول بحساب Google" : e.getMessage(), e);
                    }
                }
        );
    }

    private static String createNonce() {
        byte[] bytes = new byte[32];
        new SecureRandom().nextBytes(bytes);
        return Base64.encodeToString(bytes, Base64.NO_WRAP | Base64.URL_SAFE | Base64.NO_PADDING);
    }

    private static String sha256Base64Url(String value) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256")
                    .digest(value.getBytes(StandardCharsets.UTF_8));
            return Base64.encodeToString(digest, Base64.NO_WRAP | Base64.URL_SAFE | Base64.NO_PADDING);
        } catch (Exception e) {
            throw new IllegalStateException("Unable to hash Google nonce", e);
        }
    }
}
