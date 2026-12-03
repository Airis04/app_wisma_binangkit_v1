package com.example.tamu_mobile

import android.app.Activity
import android.content.Intent
import android.os.Bundle

class PaymentReturnActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        if (intent.action == Intent.ACTION_VIEW && intent.dataString == "wismabinangkit://payment/return") {
            // Open the existing task like the launcher. Browser data does not enter Flutter's router.
            packageManager.getLaunchIntentForPackage(packageName)?.let { launchIntent ->
                launchIntent.addFlags(Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)
                startActivity(launchIntent)
            }
        }
        finish()
    }
}
