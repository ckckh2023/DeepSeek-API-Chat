import { appendFileSync, copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'

const plistPath = 'ios/App/App/Info.plist'

/** 把一段 plist 片段插到根 </dict> 之前（缩进跟着根节点走） */
const insertPlistLines = (plist, lines) => {
  const before = plist
  plist = plist.replace(
    /([\t ]*)<\/dict>(\r?\n)<\/plist>/,
    (_match, indent, newline) =>
      `${lines.map((line) => `${indent}${line}`).join(newline)}${newline}${indent}</dict>${newline}</plist>`
  )
  if (plist === before) {
    throw new Error('iOS Info.plist: failed to insert keys')
  }
  return plist
}

if (existsSync(plistPath)) {
  let plist = readFileSync(plistPath, 'utf8')
  const { version } = JSON.parse(readFileSync('package.json', 'utf8'))

  const parts = String(version)
    .split('.')
    .map((part) => Number.parseInt(part, 10) || 0)
  const shortVersion = parts.slice(0, 3).join('.')
  const buildVersion = String((parts[0] ?? 0) * 10000 + (parts[1] ?? 0) * 100 + (parts[2] ?? 0))

  plist = plist.replace(
    /(<key>CFBundleShortVersionString<\/key>\s*<string>)[^<]*(<\/string>)/,
    `$1${shortVersion}$2`
  )
  plist = plist.replace(
    /(<key>CFBundleVersion<\/key>\s*<string>)[^<]*(<\/string>)/,
    `$1${buildVersion}$2`
  )

  const microphoneKey = 'NSMicrophoneUsageDescription'

  if (!plist.includes(microphoneKey)) {
    plist = insertPlistLines(plist, [
      `<key>${microphoneKey}</key>`,
      '<string>用于语音输入和录音</string>',
    ])
  }

  // 附件入口「拍照」调用系统相机：缺这一项时 WKWebView 一调用相机就会被系统终止。
  // 系统相册用 PHPicker，由系统进程选择图片，因此不需要相册读取权限描述。
  const cameraKey = 'NSCameraUsageDescription'

  if (!plist.includes(cameraKey)) {
    plist = insertPlistLines(plist, [
      `<key>${cameraKey}</key>`,
      '<string>用于拍照并作为附件发送</string>',
    ])
  }

  // 导出 ZIP 直接写应用 Documents，并让它在「文件」App →「我的 iPhone」→ 本应用 里可见。
  if (!plist.includes('UIFileSharingEnabled')) {
    plist = insertPlistLines(plist, ['<key>UIFileSharingEnabled</key>', '<true/>'])
  }

  if (!plist.includes('LSSupportsOpeningDocumentsInPlace')) {
    plist = insertPlistLines(plist, ['<key>LSSupportsOpeningDocumentsInPlace</key>', '<true/>'])
  }

  // 声明支持中文：没有这一个列表，iOS 会把 App 当成「只支持英文」，
  // WKWebView 里长按的拷贝/粘贴菜单、相册与文件选择的系统按钮都会是英文。
  const localizationKey = 'CFBundleLocalizations'

  if (!plist.includes(localizationKey)) {
    plist = insertPlistLines(plist, [
      `<key>${localizationKey}</key>`,
      '<array>',
      '\t<string>zh-Hans</string>',
      '\t<string>zh-Hant</string>',
      '\t<string>en</string>',
      '</array>',
    ])
  }

  writeFileSync(plistPath, plist)

  if (process.env.GITHUB_ENV) {
    appendFileSync(
      process.env.GITHUB_ENV,
      `IOS_SHORT_VERSION=${shortVersion}\nIOS_BUILD_VERSION=${buildVersion}\n`
    )
  }
}

// 去掉 WKWebView 键盘上方那条「上一项 / 下一项 / 完成」原生辅助条。
// 应用里只有聊天输入框一个表单控件，这条栏没有用处，只会把输入区顶高。
const appDelegatePath = 'ios/App/App/AppDelegate.swift'

if (existsSync(appDelegatePath)) {
  let appDelegate = readFileSync(appDelegatePath, 'utf8')

  if (!appDelegate.includes('disableWebInputAccessory')) {
    const anchor = /^([\t ]*)\/\/ Override point for customization after application launch\.[\t ]*$/m

    if (!anchor.test(appDelegate)) {
      throw new Error('iOS AppDelegate: failed to find didFinishLaunching anchor')
    }

    appDelegate = appDelegate.replace(anchor, (match, indent) =>
      `${match}\n${indent}disableWebInputAccessory()`
    )

    appDelegate = appDelegate.replace('import Capacitor', 'import Capacitor\nimport ObjectiveC.runtime')

    appDelegate = `${appDelegate.replace(/\s*$/, '')}

/// 把 WKContentView 的 inputAccessoryView 置空，键盘上方就不会再出现
/// 「上一项 / 下一项 / 完成」那条原生辅助栏。iOS 改版后最坏情况是这条栏回来，不影响其它功能。
private func disableWebInputAccessory() {
    guard let cls: AnyClass = NSClassFromString("WKContentView") else { return }
    let selector = #selector(getter: UIResponder.inputAccessoryView)
    guard let method = class_getInstanceMethod(cls, selector) else { return }
    let block: @convention(block) (AnyObject) -> UIView? = { _ in nil }
    method_setImplementation(method, imp_implementationWithBlock(block))
}
`

    writeFileSync(appDelegatePath, appDelegate)
  }


  // 卡通应用图标 + 回复保活：页面通过 window.webkit.messageHandlers 发消息。
  // 图标用 setAlternateIconName 切换；回复保活用于进后台后申请 background task，
  // 在系统允许的约 30 秒内让流式请求继续，超时由系统挂起（iOS 不允许无限后台）。
  if (!appDelegate.includes('registerAppIconHandler')) {
    const anchor = /^([\t ]*)disableWebInputAccessory\(\)[\t ]*$/m

    if (!anchor.test(appDelegate)) {
      throw new Error('iOS AppDelegate: failed to find native bridge anchor')
    }

    appDelegate = appDelegate.replace(
      anchor,
      (match, indent) => `${match}\n${indent}registerAppIconHandler()`
    )
    appDelegate = appDelegate.replace('import Capacitor', 'import Capacitor\nimport WebKit')
    appDelegate = appDelegate.replace(
      'var window: UIWindow?',
      `var window: UIWindow?

    private var appIconHandlerRegistered = false
    private var replyKeepAliveActive = false
    private var replyBackgroundTask: UIBackgroundTaskIdentifier = .invalid
    private var replyKeepAliveObserved = false`
    )
    appDelegate = appDelegate.replace(
      /(func applicationDidBecomeActive\([^\n]+\) \{\r?\n)/,
      '$1        registerAppIconHandler()\n'
    )
    appDelegate = `${appDelegate.replace(/\s*$/, '')}

extension AppDelegate: WKScriptMessageHandler {
    func registerAppIconHandler() {
        guard !appIconHandlerRegistered,
              let controller = window?.rootViewController as? CAPBridgeViewController,
              let webView = controller.webView else { return }
        webView.configuration.userContentController.add(self, name: "appIcon")
        webView.configuration.userContentController.add(self, name: "replyKeepAlive")
        appIconHandlerRegistered = true
        observeReplyKeepAlive()
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        if message.name == "replyKeepAlive" {
            handleReplyKeepAlive(message.body as? String)
            return
        }
        guard message.name == "appIcon", let icon = message.body as? String else { return }
        let alternateIcons = [
            "deepseek": "AppIconDeepSeek",
            "gpt": "AppIconGpt",
            "gemini": "AppIconGemini",
            "doubao": "AppIconDoubao"
        ]
        let iconName: String? = icon == "default" ? nil : alternateIcons[icon]
        let application = UIApplication.shared
        guard application.supportsAlternateIcons, application.alternateIconName != iconName else { return }
        application.setAlternateIconName(iconName) { error in
            if let error = error {
                NSLog("Failed to change app icon: %@", error.localizedDescription)
            }
        }
    }

    /// 记录回复状态；进后台时申请 background task，争取约 30 秒执行时间。
    private func handleReplyKeepAlive(_ action: String?) {
        switch action {
        case "start":
            replyKeepAliveActive = true
            if UIApplication.shared.applicationState == .background {
                beginReplyBackgroundTask()
            }
        case "finish":
            replyKeepAliveActive = false
            endReplyBackgroundTask()
        default:
            break
        }
    }

    private func observeReplyKeepAlive() {
        guard !replyKeepAliveObserved else { return }
        replyKeepAliveObserved = true
        NotificationCenter.default.addObserver(
            self,
            selector: #selector(onReplyKeepAliveEnterBackground),
            name: UIApplication.didEnterBackgroundNotification,
            object: nil)
        NotificationCenter.default.addObserver(
            self,
            selector: #selector(onReplyKeepAliveEnterForeground),
            name: UIApplication.willEnterForegroundNotification,
            object: nil)
    }

    @objc private func onReplyKeepAliveEnterBackground() {
        guard replyKeepAliveActive else { return }
        beginReplyBackgroundTask()
    }

    @objc private func onReplyKeepAliveEnterForeground() {
        endReplyBackgroundTask()
    }

    private func beginReplyBackgroundTask() {
        guard replyBackgroundTask == .invalid else { return }
        replyBackgroundTask =
            UIApplication.shared.beginBackgroundTask(withName: "replyKeepAlive") { [weak self] in
                self?.endReplyBackgroundTask()
            }
    }

    private func endReplyBackgroundTask() {
        guard replyBackgroundTask != .invalid else { return }
        UIApplication.shared.endBackgroundTask(replyBackgroundTask)
        replyBackgroundTask = .invalid
    }
}
`

    writeFileSync(appDelegatePath, appDelegate)
  }
}

const appIconSource = 'assets/icon-ios.png'
const appIconDir = 'ios/App/App/Assets.xcassets/AppIcon.appiconset'

if (existsSync(appIconDir)) {
  if (!existsSync(appIconSource)) {
    throw new Error(`iOS app icon source not found: ${appIconSource}`)
  }

  copyFileSync(appIconSource, `${appIconDir}/AppIcon-512@2x.png`)

  const contentsPath = `${appIconDir}/Contents.json`

  if (!existsSync(contentsPath)) {
    writeFileSync(
      contentsPath,
      `${JSON.stringify(
        {
          images: [
            {
              filename: 'AppIcon-512@2x.png',
              idiom: 'universal',
              platform: 'ios',
              size: '1024x1024',
            },
          ],
          info: { author: 'xcode', version: 1 },
        },
        null,
        2
      )}\n`
    )
  }
} else if (existsSync('ios')) {
  throw new Error(`iOS app icon set not found: ${appIconDir}`)
}
// 卡通应用图标：每个备选项都是独立的 1024×1024 App Icon Set。
// Xcode 14+ 会由单张图生成系统各处所需尺寸，并根据下面的构建设置自动写
// CFBundleAlternateIcons；不要再手写旧的 CFBundleIconFiles / 多尺寸 PNG 列表。
const alternateAppIcons = [
  { id: 'deepseek', file: 'DeepSeek-icon.webp', assetName: 'AppIconDeepSeek' },
  { id: 'gpt', file: 'GPT-icon.webp', assetName: 'AppIconGpt' },
  { id: 'gemini', file: 'Gemini-icon.webp', assetName: 'AppIconGemini' },
  { id: 'doubao', file: 'Doubao-icon.webp', assetName: 'AppIconDoubao' },
]
const assetCatalogPath = 'ios/App/App/Assets.xcassets'
const xcodeProjectPath = 'ios/App/App.xcodeproj/project.pbxproj'

if (existsSync(assetCatalogPath)) {
  const { default: sharp } = await import('sharp')

  for (const { file, assetName } of alternateAppIcons) {
    const source = `assets/icons/${file}`
    if (!existsSync(source)) {
      throw new Error(`iOS alternate app icon source not found: ${source}`)
    }

    const iconSetPath = `${assetCatalogPath}/${assetName}.appiconset`
    mkdirSync(iconSetPath, { recursive: true })
    const filename = `${assetName}.png`
    await sharp(source).resize(1024, 1024).removeAlpha().png().toFile(`${iconSetPath}/${filename}`)
    writeFileSync(
      `${iconSetPath}/Contents.json`,
      `${JSON.stringify(
        {
          images: [{ filename, idiom: 'universal', platform: 'ios', size: '1024x1024' }],
          info: { author: 'xcode', version: 1 },
        },
        null,
        2
      )}\n`
    )
  }
}

if (existsSync(xcodeProjectPath)) {
  let project = readFileSync(xcodeProjectPath, 'utf8')

  if (!project.includes('ASSETCATALOG_COMPILER_INCLUDE_ALL_APPICON_ASSETS')) {
    let replacements = 0
    project = project.replace(
      /^([\t ]*)ASSETCATALOG_COMPILER_APPICON_NAME = AppIcon;$/gm,
      (match, indent) => {
        replacements += 1
        return [
          match,
          `${indent}ASSETCATALOG_COMPILER_INCLUDE_ALL_APPICON_ASSETS = YES;`,
          `${indent}ASSETCATALOG_COMPILER_ALTERNATE_APPICON_NAMES = (`,
          ...alternateAppIcons.map(({ assetName }) => `${indent}\t${assetName},`),
          `${indent});`,
        ].join('\n')
      }
    )

    if (replacements === 0) {
      throw new Error('iOS Xcode project: failed to find app icon build settings')
    }
    writeFileSync(xcodeProjectPath, project)
  }
}
