import { appendFileSync, cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const androidManifest = 'android/app/src/main/AndroidManifest.xml'
// RECORD_AUDIO：麦克风录音；MODIFY_AUDIO_SETTINGS：Capacitor 处理 WebView 的
// AUDIO_CAPTURE 权限请求时会一并申请，缺了它 request.grant 永远不会发生，
// getUserMedia 会一直报 NotAllowedError（即使系统设置里已允许麦克风）。
// 回复保活：FOREGROUND_SERVICE + FOREGROUND_SERVICE_DATA_SYNC 才能起 dataSync 前台服务；
// POST_NOTIFICATIONS 用于 Android 13+ 显示常驻通知；WAKE_LOCK 防止 CPU 休眠导致流式请求中断。
const androidPermissions = [
  'android.permission.RECORD_AUDIO',
  'android.permission.MODIFY_AUDIO_SETTINGS',
  'android.permission.FOREGROUND_SERVICE',
  'android.permission.FOREGROUND_SERVICE_DATA_SYNC',
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.WAKE_LOCK',
]

if (existsSync(androidManifest)) {
  let source = readFileSync(androidManifest, 'utf8')
  for (const permission of androidPermissions) {
    if (source.includes(permission)) {
      continue
    }
    source = source.replace(
      /(\s*)<application/,
      (_match, whitespace) =>
        `${whitespace}<uses-permission android:name="${permission}" />${whitespace}<application`
    )
  }
  writeFileSync(androidManifest, source)
}

const androidIcons = 'src-tauri/icons/android'
const androidRes = 'android/app/src/main/res'

if (existsSync(androidIcons) && existsSync(androidRes)) {
  cpSync(androidIcons, androidRes, { recursive: true })
}

// 卡通应用图标：每个候选图标一个 activity-alias，与前端 src/app/appIcons.ts 的 id 一一对应。
// MainActivity 不直接持有 LAUNCHER 入口：禁用正在运行的 Activity 会让最近任务失效，
// 而别名只是入口不是实际组件，禁用别名不影响运行中的 MainActivity。
// V4：安全区版图标使用新组件名，避免桌面继续按旧组件名显示缓存的满幅裁剪图标。
// 默认别名也一起换新，保证升级后至少有一个全新且可用的桌面入口。
const appIconAliases = [
  { alias: '.IconDefaultV4', icon: '@mipmap/ic_launcher', enabled: true },
  { alias: '.IconDeepSeekV4', icon: '@mipmap/ic_icon_deepseek' },
  { alias: '.IconGptV4', icon: '@mipmap/ic_icon_gpt' },
  { alias: '.IconGeminiV4', icon: '@mipmap/ic_icon_gemini' },
  { alias: '.IconDoubaoV4', icon: '@mipmap/ic_icon_doubao' },
]

if (existsSync(androidManifest)) {
  let source = readFileSync(androidManifest, 'utf8')
  if (!source.includes('android:name=".IconDefaultV4"')) {
    // 把 MainActivity 的 LAUNCHER 入口挪给别名
    source = source.replace(
      /\s*<intent-filter>\s*<action android:name="android\.intent\.action\.MAIN" \/>\s*<category android:name="android\.intent\.category\.LAUNCHER" \/>\s*<\/intent-filter>/,
      ''
    )
    const aliases = appIconAliases
      .map(
        ({ alias, icon, enabled }) => `
        <activity-alias
            android:name="${alias}"
            android:enabled="${enabled === true}"
            android:exported="true"
            android:icon="${icon}"
            android:label="@string/app_name"
            android:targetActivity=".MainActivity">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity-alias>`
      )
      .join('')
    // 别名与 MainActivity 平级，插到 </activity> 之后，不能留在 activity 内部
    source = source.replace(/<\/activity>/, `</activity>${aliases}`)
    writeFileSync(androidManifest, source)
  }
}

// 回复保活前台服务声明：dataSync 类型让进程在前台运行，退后台不会被 Cached Apps Freezer 冻结。
if (existsSync(androidManifest)) {
  let source = readFileSync(androidManifest, 'utf8')
  if (!source.includes('ReplyKeepAliveService')) {
    source = source.replace(
      /([\t ]*)<\/application>/,
      (_match, indent) => `${indent}    <service
${indent}        android:name=".ReplyKeepAliveService"
${indent}        android:exported="false"
${indent}        android:foregroundServiceType="dataSync" />
${indent}</application>`
    )
    writeFileSync(androidManifest, source)
  }
}

// 卡通应用图标：assets/icons 下的 webp 生成各密度 mipmap。

// 自适应图标画布 108dp，但桌面只显示中央约 72dp；原图必须缩进 66dp 安全区，
// 让遮罩只裁外圈背景，而不是把满幅原图裁到只剩 72/108。
// 文件名与 manifest 里 alias 的 android:icon 一一对应（ic_icon_{id}）。
const appIconSources = [
  { id: 'deepseek', file: 'DeepSeek-icon.webp' },
  { id: 'gpt', file: 'GPT-icon.webp' },
  { id: 'gemini', file: 'Gemini-icon.webp' },
  { id: 'doubao', file: 'Doubao-icon.webp' },
]
// 普通图标 48dp、自适应前景画布 108dp，按密度换算像素
const appIconDensities = [
  { dir: 'mipmap-mdpi', icon: 48, foreground: 108 },
  { dir: 'mipmap-hdpi', icon: 72, foreground: 162 },
  { dir: 'mipmap-xhdpi', icon: 96, foreground: 216 },
  { dir: 'mipmap-xxhdpi', icon: 144, foreground: 324 },
  { dir: 'mipmap-xxxhdpi', icon: 192, foreground: 432 },
]

if (existsSync(androidRes)) {
  const { default: sharp } = await import('sharp')
  // 外圈要延续原图背景，不能用整图平均色：人物深色区域会把豆包等图标的
  // 浅蓝背景平均成灰紫色，圆角遮罩内就会出现一圈明显的异色边。
  // 只采顶部两角；底部两角可能已经被人物头发或衣服占据。
  const readTopEdgeBackground = async (source) => {
    const { width, height } = await sharp(source).metadata()
    if (!width || !height) {
      throw new Error(`无法读取图标尺寸: ${source}`)
    }
    const size = Math.max(1, Math.round(Math.min(width, height) * 0.08))
    const regions = [
      { left: 0, top: 0 },
      { left: width - size, top: 0 },

    ]
    const samples = await Promise.all(
      regions.map((region) =>
        sharp(source)
          .extract({ ...region, width: size, height: size })
          .resize(1, 1)
          .raw()
          .toBuffer()
      )
    )
    return [0, 1, 2].map((channel) =>
      Math.round(samples.reduce((sum, sample) => sum + sample[channel], 0) / samples.length)
    )
  }
  const colors = []
  for (const { id, file } of appIconSources) {
    const source = join('assets/icons', file)
    if (!existsSync(source)) {
      continue
    }
    const data = await readTopEdgeBackground(source)
    const hex = (value) => value.toString(16).padStart(2, '0')
    colors.push(
      `  <color name="ic_icon_${id}_background">#${hex(data[0])}${hex(data[1])}${hex(data[2])}</color>`
    )
    for (const { dir, icon, foreground } of appIconDensities) {
      const outDir = join(androidRes, dir)
      mkdirSync(outDir, { recursive: true })
      // 普通图标保留完整原图并压平成不透明，供安卓 7 及更早系统使用。
      const background = { r: data[0], g: data[1], b: data[2] }
      await sharp(source)
        .resize(icon, icon)
        .flatten({ background })
        .png()
        .toFile(join(outDir, `ic_icon_${id}.png`))
      // 自适应前景仍是完整 108dp 不透明画布，原图占 66dp 安全宽度。
      // 水平居中，但底部对齐 90dp 的可视区底边，不再垂直居中：标准圆角遮罩内
      // 下边不会露出一圈底色，顶部和左右仍保留安全区，人物也不被拉伸。
      const contentSize = Math.round((foreground * 66) / 108)
      const contentLeft = Math.round((foreground - contentSize) / 2)
      const contentTop = Math.round((foreground * 90) / 108) - contentSize
      const content = await sharp(source)
        .resize(contentSize, contentSize)
        .flatten({ background })
        .png()
        .toBuffer()
      const composed = await sharp({
        create: { width: foreground, height: foreground, channels: 3, background },
      })
        .composite([{ input: content, left: contentLeft, top: contentTop }])
        .png()
        .toBuffer()
      // composite 会补一个值恒为 255 的 alpha 通道；独立流水线移除，避免桌面误判透明边
      await sharp(composed)
        .removeAlpha()
        .png()
        .toFile(join(outDir, `ic_icon_${id}_foreground.png`))
    }
    mkdirSync(join(androidRes, 'mipmap-anydpi-v26'), { recursive: true })
    writeFileSync(
      join(androidRes, 'mipmap-anydpi-v26', `ic_icon_${id}.xml`),
      `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
  <foreground android:drawable="@mipmap/ic_icon_${id}_foreground"/>
  <background android:drawable="@color/ic_icon_${id}_background"/>
</adaptive-icon>
`
    )
  }
  if (colors.length > 0) {
    mkdirSync(join(androidRes, 'values'), { recursive: true })
    writeFileSync(
      join(androidRes, 'values', 'ic_icon_backgrounds.xml'),
      `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n${colors.join('\n')}\n</resources>\n`
    )
  }
}

// 显式声明 adjustResize：未声明时系统默认 ADJUST_UNSPECIFIED，会按页面/输入法动态选
// adjustPan（整窗上移）或 adjustResize，与页面侧处理叠加会把输入框顶到很高。
// 配合 MainActivity 的 decorFitsSystemWindows(false)，API 30+ 永远不会 pan 窗口，
// 只派发标准的 IME insets 与动画帧。
if (existsSync(androidManifest)) {
  let source = readFileSync(androidManifest, 'utf8')
  const updated = source.replace(
    /<activity\b(?=[^>]*android:name="\.MainActivity")[^>]*>/,
    (tag) => {
      if (/android:windowSoftInputMode="[^"]*"/.test(tag)) {
        return tag.replace(
          /android:windowSoftInputMode="[^"]*"/,
          'android:windowSoftInputMode="adjustResize"'
        )
      }
      return tag.replace(/>$/, ' android:windowSoftInputMode="adjustResize">')
    }
  )
  if (updated !== source) {
    writeFileSync(androidManifest, updated)
  }
}

// 全面屏适配：声明应用自己处理状态栏与手势条，并把真实安全区交给页面。
// WebView 的 env(safe-area-inset-*) 在安卓上大多返回 0（尤其是底部导航栏），
// 所以由原生读出 WindowInsets，通过 SystemBars 接口和 window.__applySystemInsets 下发。
const mainActivitySource = (packageName) => `package ${packageName};

import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ComponentName;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.database.Cursor;
import android.graphics.Color;
import android.graphics.Rect;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.MediaStore;

import android.provider.OpenableColumns;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.widget.FrameLayout;
import androidx.annotation.NonNull;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsAnimationCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * 全面屏适配：状态栏与导航栏全透明、页面铺满整屏，
 * 安全区尺寸由页面自己读取，页面底部抬高、顶部压低。
 */
public class MainActivity extends BridgeActivity {

  private int safeTop = 0;
  private int safeBottom = 0;
  private int pageSafeBottom = 0;
  private FrameLayout content;
  private View contentChild;
  /** 最近一次读取并钳制后的键盘高度（物理 px） */
  private int lastImePx = 0;
  /** 最近一次实际下发给页面的键盘高度（CSS px），-1 表示尚未下发 */
  private int lastDispatchedKeyboardCss = -1;
  /** 是否为键盘缩小 WebView 高度（主输入框 / 平板默认 true；非主输入框由页面切为 false） */
  private boolean resizeForKeyboard = true;
  /** 是否正在执行 IME 动画：动画期间由 onProgress 逐帧驱动，跳过 onApplyWindowInsets 的跳变 */
  private boolean imeAnimating = false;
  /** 一旦观察到设备派发过标准 IME insets（>0），就不再退回 getWindowVisibleDisplayFrame 反推 */
  private boolean hasRealImeInsets = false;
  private final Rect visibleRect = new Rect();
  private final int[] windowLocation = new int[2];
  /** 系统文档选择器（SAF）的请求码 */
  private static final int REQUEST_PICK_DOCUMENTS = 0x4d31;
  /** 系统「保存到」对话框（SAF 创建文档）的请求码 */
  private static final int REQUEST_SAVE_DOCUMENT = 0x4d32;
  /** 原生拍照（系统相机）的请求码 */
  private static final int REQUEST_TAKE_PHOTO = 0x4d33;
  /** 通知权限请求码（Android 13+ 常驻通知需要运行时授权） */
  private static final int REQUEST_NOTIFICATIONS = 0x4d34;
  /** 选中的文件先复制到应用缓存，页面读成 Blob 后立即删掉 */
  private static final String ATTACHMENT_CACHE_DIR = "attachments";
  /** 导出时待复制的缓存 ZIP 路径，用户选定保存位置后由它复制过去 */
  private String pendingExportPath = null;
  /** 拍照输出到缓存的文件路径，拍完回传页面 */
  private String pendingPhotoPath = null;
  /** 相机若写进 MediaStore，这里保存 content uri，拍完再复制回缓存并删除媒体记录 */
  private String pendingPhotoUri = null;
  /** 桌面图标别名：与 manifest 里注入的 activity-alias 一一对应，「default」是默认图标 */
  private static final String[][] APP_ICON_ALIASES = {
    {"default", ".IconDefaultV4"},
    {"deepseek", ".IconDeepSeekV4"},
    {"gpt", ".IconGptV4"},
    {"gemini", ".IconGeminiV4"},
    {"doubao", ".IconDoubaoV4"},
  };
  /** 页面只写入待切换项；真正修改桌面入口延迟到 onStop，避免前台任务被桌面关闭 */
  private String pendingAppIcon = null;

  @Override
  @SuppressWarnings("deprecation")
  protected void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);

    Window window = getWindow();
    WindowCompat.setDecorFitsSystemWindows(window, false);
    window.setStatusBarColor(Color.TRANSPARENT);
    window.setNavigationBarColor(Color.TRANSPARENT);
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
      WindowManager.LayoutParams attributes = window.getAttributes();
      attributes.layoutInDisplayCutoutMode =
          WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
      window.setAttributes(attributes);
    }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      // 去掉手势条后面的半透明遮罩，页面底色才能连成一片
      window.setStatusBarContrastEnforced(false);
      window.setNavigationBarContrastEnforced(false);
    }
    // 显式使用 adjustResize：配合 decorFitsSystemWindows(false)，API 30+ 不会整窗 pan，
    // 只派发标准的 IME insets 与动画帧。键盘高度统一由原生通过 content.paddingBottom 处理，
    // 并在向下透传给 WebView 前剥离 IME insets，避免 WebView/JS 双重扣减。
    window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);

    WebView webView = getBridge() == null ? null : getBridge().getWebView();
    if (webView != null) {
      webView.addJavascriptInterface(new SystemBars(), "SystemBars");
      webView.getSettings().setSupportZoom(false);
      webView.getSettings().setBuiltInZoomControls(false);
      webView.getSettings().setDisplayZoomControls(false);
      // 跟随系统「字体大小」；WebView 自己默认固定在 100%
      webView
          .getSettings()
          .setTextZoom(Math.round(getResources().getConfiguration().fontScale * 100));
      // 首次布局时页面还没就绪，补发一次
      webView.postDelayed(this::dispatchLayout, 1000);
    }

    content = (FrameLayout) window.getDecorView().findViewById(android.R.id.content);
    contentChild = content.getChildAt(0);
    boolean isNight =
        (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
            == Configuration.UI_MODE_NIGHT_YES;
    applyBackgroundColor(isNight);
    if (contentChild != null) {
      // 仅用于不派发 WindowInsetsAnimation / 标准 IME insets 的老系统与特殊 ROM 兜底
      contentChild
          .getViewTreeObserver()
          .addOnGlobalLayoutListener(
              () -> {
                if (!imeAnimating) {
                  applyKeyboardPx(readImePx(null), true);
                }
              });
    }

    ViewCompat.setOnApplyWindowInsetsListener(
        content,
        (view, insets) -> {
          int prevSafeTop = safeTop;
          safeTop =
              toCssPixels(
                  insets
                      .getInsets(
                          WindowInsetsCompat.Type.systemBars()
                              | WindowInsetsCompat.Type.displayCutout())
                      .top);
          safeBottom = toCssPixels(insets.getInsets(WindowInsetsCompat.Type.systemBars()).bottom);
          int imeBottom = insets.getInsets(WindowInsetsCompat.Type.ime()).bottom;
          if (imeBottom > 0) {
            hasRealImeInsets = true;
          }
          if (!imeAnimating) {
            applyKeyboardPx(readImePx(insets), true);
          }
          if (safeTop != prevSafeTop) {
            dispatchLayout();
          }
          // 剥离 IME insets 再交给 WebView，由原生作为唯一高度权威，杜绝双重扣减
          WindowInsetsCompat stripped = stripImeInsets(insets);
          WindowInsets raw = stripped.toWindowInsets();
          if (raw != null) {
            view.onApplyWindowInsets(raw);
          }
          return stripped;
        });

    ViewCompat.setWindowInsetsAnimationCallback(
        content,
        new WindowInsetsAnimationCompat.Callback(
            WindowInsetsAnimationCompat.Callback.DISPATCH_MODE_STOP) {
          @Override
          public void onPrepare(@NonNull WindowInsetsAnimationCompat animation) {
            super.onPrepare(animation);
            if ((animation.getTypeMask() & WindowInsetsCompat.Type.ime()) != 0) {
              imeAnimating = true;
            }
          }

          @NonNull
          @Override
          public WindowInsetsAnimationCompat.BoundsCompat onStart(
              @NonNull WindowInsetsAnimationCompat animation,
              @NonNull WindowInsetsAnimationCompat.BoundsCompat bounds) {
            if ((animation.getTypeMask() & WindowInsetsCompat.Type.ime()) != 0) {
              imeAnimating = true;
            }
            return super.onStart(animation, bounds);
          }

          @NonNull
          @Override
          public WindowInsetsCompat onProgress(
              @NonNull WindowInsetsCompat insets,
              @NonNull List<WindowInsetsAnimationCompat> runningAnimations) {
            for (WindowInsetsAnimationCompat anim : runningAnimations) {
              if ((anim.getTypeMask() & WindowInsetsCompat.Type.ime()) != 0) {
                int imeBottom = insets.getInsets(WindowInsetsCompat.Type.ime()).bottom;
                if (imeBottom > 0) {
                  hasRealImeInsets = true;
                }
                applyKeyboardPx(clampImePx(imeBottom), false);
                break;
              }
            }
            return stripImeInsets(insets);
          }

          @Override
          public void onEnd(@NonNull WindowInsetsAnimationCompat animation) {
            super.onEnd(animation);
            if ((animation.getTypeMask() & WindowInsetsCompat.Type.ime()) != 0) {
              imeAnimating = false;
              applyKeyboardPx(readImePx(null), true);
            }
          }
        });
  }

  /** BridgeActivity 里的 onResume 是 public，重写时不能收窄访问级别。 */
  @Override
  public void onResume() {
    super.onResume();
    // 从后台回来时视口可能变了（分屏、旋转），重新对齐一次
    imeAnimating = false;
    applyKeyboardPx(readImePx(null), true);
    dispatchLayout();
  }

  /** BridgeActivity.onStop 也是 public，覆写时不能收窄为 protected。 */
  @Override
  public void onStop() {
    super.onStop();
    if (pendingAppIcon == null) {
      return;
    }
    String icon = pendingAppIcon;
    pendingAppIcon = null;
    applyAppIcon(icon);
  }

  /**
   * 系统返回键 / 返回手势：先让页面按「设置 → 搜索结果 → 对话列表」逐层关闭，
   * 页面返回 false（已经回到主界面）才退出应用。
   */
  @Override
  @SuppressWarnings("deprecation")
  public void onBackPressed() {
    WebView webView = getBridge() == null ? null : getBridge().getWebView();
    if (webView == null) {
      super.onBackPressed();
      return;
    }
    webView.evaluateJavascript(
        "window.__handleSystemBack?window.__handleSystemBack():false",
        handled -> {
          if (!"true".equals(handled)) {
            runOnUiThread(this::exitApp);
          }
        });
  }

  private void exitApp() {
    super.onBackPressed();
  }

  /**
   * 文件入口走 SAF：系统文档选择器把用户主动选中的 URI 单次授权给应用，
   * 不需要存储权限，也不会触发厂商的「读取文件」拦截。
   */
  @Override
  protected void onActivityResult(int requestCode, int resultCode, Intent data) {
    if (requestCode == REQUEST_TAKE_PHOTO) {
      finishNativePhoto(resultCode);
      return;
    }
    if (requestCode == REQUEST_SAVE_DOCUMENT) {
      String source = pendingExportPath;
      pendingExportPath = null;
      if (resultCode != RESULT_OK || data == null || data.getData() == null || source == null) {
        notifyDocumentSaveCancelled();
        return;
      }
      copyExportToUri(source, data.getData());
      return;
    }
    if (requestCode != REQUEST_PICK_DOCUMENTS) {
      super.onActivityResult(requestCode, resultCode, data);
      return;
    }
    if (resultCode != RESULT_OK || data == null) {
      // 用户取消：回空数组，页面不会触发回退
      notifyDocumentsPicked("[]");
      return;
    }
    ArrayList<Uri> uris = collectDocumentUris(data);
    new Thread(
            () -> {
              String json = copyDocumentsToCache(uris).toString();
              runOnUiThread(() -> notifyDocumentsPicked(json));
            })
        .start();
  }

  private ArrayList<Uri> collectDocumentUris(Intent data) {
    ArrayList<Uri> uris = new ArrayList<>();
    ClipData clip = data.getClipData();
    if (clip != null) {
      for (int index = 0; index < clip.getItemCount(); index++) {
        Uri uri = clip.getItemAt(index).getUri();
        if (uri != null) {
          uris.add(uri);
        }
      }
      return uris;
    }
    if (data.getData() != null) {
      uris.add(data.getData());
    }
    return uris;
  }

  /** 复制到应用缓存，页面用 convertFileSrc 读成 Blob 后立即删掉副本 */
  private JSONArray copyDocumentsToCache(ArrayList<Uri> uris) {
    JSONArray items = new JSONArray();
    File dir = new File(getCacheDir(), ATTACHMENT_CACHE_DIR);
    if (!dir.exists() && !dir.mkdirs()) {
      return items;
    }
    for (Uri uri : uris) {
      InputStream input = null;
      try {
        String name = queryDisplayName(uri);
        String mime = getContentResolver().getType(uri);
        File out = new File(dir, System.currentTimeMillis() + "-" + sanitizeFileName(name));
        input = getContentResolver().openInputStream(uri);
        if (input == null) {
          continue;
        }
        try (OutputStream output = new FileOutputStream(out)) {
          byte[] buffer = new byte[64 * 1024];
          int read;
          while ((read = input.read(buffer)) != -1) {
            output.write(buffer, 0, read);
          }
        }
        JSONObject item = new JSONObject();
        item.put("name", name);
        item.put("mime", mime == null ? "" : mime);
        item.put("size", out.length());
        item.put("path", out.getAbsolutePath());
        items.put(item);
      } catch (Exception ignored) {
        // 单个文件读不出来不影响其它已选文件
      } finally {
        if (input != null) {
          try {
            input.close();
          } catch (Exception ignored) {
            // 关闭失败可以忽略
          }
        }
      }
    }
    return items;
  }

  /** 用户选好保存位置后，把缓存里的 ZIP 原样复制过去（全程在原生层，不经过页面 base64） */
  private void copyExportToUri(String sourcePath, Uri target) {
    new Thread(
            () -> {
              boolean ok = true;
              Uri source = Uri.parse(sourcePath);
              String path = "file".equals(source.getScheme()) ? source.getPath() : sourcePath;
              try (InputStream input = new FileInputStream(new File(path));
                  OutputStream output = getContentResolver().openOutputStream(target, "wt")) {
                if (output == null) {
                  throw new IllegalStateException("No output stream for export target");
                }
                byte[] buffer = new byte[64 * 1024];
                int read;
                while ((read = input.read(buffer)) != -1) {
                  output.write(buffer, 0, read);
                }
              } catch (Exception error) {
                ok = false;
              }
              final boolean saved = ok;
              runOnUiThread(
                  () -> {
                    if (saved) {
                      notifyDocumentSaved();
                    } else {
                      notifyDocumentSaveFailed();
                    }
                  });
            })
        .start();
  }

  private String queryDisplayName(Uri uri) {
    String name = uri.getLastPathSegment();
    try (Cursor cursor =
        getContentResolver()
            .query(uri, new String[] {OpenableColumns.DISPLAY_NAME}, null, null, null)) {
      if (cursor != null && cursor.moveToFirst()) {
        int index = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
        if (index >= 0) {
          String value = cursor.getString(index);
          if (value != null && !value.isEmpty()) {
            name = value;
          }
        }
      }
    } catch (Exception ignored) {
      // 部分 provider 不支持查询，退回 URI 末段
    }
    return name == null || name.isEmpty() ? "attachment" : name;
  }

  /** 文件名只用于缓存目录，去掉路径分隔符与 .. 防止越界 */
  private String sanitizeFileName(String name) {
    return name.replace("/", "_").replace("\\\\", "_").replace("..", "_");
  }

  /** 物理像素换算成页面用的 CSS 像素（等于 dp）。 */
  private int toCssPixels(int pixels) {
    return Math.round(pixels / getResources().getDisplayMetrics().density);
  }

  private int dpToPx(int dp) {
    return Math.round(dp * getResources().getDisplayMetrics().density);
  }

  /**
   * 剥离 IME insets（只保留状态栏 / 导航栏 / 刘海），再透传给 WebView。
   * 注意不能对 Type.ime() 调 setInsetsIgnoringVisibility，AndroidX 会抛 IllegalArgumentException。
   */
  private WindowInsetsCompat stripImeInsets(@NonNull WindowInsetsCompat insets) {
    return new WindowInsetsCompat.Builder(insets)
        .setInsets(WindowInsetsCompat.Type.ime(), Insets.NONE)
        .setVisible(WindowInsetsCompat.Type.ime(), false)
        .build();
  }

  /**
   * 原生统一管理键盘高度（物理 px）：
   * - 主输入框 / 平板：把 imePx 设为 content.paddingBottom，WebView 高度精准贴合键盘顶部；
   *   动画期间由 WindowInsetsAnimationCompat.onProgress 逐帧驱动，与系统键盘完全同步。
   * - 非主输入框（手机端搜索/重命名/设置/编辑消息）：paddingBottom 锁为 0（WebView 保持整屏），
   *   只把高度通过 __applyKeyboardHeight 下发给前端 --app-keyboard-cover 供浮层滚动避让。
   *
   * dispatchToJs=false 表示动画帧（onProgress）：只做原生 setPadding，零 JS 通信——
   * 动画期间每帧 evaluateJavascript 会让前端每帧写 CSS 变量触发全文档重排，
   * 长对话 + WebView 从后台恢复渲染管线时直接掉帧。
   * pageSafeBottom 与键盘高度只在动画结束（onEnd）等离散事件下发时校准一次；
   * 弹出动画期间 --safe-bottom 暂留旧值（最多差手势条高度），onEnd 校准后归位。
   */
  private void applyKeyboardPx(int imePx, boolean dispatchToJs) {
    int clamped = Math.max(0, imePx);
    lastImePx = clamped;
    int targetPadding = resizeForKeyboard ? clamped : 0;
    if (content != null && content.getPaddingBottom() != targetPadding) {
      content.setPadding(
          content.getPaddingLeft(),
          content.getPaddingTop(),
          content.getPaddingRight(),
          targetPadding);
    }
    if (dispatchToJs) {
      int nextSafeBottom =
          resizeForKeyboard ? Math.max(0, safeBottom - toCssPixels(targetPadding)) : safeBottom;
      if (nextSafeBottom != pageSafeBottom) {
        pageSafeBottom = nextSafeBottom;
        dispatchLayout();
      }
      int kbCss = toCssPixels(clamped);
      if (kbCss != lastDispatchedKeyboardCss) {
        lastDispatchedKeyboardCss = kbCss;
        dispatchKeyboard(kbCss);
      }
    }
  }

  /**
   * 读取当前键盘高度（物理 px）。
   * 优先使用标准 IME insets；一旦观察到设备派发过 >0 的 IME insets，就始终信任它
   * （包括动画中的中间值和收起时的 0），绝不再退回 getWindowVisibleDisplayFrame 反推。
   * 兜底分支统一屏幕坐标系（windowLocation[1] + rootView.getHeight() - visibleRect.bottom），
   * 兼容平板分屏 / 悬浮窗。
   */
  private int readImePx(WindowInsetsCompat incomingInsets) {
    if (contentChild == null) {
      return 0;
    }
    WindowInsetsCompat rootInsets =
        incomingInsets != null ? incomingInsets : ViewCompat.getRootWindowInsets(contentChild);
    int imePx = rootInsets != null ? rootInsets.getInsets(WindowInsetsCompat.Type.ime()).bottom : 0;
    if (imePx > 0) {
      hasRealImeInsets = true;
      return clampImePx(imePx);
    }
    if (hasRealImeInsets) {
      return 0;
    }
    View rootView = contentChild.getRootView();
    rootView.getWindowVisibleDisplayFrame(visibleRect);
    rootView.getLocationOnScreen(windowLocation);
    int windowBottomOnScreen = windowLocation[1] + rootView.getHeight();
    int covered = Math.max(0, windowBottomOnScreen - visibleRect.bottom);
    return covered >= dpToPx(120) ? clampImePx(covered) : 0;
  }

  /** 上限钳制（全部使用物理 px）：不超过窗口的 60%，且至少给顶部留出 120dp */
  private int clampImePx(int imePx) {
    if (content == null && contentChild == null) {
      return Math.max(0, imePx);
    }
    int windowHeight =
        content != null && content.getHeight() > 0
            ? content.getHeight()
            : contentChild.getRootView().getHeight();
    if (windowHeight <= 0) {
      return Math.max(0, imePx);
    }
    int maxPx = Math.min(windowHeight - dpToPx(120), windowHeight * 3 / 5);
    return Math.max(0, Math.min(imePx, Math.max(0, maxPx)));
  }

  /** 把键盘高度（CSS px）下发给页面，供非主输入框避让使用。 */
  private void dispatchKeyboard(int keyboardCss) {
    WebView webView = getBridge() == null ? null : getBridge().getWebView();
    if (webView == null) {
      return;
    }
    String js =
        "window.__applyKeyboardHeight&&window.__applyKeyboardHeight(" + keyboardCss + ")";
    webView.post(() -> webView.evaluateJavascript(js, null));
  }

  private void dispatchLayout() {
    WebView webView = getBridge() == null ? null : getBridge().getWebView();
    if (webView == null) {
      return;
    }
    int fontWeightAdjustment = 0;
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      int value = getResources().getConfiguration().fontWeightAdjustment;
      // FONT_WEIGHT_ADJUSTMENT_UNDEFINED 的取值是 Integer.MAX_VALUE
      if (value != Integer.MAX_VALUE) {
        fontWeightAdjustment = value;
      }
    }
    String script =
        "window.__applySystemInsets&&window.__applySystemInsets("
            + safeTop
            + ", "
            + pageSafeBottom
            + ");"
            + "window.__applyFontWeight&&window.__applyFontWeight("
            + fontWeightAdjustment
            + ")";
    webView.post(() -> webView.evaluateJavascript(script, null));
  }

  /** 系统里没有能打开该文件的应用时通知页面，用页面语言提示 */
  private void notifyFileOpenFailed() {
    WebView webView = getBridge() == null ? null : getBridge().getWebView();
    if (webView == null) {
      return;
    }
    webView.post(
        () ->
            webView.evaluateJavascript(
                "window.__fileOpenFailed&&window.__fileOpenFailed()", null));
  }

  /** 原生文档选择完成，把缓存路径列表交给页面 */
  private void notifyDocumentsPicked(String json) {
    WebView webView = getBridge() == null ? null : getBridge().getWebView();
    if (webView == null) {
      return;
    }
    webView.post(
        () ->
            webView.evaluateJavascript(
                "window.__nativeDocumentsPicked&&window.__nativeDocumentsPicked(" + json + ")",
                null));
  }

  /** 系统里既没有 SAF 也没有内容选择器时通知页面，由页面回退到 <input> */
  private void notifyDocumentsUnavailable() {
    WebView webView = getBridge() == null ? null : getBridge().getWebView();
    if (webView == null) {
      return;
    }
    webView.post(
        () ->
            webView.evaluateJavascript(
                "window.__nativeDocumentsUnavailable&&window.__nativeDocumentsUnavailable()",
                null));
  }

  /** 导出保存结果统一走这里回调页面 */
  /** 相机返回后把缓存照片交给页面；取消、文件为空分别回调 */
  private void finishNativePhoto(int resultCode) {
    String path = pendingPhotoPath;
    String uri = pendingPhotoUri;
    pendingPhotoPath = null;
    pendingPhotoUri = null;
    if (resultCode != RESULT_OK || path == null) {
      notifyPhotoCancelled();
      return;
    }
    File file = new File(path);
    if (uri != null) {
      // 相机写进了 MediaStore：先复制回缓存，再删掉刚插入的媒体记录
      if (!copyUriToFile(uri, file)) {
        notifyPhotoFailed();
        return;
      }
      try {
        getContentResolver().delete(Uri.parse(uri), null, null);
      } catch (Exception ignored) {
        // 删除媒体记录失败不影响本次拍照
      }
    }
    if (!file.exists() || file.length() <= 0) {
      file.delete();
      notifyPhotoFailed();
      return;
    }
    try {
      JSONObject item = new JSONObject();
      item.put("name", file.getName());
      item.put("mime", "image/jpeg");
      item.put("size", file.length());
      item.put("path", file.getAbsolutePath());
      notifyPhotoPicked(item.toString());
    } catch (Exception error) {
      notifyPhotoFailed();
    }
  }

  /** 先 FileProvider 输出缓存文件；不支持时退回 MediaStore，拍完再复制回缓存 */
  private Uri createPhotoOutputUri() {
    File dir = new File(getCacheDir(), ATTACHMENT_CACHE_DIR);
    if (!dir.exists() && !dir.mkdirs()) {
      return null;
    }
    File output = new File(dir, "photo-" + System.currentTimeMillis() + ".jpg");
    pendingPhotoPath = output.getAbsolutePath();
    pendingPhotoUri = null;
    try {
      return FileProvider.getUriForFile(
          MainActivity.this, getPackageName() + ".fileprovider", output);
    } catch (Exception ignored) {
      // 兼容层可能不认 FileProvider，改用 MediaStore 输出
    }
    try {
      ContentValues values = new ContentValues();
      values.put(MediaStore.Images.Media.DISPLAY_NAME, output.getName());
      values.put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
      Uri uri = getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
      if (uri != null) {
        pendingPhotoUri = uri.toString();
        return uri;
      }
    } catch (Exception ignored) {
      // 无法创建输出位置
    }
    pendingPhotoPath = null;
    return null;
  }

  private boolean copyUriToFile(String uriText, File target) {
    try (InputStream input = getContentResolver().openInputStream(Uri.parse(uriText));
        OutputStream output = new FileOutputStream(target)) {
      if (input == null) {
        return false;
      }
      byte[] buffer = new byte[64 * 1024];
      int read;
      while ((read = input.read(buffer)) != -1) {
        output.write(buffer, 0, read);
      }
      return true;
    } catch (Exception error) {
      return false;
    }
  }

  private void notifyPhotoPicked(String json) {
    notifyPage("window.__nativePhotoPicked&&window.__nativePhotoPicked(" + json + ")");
  }

  private void notifyPhotoCancelled() {
    notifyPage("window.__nativePhotoCancelled&&window.__nativePhotoCancelled()");
  }

  private void notifyPhotoFailed() {
    notifyPage("window.__nativePhotoFailed&&window.__nativePhotoFailed()");
  }

  private void notifyPhotoUnavailable() {
    notifyPage("window.__nativePhotoUnavailable&&window.__nativePhotoUnavailable()");
  }

  private void notifyPage(String script) {
    WebView webView = getBridge() == null ? null : getBridge().getWebView();
    if (webView == null) {
      return;
    }
    webView.post(() -> webView.evaluateJavascript(script, null));
  }

  private void notifyDocumentSaved() {
    notifyPage("window.__nativeDocumentSaved&&window.__nativeDocumentSaved()");
  }

  private void notifyDocumentSaveCancelled() {
    notifyPage("window.__nativeDocumentSaveCancelled&&window.__nativeDocumentSaveCancelled()");
  }

  private void notifyDocumentSaveFailed() {
    notifyPage("window.__nativeDocumentSaveFailed&&window.__nativeDocumentSaveFailed()");
  }

  private void notifyDocumentSaveUnavailable() {
    notifyPage("window.__nativeDocumentSaveUnavailable&&window.__nativeDocumentSaveUnavailable()");
  }

  /** 与页面 --dsw-alias-bg-base 对齐，避免键盘圆角外侧露出异色背景 */
  private void applyBackgroundColor(boolean dark) {
    int bg = dark ? Color.rgb(21, 21, 23) : Color.WHITE;
    getWindow().getDecorView().setBackgroundColor(bg);
    if (content != null) {
      content.setBackgroundColor(bg);
    }
  }

  private void applyIconTheme(boolean dark) {
    applyBackgroundColor(dark);
    WindowInsetsControllerCompat controller =
        WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
    controller.setAppearanceLightStatusBars(!dark);
    controller.setAppearanceLightNavigationBars(!dark);
  }

  /**
   * 切换桌面图标：只在 onStop 调用，避免部分桌面/ROM 在当前入口被禁用时关闭前台任务。
   * 先启用目标别名、再禁用其余，任何时刻桌面都保留一个入口；无变化的组件不重复设置。
   */
  private void applyAppIcon(String icon) {
    String target = "default";
    for (String[] entry : APP_ICON_ALIASES) {
      if (entry[0].equals(icon)) {
        target = entry[0];
      }
    }
    for (String[] entry : APP_ICON_ALIASES) {
      if (entry[0].equals(target)) {
        setIconAliasEnabled(entry[1], true, entry[0].equals("default"));
      }
    }
    for (String[] entry : APP_ICON_ALIASES) {
      if (!entry[0].equals(target)) {
        setIconAliasEnabled(entry[1], false, entry[0].equals("default"));
      }
    }
  }

  private void setIconAliasEnabled(String alias, boolean enabled, boolean enabledByDefault) {
    ComponentName component = new ComponentName(getPackageName(), getPackageName() + alias);
    PackageManager manager = getPackageManager();
    int current = manager.getComponentEnabledSetting(component);
    boolean currentlyEnabled =
        current == PackageManager.COMPONENT_ENABLED_STATE_ENABLED
            || (current == PackageManager.COMPONENT_ENABLED_STATE_DEFAULT && enabledByDefault);
    if (currentlyEnabled == enabled) {
      return;
    }
    // DONT_KILL_APP 请求系统保留进程；部分厂商桌面仍可能重建任务，所以切换必须放在后台。
    manager.setComponentEnabledSetting(
        component,
        enabled
            ? PackageManager.COMPONENT_ENABLED_STATE_ENABLED
            : PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
        PackageManager.DONT_KILL_APP);
  }

  /** 页面通过 window.SystemBars 读取安全区、同步系统栏图标明暗。 */
  public class SystemBars {

    @JavascriptInterface
    public String getInsets() {
      return "{\\"top\\":"
          + safeTop
          + ",\\"bottom\\":"
          + pageSafeBottom

          + "}";
    }

    @JavascriptInterface
    public void setDarkIcons(boolean dark) {
      runOnUiThread(() -> applyIconTheme(dark));
    }

    /** 切换键盘避让模式：true = 原生缩小 WebView（主输入框/平板），false = 保持整屏只下发高度（非主输入框） */
    @JavascriptInterface
    public void setResizeForKeyboard(boolean enabled) {
      runOnUiThread(
          () -> {
            if (resizeForKeyboard == enabled) {
              return;
            }
            resizeForKeyboard = enabled;
            applyKeyboardPx(lastImePx, true);
          });
    }

    /** 卡通应用图标插件：记录目标图标，返回桌面进入 onStop 后再真正切换 */
    @JavascriptInterface
    public void setAppIcon(String icon) {
      runOnUiThread(() -> pendingAppIcon = icon);
    }

    /** 页面里 window.open 打不开外部链接，交给系统浏览器 */
    @JavascriptInterface
    public void openExternal(String url) {
      runOnUiThread(
          () -> {
            try {
              Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
              intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
              startActivity(intent);
            } catch (Exception ignored) {
              // 没有能处理该链接的应用时保持安静
            }
          });
    }

    /** 把缓存里的附件交给系统默认应用打开（Word、WPS、PDF 阅读器等） */
    @JavascriptInterface
    public void openFile(String uri, String mimeType) {
      runOnUiThread(
          () -> {
            try {
              Uri parsed = Uri.parse(uri);
              Uri target = parsed;
              if ("file".equals(parsed.getScheme())) {
                File file = new File(parsed.getPath());
                target =
                    FileProvider.getUriForFile(
                        MainActivity.this, getPackageName() + ".fileprovider", file);
              }
              Intent intent = new Intent(Intent.ACTION_VIEW);
              intent.setDataAndType(target, mimeType);
              intent.addFlags(
                  Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
              startActivity(intent);
            } catch (Exception error) {
              notifyFileOpenFailed();
            }
          });
    }

    /** 打开系统文档选择器（SAF）；没有 DocumentsUI 时退到 ACTION_GET_CONTENT */
    @JavascriptInterface
    public void pickDocuments() {
      runOnUiThread(
          () -> {
            Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType("*/*");
            intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
            try {
              startActivityForResult(intent, REQUEST_PICK_DOCUMENTS);
              return;
            } catch (ActivityNotFoundException ignored) {
              // 极少数裁剪 ROM 没有 DocumentsUI
            }
            Intent fallback = new Intent(Intent.ACTION_GET_CONTENT);
            fallback.addCategory(Intent.CATEGORY_OPENABLE);
            fallback.setType("*/*");
            fallback.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
            try {
              startActivityForResult(fallback, REQUEST_PICK_DOCUMENTS);
              return;
            } catch (ActivityNotFoundException ignored) {
              notifyDocumentsUnavailable();
            }
          });
    }

    /** 页面读完缓存副本后调用，避免大文件在缓存里堆积 */
    @JavascriptInterface
    public void deleteCachedDocument(String path) {
      File dir = new File(getCacheDir(), ATTACHMENT_CACHE_DIR);
      File file = new File(path);
      try {
        String dirPrefix = dir.getCanonicalPath() + File.separator;
        if (file.getCanonicalPath().startsWith(dirPrefix)) {
          file.delete();
        }
      } catch (Exception ignored) {
        // 路径不合法时不处理
      }
    }

    /** 拍照：由原生直接发起系统相机，卓易通等兼容层才会把它映射到相机而不是相册 */
    @JavascriptInterface
    public void takePhoto() {
      runOnUiThread(
          () -> {
            Intent intent = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
            Uri output = createPhotoOutputUri();
            if (output == null) {
              notifyPhotoUnavailable();
              return;
            }
            intent.putExtra(MediaStore.EXTRA_OUTPUT, output);
            intent.addFlags(
                Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            try {
              // 不先用 resolveActivity 判断：卓易通等兼容层会让它返回 null，但实际能启动相机
              startActivityForResult(intent, REQUEST_TAKE_PHOTO);
            } catch (ActivityNotFoundException error) {
              pendingPhotoPath = null;
              pendingPhotoUri = null;
              notifyPhotoUnavailable();
            }
          });
    }

    /** 导出完成后让用户在系统「保存到」对话框里选位置（含 Documents），零存储权限 */
    @JavascriptInterface
    public void saveDocument(String sourcePath, String name) {
      runOnUiThread(
          () -> {
            Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType("application/zip");
            intent.putExtra(Intent.EXTRA_TITLE, name);
            // 把系统「保存到」对话框的初始位置建议为 Documents（部分 ROM 可能忽略）。
            // 用字符串 key + Uri.parse，避免依赖 EXTRA_INITIAL_URI / DocumentsContract 常量在低 compileSdk 下找不到。
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
              intent.putExtra(
                  "android.intent.extra.INITIAL_URI",
                  Uri.parse(
                      "content://com.android.externalstorage.documents/document/primary%3ADocuments"));
            }
            pendingExportPath = sourcePath;
            try {
              startActivityForResult(intent, REQUEST_SAVE_DOCUMENT);
            } catch (ActivityNotFoundException ignored) {
              pendingExportPath = null;
              notifyDocumentSaveUnavailable();
            }
          });
    }

    /** 回复开始：启动前台服务，退后台时进程不被冻结，流式请求不会中断。 */
    @JavascriptInterface
    public void startReply() {
      runOnUiThread(
          () -> {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                && checkSelfPermission("android.permission.POST_NOTIFICATIONS")
                    != PackageManager.PERMISSION_GRANTED) {
              requestPermissions(
                  new String[] {"android.permission.POST_NOTIFICATIONS"}, REQUEST_NOTIFICATIONS);
            }
            Intent intent = new Intent(MainActivity.this, ReplyKeepAliveService.class);
            intent.setAction(ReplyKeepAliveService.ACTION_START);
            try {
              ContextCompat.startForegroundService(MainActivity.this, intent);
            } catch (Exception ignored) {
              // 极少数 ROM 限制后台启动前台服务；失败时退化为普通保活，不影响聊天
            }
          });
    }

    /** 回复结束：把通知切成「回复完成」并停止前台服务，进程可被正常回收。 */
    @JavascriptInterface
    public void finishReply() {
      runOnUiThread(
          () -> {
            Intent intent = new Intent(MainActivity.this, ReplyKeepAliveService.class);
            intent.setAction(ReplyKeepAliveService.ACTION_FINISH);
            try {
              startService(intent);
            } catch (Exception ignored) {
              // 服务未在运行时忽略
            }
          });
    }
  }
}
`

// 回复保活前台服务：仅在「正在生成回复」期间常驻，退后台时进程不被冻结。
// 通知只有两种状态：回复中（不可清除）/ 回复完成（可清除、点击回到应用）。
const replyKeepAliveServiceSource = (packageName) => `package ${packageName};

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;

/**
 * 回复保活前台服务：dataSync 类型让进程在前台运行，避免退到后台后被
 * Cached Apps Freezer 冻结而中断流式请求。生成结束即降级为「回复完成」通知并停止。
 */
public class ReplyKeepAliveService extends Service {

  public static final String ACTION_START = "com.deepseek.api.chat.action.REPLY_START";
  public static final String ACTION_FINISH = "com.deepseek.api.chat.action.REPLY_FINISH";

  private static final String CHANNEL_ID = "reply_keep_alive";
  private static final int NOTIFICATION_ID = 0x5e11;
  private static final int FOREGROUND_TYPE =
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
          ? ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
          : 0;

  private PowerManager.WakeLock wakeLock;

  @Override
  public IBinder onBind(Intent intent) {
    return null;
  }

  @Override
  public int onStartCommand(Intent intent, int flags, int startId) {
    String action = intent == null ? null : intent.getAction();
    if (ACTION_FINISH.equals(action)) {
      finishToDone();
      return START_NOT_STICKY;
    }
    startOngoing();
    return START_NOT_STICKY;
  }

  private void startOngoing() {
    ensureChannel();
    Notification notification = buildNotification("正在回复", "DeepSeek 正在生成回复，请稍候...", true);
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      ServiceCompat.startForeground(this, NOTIFICATION_ID, notification, FOREGROUND_TYPE);
    } else {
      startForeground(NOTIFICATION_ID, notification);
    }
    acquireWakeLock();
  }

  private void finishToDone() {
    Notification done = buildNotification("回复完成", "回复已生成，点击查看", false);
    NotificationManager manager =
        (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
    if (manager != null) {
      manager.notify(NOTIFICATION_ID, done);
    }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
      stopForeground(STOP_FOREGROUND_DETACH);
    } else {
      stopForeground(false);
    }
    releaseWakeLock();
    stopSelf();
  }

  private void ensureChannel() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
      return;
    }
    NotificationManager manager =
        (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
    if (manager == null || manager.getNotificationChannel(CHANNEL_ID) != null) {
      return;
    }
    NotificationChannel channel =
        new NotificationChannel(CHANNEL_ID, "回复状态", NotificationManager.IMPORTANCE_LOW);
    channel.setDescription("后台生成回复时保持连接");
    channel.setShowBadge(false);
    manager.createNotificationChannel(channel);
  }

  private Notification buildNotification(String title, String text, boolean ongoing) {
    Intent launch = new Intent(this, MainActivity.class);
    launch.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
    int piFlags =
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
            ? PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            : PendingIntent.FLAG_UPDATE_CURRENT;
    PendingIntent contentIntent = PendingIntent.getActivity(this, 0, launch, piFlags);
    NotificationCompat.Builder builder =
        new NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle(title)
            .setContentText(text)
            .setSmallIcon(android.R.drawable.stat_notify_sync)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setOngoing(ongoing)
            .setAutoCancel(!ongoing)
            .setShowWhen(false)
            .setContentIntent(contentIntent)
            .setCategory(
                ongoing ? NotificationCompat.CATEGORY_PROGRESS : NotificationCompat.CATEGORY_STATUS);
    if (!ongoing) {
      // 回复完成通知展示 30 秒后由系统自动清除
      builder.setTimeoutAfter(30_000);
    }
    return builder.build();
  }

  private void acquireWakeLock() {
    if (wakeLock != null) {
      return;
    }
    PowerManager power = (PowerManager) getSystemService(Context.POWER_SERVICE);
    if (power == null) {
      return;
    }
    wakeLock = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "deepseek:reply");
    wakeLock.setReferenceCounted(false);
    wakeLock.acquire();
  }

  private void releaseWakeLock() {
    if (wakeLock == null) {
      return;
    }
    if (wakeLock.isHeld()) {
      wakeLock.release();
    }
    wakeLock = null;
  }

  @Override
  public void onDestroy() {
    releaseWakeLock();
    super.onDestroy();
  }
}
`

const androidBuildGradle = 'android/app/build.gradle'

if (existsSync(androidBuildGradle)) {
  const gradle = readFileSync(androidBuildGradle, 'utf8')
  const packageName = /namespace\s+["']([^"']+)["']/.exec(gradle)?.[1]
  if (packageName) {
    const activityDir = join('android/app/src/main/java', ...packageName.split('.'))
    mkdirSync(activityDir, { recursive: true })
    writeFileSync(join(activityDir, 'MainActivity.java'), mainActivitySource(packageName))
    writeFileSync(
      join(activityDir, 'ReplyKeepAliveService.java'),
      replyKeepAliveServiceSource(packageName)
    )
  }
}

// 版本号统一从 package.json 取：安卓的 versionName/versionCode 由这里写入，
// 桌面端 Tauri 的 version 字段本来就指向 package.json。
const packageJsonPath = 'package.json'

if (existsSync(androidBuildGradle) && existsSync(packageJsonPath)) {
  const { version } = JSON.parse(readFileSync(packageJsonPath, 'utf8'))
  if (version) {
    const [major, minor, patch] = String(version)
      .split('.')
      .map((part) => Number.parseInt(part, 10) || 0)
    const versionCode = major * 10000 + (minor ?? 0) * 100 + (patch ?? 0)
    const gradle = readFileSync(androidBuildGradle, 'utf8')
    const patched = gradle
      .replace(/versionCode \d+/, `versionCode ${versionCode}`)
      .replace(/versionName "[^"]*"/, `versionName "${version}"`)
    if (patched !== gradle) {
      writeFileSync(androidBuildGradle, patched)
    }
  }
}

// 发布签名：android/ 不入库，签名配置只能在工程生成之后补进去。
// keystore 由 workflow 解码到 android/app/release.keystore，密码走环境变量；
// 三者缺一就不注入，release 包保持未签名，不影响其它构建。
const releaseKeystore = 'android/app/release.keystore'
// PKCS12 不支持「库密码 != 密钥密码」，keyPassword 缺省时复用 store 密码
const signingEnvKeys = ['ANDROID_KEYSTORE_PASSWORD', 'ANDROID_KEY_ALIAS']

if (
  existsSync(androidBuildGradle) &&
  existsSync(releaseKeystore) &&
  signingEnvKeys.every((key) => process.env[key])
) {
  const gradle = readFileSync(androidBuildGradle, 'utf8')
  if (!gradle.includes('signingConfigs.release')) {
    appendFileSync(
      androidBuildGradle,
      `
// 发布签名（由 scripts/prepare-native.mjs 注入）
android {
  signingConfigs {
    release {
      storeFile file("release.keystore")
      storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
      keyAlias System.getenv("ANDROID_KEY_ALIAS")
      keyPassword System.getenv("ANDROID_KEY_PASSWORD") ?: System.getenv("ANDROID_KEYSTORE_PASSWORD")
    }
  }
  buildTypes {
    release {
      signingConfig signingConfigs.release
    }
  }
}
`
    )
  }
}
