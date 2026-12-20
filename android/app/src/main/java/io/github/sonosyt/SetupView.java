package io.github.sonosyt;

import android.content.Context;
import android.text.InputType;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.inputmethod.EditorInfo;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

/** The screen for the server's address: type it in, or search the home network. */
final class SetupView extends ScrollView {
    interface Listener {
        void onConnect(String address);

        void onScan();
    }

    private final EditText address;
    private final TextView status;
    private final Button connect;
    private final Button scan;

    SetupView(Context context, final Listener listener) {
        super(context);
        LinearLayout box = new LinearLayout(context);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(dp(24), dp(32), dp(24), dp(24));

        TextView title = new TextView(context);
        title.setText("Mit sonosyt verbinden");
        title.setTextSize(22);
        box.addView(title);

        TextView hint = new TextView(context);
        hint.setText("Adresse des sonosyt-Servers im Heimnetz (z. B. dein NAS). "
                + "Das Handy muss im selben WLAN sein.");
        hint.setPadding(0, dp(8), 0, dp(16));
        box.addView(hint);

        address = new EditText(context);
        address.setHint("192.168.1.10:" + Links.DEFAULT_PORT);
        address.setSingleLine(true);
        address.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        address.setImeOptions(EditorInfo.IME_ACTION_GO);
        address.setOnEditorActionListener(new TextView.OnEditorActionListener() {
            @Override
            public boolean onEditorAction(TextView v, int actionId, KeyEvent event) {
                listener.onConnect(address.getText().toString());
                return true;
            }
        });
        box.addView(address);

        connect = new Button(context);
        connect.setText("Verbinden");
        connect.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                listener.onConnect(address.getText().toString());
            }
        });
        box.addView(connect);

        scan = new Button(context);
        scan.setText("Im Netzwerk suchen");
        scan.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                listener.onScan();
            }
        });
        box.addView(scan);

        status = new TextView(context);
        status.setPadding(0, dp(16), 0, 0);
        status.setGravity(Gravity.START);
        box.addView(status);

        addView(box);
    }

    /** Shows the screen with a message (or none) and the known address filled in. */
    void show(String message, String currentServer) {
        setVisibility(View.VISIBLE);
        if (currentServer != null && address.getText().length() == 0) {
            address.setText(currentServer);
        }
        setStatus(message == null ? "" : message);
        setBusy(false);
    }

    void setStatus(String text) {
        status.setText(text);
    }

    void setAddress(String text) {
        address.setText(text);
    }

    void setBusy(boolean busy) {
        connect.setEnabled(!busy);
        scan.setEnabled(!busy);
    }

    boolean isShowing() {
        return getVisibility() == View.VISIBLE;
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }
}
