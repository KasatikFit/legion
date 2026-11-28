package rf.legionsily.tablet

import android.annotation.SuppressLint
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.View
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.ConsoleMessage
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.webkit.WebSettingsCompat
import androidx.webkit.WebViewFeature

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private val isTvApp: Boolean
        get() = BuildConfig.APP_KIND == "tv"
    private val isCoachApp: Boolean
        get() = BuildConfig.APP_KIND == "coach"
    private val useModernEngine: Boolean
        get() = BuildConfig.USE_MODERN_ENGINE

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        if (!isCoachApp) {
            window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
        // Телефон тренера: системные панели видны, клавиатура не перекрывает поля
        WindowCompat.setDecorFitsSystemWindows(window, isCoachApp)
        window.statusBarColor = if (isCoachApp) Color.parseColor("#F4F5F7") else Color.TRANSPARENT
        window.navigationBarColor = if (isCoachApp) Color.parseColor("#FFFFFF") else Color.TRANSPARENT
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P && !isCoachApp) {
            window.attributes = window.attributes.apply {
                layoutInDisplayCutoutMode =
                    WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
            }
        }

        val bg = if (isTvApp) Color.parseColor("#101010") else Color.parseColor("#F4F5F7")

        if (BuildConfig.DEBUG) {
            WebView.setWebContentsDebuggingEnabled(true)
        }

        webView = WebView(this).apply {
            setBackgroundColor(bg)
            setLayerType(View.LAYER_TYPE_HARDWARE, null)
            overScrollMode = View.OVER_SCROLL_NEVER

            configureWebSettings(settings)
            CookieManager.getInstance().setAcceptCookie(true)
            CookieManager.getInstance().setAcceptThirdPartyCookies(this, true)

            isVerticalScrollBarEnabled = false
            isHorizontalScrollBarEnabled = false
            isLongClickable = false
            setOnLongClickListener { true }
            isHapticFeedbackEnabled = false

            webChromeClient = object : WebChromeClient() {
                override fun onConsoleMessage(consoleMessage: ConsoleMessage?): Boolean = true
            }
            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(
                    view: WebView,
                    request: WebResourceRequest
                ): Boolean {
                    val url = request.url ?: return false
                    if (request.isForMainFrame) {
                        if (isAllowedHost(url)) return false
                        view.loadUrl(startUrl())
                        return true
                    }
                    return !isAllowedHost(url)
                }

                @Deprecated("Deprecated in Java")
                override fun shouldOverrideUrlLoading(view: WebView, url: String): Boolean {
                    val uri = Uri.parse(url)
                    if (isAllowedHost(uri)) return false
                    view.loadUrl(startUrl())
                    return true
                }

                override fun onReceivedError(
                    view: WebView,
                    request: WebResourceRequest,
                    error: WebResourceError
                ) {
                    if (!request.isForMainFrame) return
                    showLoadError(
                        view,
                        "Сеть: ${error.description ?: error.errorCode}"
                    )
                }

                @Deprecated("Deprecated in Java")
                override fun onReceivedError(
                    view: WebView,
                    errorCode: Int,
                    description: String?,
                    failingUrl: String?
                ) {
                    showLoadError(view, "Сеть ($errorCode): ${description ?: failingUrl}")
                }

                override fun onPageFinished(view: WebView?, url: String?) {
                    super.onPageFinished(view, url)
                    if (isTvApp) {
                        view?.evaluateJavascript(TV_PAGE_READY_JS, null)
                    }
                }
            }
        }

        setContentView(webView)
        if (!isCoachApp) {
            hideSystemBars()
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (!isTvApp && webView.canGoBack()) {
                    webView.goBack()
                } else {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                }
            }
        })

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState)
        } else {
            // Современный TV: мягкий сброс HTTP-кэша страницы, без полной очистки WebView
            webView.clearCache(isTvApp && !useModernEngine)
            webView.loadUrl(startUrl())
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun configureWebSettings(settings: WebSettings) {
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.databaseEnabled = true
        settings.mediaPlaybackRequiresUserGesture = false
        settings.mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
        settings.useWideViewPort = true
        settings.loadWithOverviewMode = true
        settings.setSupportZoom(false)
        settings.builtInZoomControls = false
        settings.displayZoomControls = false
        settings.allowFileAccess = false
        settings.allowContentAccess = false
        settings.javaScriptCanOpenWindowsAutomatically = false
        settings.setSupportMultipleWindows(false)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            settings.safeBrowsingEnabled = true
        }

        if (isTvApp && useModernEngine) {
            // Свежая HTML-оболочка, статика сайта — по Cache-Control / ?v=
            settings.cacheMode = WebSettings.LOAD_DEFAULT
            settings.userAgentString =
                settings.userAgentString
                    .replace("; wv", "")
                    .replace("; Mobile", "")
                    .replace(" Mobile", "") +
                    " LegionSilyTV/${BuildConfig.VERSION_NAME} LegionEngine/modern"
        } else if (isTvApp) {
            settings.cacheMode = WebSettings.LOAD_NO_CACHE
            settings.userAgentString =
                settings.userAgentString
                    .replace("; Mobile", "")
                    .replace(" Mobile", "") +
                    " LegionSilyTV/${BuildConfig.VERSION_NAME}"
        } else if (isCoachApp) {
            settings.cacheMode = WebSettings.LOAD_DEFAULT
            settings.userAgentString =
                settings.userAgentString + " LegionSilyCoach/${BuildConfig.VERSION_NAME}"
        } else {
            settings.cacheMode = WebSettings.LOAD_DEFAULT
            settings.userAgentString =
                settings.userAgentString + " LegionSilyTablet/${BuildConfig.VERSION_NAME}"
        }

        if (WebViewFeature.isFeatureSupported(WebViewFeature.OFF_SCREEN_PRERASTER)) {
            WebSettingsCompat.setOffscreenPreRaster(settings, true)
        }
        if (WebViewFeature.isFeatureSupported(WebViewFeature.ALGORITHMIC_DARKENING)) {
            WebSettingsCompat.setAlgorithmicDarkeningAllowed(settings, false)
        } else if (WebViewFeature.isFeatureSupported(WebViewFeature.FORCE_DARK)) {
            @Suppress("DEPRECATION")
            WebSettingsCompat.setForceDark(settings, WebSettingsCompat.FORCE_DARK_OFF)
        }
    }

    private fun showLoadError(view: WebView, detail: String) {
        if (!isTvApp && !isCoachApp) return
        val safe = detail
            .replace("&", "&amp;")
            .replace("<", "&lt;")
            .replace(">", "&gt;")
            .replace("\"", "&quot;")
        val title = if (isCoachApp) "Легион · Тренер" else "Легион силы TV"
        val hint = if (isCoachApp) {
            "Не удалось открыть приложение тренера. Проверьте интернет и что на сайте есть /coach-app/."
        } else {
            "Приставка не открыла табло. Проверьте Wi‑Fi и что сайт открывается в браузере приставки."
        }
        val bg = if (isCoachApp) "#f4f5f7" else "#101010"
        val fg = if (isCoachApp) "#1a1a22" else "#f3ebe0"
        val accent = if (isCoachApp) "#c8102e" else "#e8c478"
        val boxBg = if (isCoachApp) "#ffffff" else "#1a1816"
        val border = if (isCoachApp) "#ddd" else "#c48a4a"
        val html = """
            <!DOCTYPE html><html><head>
            <meta charset="utf-8">
            <meta name="viewport" content="width=device-width, initial-scale=1">
            <style>
              html,body{margin:0;background:$bg;color:$fg;font-family:sans-serif;height:100%}
              .box{max-width:720px;margin:12vh auto;padding:28px;border:1px solid $border;border-radius:12px;background:$boxBg}
              h1{font-size:28px;margin:0 0 12px;color:$accent}
              p{font-size:18px;line-height:1.45}
              code{color:$accent;word-break:break-all;font-size:13px}
              .meta{opacity:.7;font-size:14px;margin-top:10px}
              button{margin-top:18px;padding:14px 20px;font-size:18px;border-radius:10px;border:0;background:$accent;color:#fff}
            </style></head><body>
            <div class="box">
              <h1>Нет связи с сайтом</h1>
              <p>$hint</p>
              <p><code>$safe</code></p>
              <p><code>${startUrl()}</code></p>
              <p class="meta">$title ${BuildConfig.VERSION_NAME}</p>
              <button onclick="location.href='${startUrl()}'">Повторить</button>
            </div></body></html>
        """.trimIndent()
        view.loadDataWithBaseURL(startUrl(), html, "text/html", "UTF-8", null)
    }

    private fun startUrl(): String {
        val base = BuildConfig.START_URL
        val sep = if (base.contains('?')) '&' else '?'
        // Планшет: всегда modern (выбор тренера + пароль).
        // TV WebView-fallback: auto (modern/compat по синтаксису).
        val engine = when {
            BuildConfig.APP_KIND == "tablet" || isCoachApp -> "modern"
            useModernEngine -> "auto"
            else -> "compat"
        }
        return "$base${sep}appVer=${BuildConfig.VERSION_CODE}&engine=$engine"
    }

    private fun isAllowedHost(uri: Uri): Boolean {
        val host = uri.host?.lowercase() ?: return false
        val allowed = setOf(
            "xn----etbfnbnfni6a9h.xn--p1ai",
            "легион-силы.рф",
            "www.xn----etbfnbnfni6a9h.xn--p1ai",
        )
        if (host in allowed) return true
        return host.contains("etbfnbnfni6a9h") || host.contains("легион-силы")
    }

    private fun hideSystemBars() {
        val controller = WindowInsetsControllerCompat(window, window.decorView)
        controller.hide(WindowInsetsCompat.Type.systemBars())
        controller.systemBarsBehavior =
            WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        @Suppress("DEPRECATION")
        window.decorView.systemUiVisibility = (
            View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                or View.SYSTEM_UI_FLAG_FULLSCREEN
                or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                or View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
            )
    }

    override fun onResume() {
        super.onResume()
        if (!isCoachApp) {
            hideSystemBars()
        }
        webView.onResume()
    }

    override fun onPause() {
        webView.onPause()
        super.onPause()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
    }

    override fun onDestroy() {
        webView.destroy()
        super.onDestroy()
    }

    companion object {
        private const val TV_PAGE_READY_JS = """
            (function(){
              try {
                document.documentElement.classList.add('ltv-html-tv','ltv-html-native');
                document.documentElement.style.height = '100%';
                if (document.body) {
                  document.body.style.height = '100%';
                  document.body.style.background = '#101010';
                  document.body.classList.add('ltv-native-app');
                }
              } catch (e) {}
            })();
        """
    }
}
