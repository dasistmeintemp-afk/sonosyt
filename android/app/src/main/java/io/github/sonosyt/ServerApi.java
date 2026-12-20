package io.github.sonosyt;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;

/**
 * The sonosyt server's JSON API, as far as the app's background controls need it.
 * Everything here blocks; call it off the main thread.
 */
final class ServerApi {
    /** An HTTP answer: status 0 means no connection at all; json is null if there was none. */
    static final class Answer {
        int status;
        JSONObject json;

        boolean ok() {
            return status == 200 && json != null;
        }
    }

    private final String base;

    ServerApi(String base) {
        this.base = base == null ? "" : base;
    }

    /** What plays in a room (GET /api/status); null if the server does not answer. */
    JSONObject status(String room) {
        try {
            Answer answer = call("/api/status?speaker=" + URLEncoder.encode(room, "UTF-8"), null, 8000);
            return answer.ok() ? answer.json : null;
        } catch (Exception e) {
            return null;
        }
    }

    /** play, pause, next, previous ... (POST /api/control). */
    void control(String room, String action, Integer value) {
        try {
            JSONObject body = new JSONObject().put("speaker", room).put("action", action);
            if (value != null) {
                body.put("value", value.intValue());
            }
            call("/api/control", body, 8000);
        } catch (Exception ignored) {
        }
    }

    void setVolume(String room, int volume) {
        try {
            call("/api/control", new JSONObject().put("speaker", room).put("volume", volume), 8000);
        } catch (Exception ignored) {
        }
    }

    /** Plays or queues a YouTube link; converting can take a while, so the answer may be slow. */
    Answer play(String room, String link, boolean queue) {
        try {
            JSONObject body = new JSONObject().put("speaker", room).put("query", link)
                    .put("mode", queue ? "queue" : "now");
            return call("/api/play", body, 90000);
        } catch (Exception e) {
            return new Answer();
        }
    }

    /** GET (body == null) or POST JSON. */
    private Answer call(String path, JSONObject body, int readTimeout) {
        Answer answer = new Answer();
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) new URL(base + path).openConnection();
            conn.setConnectTimeout(5000);
            conn.setReadTimeout(readTimeout);
            if (body != null) {
                conn.setRequestMethod("POST");
                conn.setRequestProperty("Content-Type", "application/json");
                conn.setDoOutput(true);
                OutputStream out = conn.getOutputStream();
                out.write(body.toString().getBytes("UTF-8"));
                out.close();
            }
            answer.status = conn.getResponseCode();
            InputStream in = answer.status < 400 ? conn.getInputStream() : conn.getErrorStream();
            if (in != null) {
                ByteArrayOutputStream buffer = new ByteArrayOutputStream();
                byte[] chunk = new byte[4096];
                int n;
                while ((n = in.read(chunk)) > 0) {
                    buffer.write(chunk, 0, n);
                }
                in.close();
                answer.json = new JSONObject(buffer.toString("UTF-8"));
            }
        } catch (Exception e) {
            answer.json = null;   // no connection (status 0) or no JSON in the answer
        } finally {
            if (conn != null) {
                conn.disconnect();
            }
        }
        return answer;
    }
}
