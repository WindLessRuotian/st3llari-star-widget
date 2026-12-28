import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// Node 的 fetch(undici) 可能优先 IPv6：个别域名(如 open.bigmodel.cn)有 AAAA 记录但本机 IPv6 不通，
// 会直接报 "fetch failed"（curl 会自动回退 IPv4，所以看起来正常）。统一改为 IPv4 优先。

// Package root: lib/index.js -> package root. Keeps the bundle relocatable
// when installed as a normal DSH npm plugin (node_modules or a local link).
const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

// DSH home: used for the widget memory/role/audio files, since node_modules may
// be read-only or cleaned on update.
// 群星移植：数据放群星自己的文件夹，绝不碰 DeepSeek Harness 的 ~/.dsh
const DSH_HOME = (process.env.ST3LLARI_HOME || '').trim() || path.join(os.homedir(), '.st3llari')

// Whale image: package-relative first (ship DSniang1/DSniang02.png in assets/),
// legacy absolute paths as fallback.
const IMAGE_CANDIDATES = [
  path.join(PACKAGE_ROOT, 'assets', 'DSniang1.png'),
  path.join(PACKAGE_ROOT, 'assets', 'DSniang02.png'),
]
// 自定义角色图片存放目录（第一个可写的会被使用；roles.json 存角色元数据）
// ⭐ 2026-10-02（用户要求"并成一份"）：**用户数据的候选表一律 $DSH_HOME 优先**，开发机路径降级为兜底。
//   原因：桌面客户端加载的是 strip 过的发布副本（只认 $DSH_HOME），而开发版宿主原先把开发机路径排在第一位
//   ⇒ 本机上网页端与桌面端**各写各的**（实测两端同时各写一份 .dshw-usage.json / .dshw-bubble.json），
//   互相看不到对方的改动 —— 表现就是"删掉的模块又冒出来""记账数对不上"。
//   ⚠️ 这个常量必须在**所有**用到它的候选表之前定义（const 有 TDZ），所以放在最前面。
//   ⚠️ `_strip-dev-paths.mjs` 会把发布副本里含开发机路径的行删掉，发布版只剩前两条 $DSH_HOME ✓
const DATA_CANDIDATES_TAIL = [
]
// v790（用户要求）：菜单底部那行小字显示什么版本。
//   · 发布版：显示当前版本（= package.json 的 version）
//   · 开发版：显示**下一个补丁号 + beta**（例如 0.3.18 的开发版显示 0.3.19-beta），
//     因为开发版里的改动属于"将要发布的那一版"。
//   ⚠️ BUILD_VERSION 与下面 payload 里两处 `version: '…'` 一起由 `_bump-version.mjs` 更新；
//   ⚠️ BUILD_CHANNEL 由 `_strip-dev-paths.mjs` 在生成发布副本时改成 'release'（发布副本不带 dev 标记）。
const BUILD_VERSION = '1.1.0'
const BUILD_CHANNEL = 'release'
function versionLabelOf(version, channel) {
  const s = String(version == null ? '' : version)
  if (String(channel) !== 'dev') return s
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(s)
  if (!m) return s ? s + '-beta' : ''
  return m[1] + '.' + m[2] + '.' + (Number(m[3]) + 1) + '-beta'
}
const VERSION_LABEL = versionLabelOf(BUILD_VERSION, BUILD_CHANNEL)
// ⭐ 2026-10-02（用户要求"并成一份"）：**角色图库目录也 $DSH_HOME 优先**（开发机路径降级为兜底）。
const ROLE_DIR_CANDIDATES = [
  path.join(DSH_HOME, 'whale-roles'),
  path.join(DSH_HOME, 'profiles', 'desktop', 'whale-roles'),
  DATA_CANDIDATES_TAIL[0] + 'whale-roles/',
  DATA_CANDIDATES_TAIL[1] + 'whale-roles/',
]
const ROLE_INDEX_NAME = 'roles.json'
const ROLE_DEFAULT_ID = 'default'
// 群星移植：七家的内置角色，图在 assets/role-<名字>.webp，台词和颜色在 assets/characters.js
const STAR_ROLES = [['claude', 'Claude'], ['gpt', 'GPT'], ['gemini', 'Gemini'], ['deepseek', 'DeepSeek'], ['kimi', 'Kimi'], ['qwen', '千问'], ['glm', '智谱']]
function starRoleFile(id) {
  const hit = STAR_ROLES.find(([key]) => id === 'star_' + key)
  return hit ? path.join(PACKAGE_ROOT, 'assets', 'role-' + hit[0] + '.webp') : null
}
// 自定义音频片段存放目录（每个片段一个 <id>.wav + audio.json 索引）
const AUDIO_DIR_CANDIDATES = [
  path.join(DSH_HOME, 'whale-audio'),
  path.join(DSH_HOME, 'profiles', 'desktop', 'whale-audio'),
  DATA_CANDIDATES_TAIL[0] + 'whale-audio/',
  DATA_CANDIDATES_TAIL[1] + 'whale-audio/',
]
const AUDIO_INDEX_NAME = 'audio.json'
// 内置预设音效组（不可删、不可改），对应 assets 里的 Ya/D 系列
const PRESET_GROUPS = {
  duck: { id: 'duck', name: '小黄鸭', press: 'ya1', release: 'ya2', preset: true },
  fx1: { id: 'fx1', name: '音效1', press: 'd1', release: 'd2', preset: true },
}
// 内置预设片段（不可删）：传统 4 个映射到 SOUND_SETS 的 mp3，end_a 等映射到随包发布的 wav。
// mime 必须与文件字节一致（音频路由按它下发 Content-Type，不匹配会导致解码/听感异常）。
const PRESET_FRAGMENTS = {
  ya1: { id: 'ya1', name: '小黄鸭·按下', preset: true, mime: 'audio/mpeg' },
  ya2: { id: 'ya2', name: '小黄鸭·松开', preset: true, mime: 'audio/mpeg' },
  d1: { id: 'd1', name: '音效1·按下', preset: true, mime: 'audio/mpeg' },
  d2: { id: 'd2', name: '音效1·松开', preset: true, mime: 'audio/mpeg' },
  // 任务结束音 A(随包资源):原为用户音效库里的自导入片段，现作为内置预设随包发布。
  // 显示名与用户库里同名片段一致时，前端下拉按显示名去重（内置与前端的同名条目只出现一条）。
  end_a: { id: 'end_a', name: 'A', preset: true, mime: 'audio/wav' },
  // v859（用户要求）：把"当前正在使用的"三个音效固化为**新的出厂默认**（随包发布，新装即此体验）
  //   · cost_a    = 每轮消耗提示（走 taskEnd.sel）
  //   · ask_a     = 提问提示（走 events.question.sel）
  //   · approve_a = 授权提示（走 events.approval.sel）
  //   与 end_a 同一套做法：原为用户音效库里的自导入片段，现作为内置预设随包发布。
  cost_a: { id: 'cost_a', name: '说完·默认', preset: true, mime: 'audio/wav' },
  ask_a: { id: 'ask_a', name: '提问·默认', preset: true, mime: 'audio/wav' },
  approve_a: { id: 'approve_a', name: '授权·默认', preset: true, mime: 'audio/wav' },
}
// 内置片段的音频文件：包内 assets 优先，开发环境回退到 skin 目录
const BUILTIN_FRAGMENT_FILES = {
  // 任务结束音 A：随包发布 assets/task-end-a.wav（1.81s / 48kHz / 立体声 / 16bit PCM）
  end_a: [
    path.join(PACKAGE_ROOT, 'assets', 'task-end-a.wav'),
  ],
  // v859：三个新的出厂默认音效（随包 assets；开发环境回退到 skin 目录）
  cost_a: [
    path.join(PACKAGE_ROOT, 'assets', 'cost-default.wav'),
  ],
  ask_a: [
    path.join(PACKAGE_ROOT, 'assets', 'ask-default.wav'),
  ],
  approve_a: [
    path.join(PACKAGE_ROOT, 'assets', 'approve-default.wav'),
  ],
}

// ⭐ 2026-10-02（用户要求"并成一份"）：这些**用户数据文件一律 $DSH_HOME 优先**，开发机路径降级为只读兜底。
//   原因见上方 AUDIO_DIR_CANDIDATES 的说明（桌面端只认 $DSH_HOME，两端原先各写各的）。
// Size memory file: prefer writable DSH home locations, then legacy fallbacks.
const SIZE_FILE_CANDIDATES = [
  path.join(DSH_HOME, '.dshw-size.json'),
  path.join(DSH_HOME, 'profiles', 'desktop', '.dshw-size.json'),
  DATA_CANDIDATES_TAIL[0] + '.dshw-size.json',
  DATA_CANDIDATES_TAIL[1] + '.dshw-size.json',
]
// Usage ledger file (小鲸鱼记账 mode): same policy as the size file.
const USAGE_FILE_CANDIDATES = [
  path.join(DSH_HOME, '.dshw-usage.json'),
  path.join(DSH_HOME, 'profiles', 'desktop', '.dshw-usage.json'),
  DATA_CANDIDATES_TAIL[0] + '.dshw-usage.json',
  DATA_CANDIDATES_TAIL[1] + '.dshw-usage.json',
]
// 每轮消耗 seq 持久化文件：避免插件热重载后 seq 归零导致页面把新轮次误判为旧轮次吞掉
const TURN_FILE_CANDIDATES = [
  path.join(DSH_HOME, '.dshw-turn.json'),
  path.join(DSH_HOME, 'profiles', 'desktop', '.dshw-turn.json'),
  DATA_CANDIDATES_TAIL[0] + '.dshw-turn.json',
  DATA_CANDIDATES_TAIL[1] + '.dshw-turn.json',
]
// Sound assets: package-relative first (ship Ya1/Ya2/D1/D2.mp3 in assets/),
// legacy absolute paths as fallback.
const BUBBLE_FILE_CANDIDATES = [
  // v728：发布版会删掉开发机路径（§9.4），所以这里必须有 $DSH_HOME 兜底 ——
  // 否则清完这个数组会变成空的：泡泡配置读不了也存不了（自定义泡泡整体失效）。
  path.join(DSH_HOME, '.dshw-bubble.json'),
  path.join(DSH_HOME, 'profiles', 'desktop', '.dshw-bubble.json'),
  DATA_CANDIDATES_TAIL[0] + '.dshw-bubble.json',
  DATA_CANDIDATES_TAIL[1] + '.dshw-bubble.json',
]
// 泡泡图库(独立于角色图库):图片文件目录 + 索引
const BUBBLE_IMG_DIR_CANDIDATES = [
  // v728：同理必须有 $DSH_HOME 兜底 —— pickBubbleImgDir() 遍历失败还会取 [0]，
  // 空数组会让图库上传直接报错。
  path.join(DSH_HOME, 'whale-bubble-imgs'),
  path.join(DSH_HOME, 'profiles', 'desktop', 'whale-bubble-imgs'),
  DATA_CANDIDATES_TAIL[0] + 'whale-bubble-imgs/',
  DATA_CANDIDATES_TAIL[1] + 'whale-bubble-imgs/',
]
const BUBBLE_IMG_INDEX_NAME = 'bubble-imgs.json'
// 内置默认泡泡图(语义 id → assets 文件):面板常驻可选;全新安装无用户图库时
// bubble-img.png 从内置清单回退加载。文件同时位于 package assets/ 与开发回退目录。
const DEFAULT_BUBBLE_IMGS = [
  { id: 'bimg_petpet', name: '摸摸当前角色', file: 'bubble-petpet.gif', format: 'gif' },
  { id: 'bimg_petpet_host', name: '摸摸星枢娘', file: 'bubble-petpet.gif', format: 'gif' },
  // 群星移植：七家各一张摸头动图
  { id: 'bimg_petpet_claude', name: '摸摸 Claude', file: 'bubble-petpet-claude.gif', format: 'gif' },
  { id: 'bimg_petpet_gpt', name: '摸摸 GPT', file: 'bubble-petpet-gpt.gif', format: 'gif' },
  { id: 'bimg_petpet_gemini', name: '摸摸 Gemini', file: 'bubble-petpet-gemini.gif', format: 'gif' },
  { id: 'bimg_petpet_deepseek', name: '摸摸 DeepSeek', file: 'bubble-petpet-deepseek.gif', format: 'gif' },
  { id: 'bimg_petpet_kimi', name: '摸摸 Kimi', file: 'bubble-petpet-kimi.gif', format: 'gif' },
  { id: 'bimg_petpet_qwen', name: '摸摸千问', file: 'bubble-petpet-qwen.gif', format: 'gif' },
  { id: 'bimg_petpet_glm', name: '摸摸智谱', file: 'bubble-petpet-glm.gif', format: 'gif' },
]
function bubbleImgFileCandidates(file) {
  return [
    path.join(PACKAGE_ROOT, 'assets', file),
  ]
}
function loadBuiltinBubbleImgBytes(def) {
  if (!def || !def.file) return null
  for (const p of bubbleImgFileCandidates(def.file)) {
    try {
      const bytes = fs.readFileSync(p)
      if (bytes && bytes.length > 0) return bytes
    } catch (err) {}
  }
  return null
}
const SOUND_SETS = {
  duck: { press: [path.join(PACKAGE_ROOT, 'assets', 'Ya1.mp3')], release: [path.join(PACKAGE_ROOT, 'assets', 'Ya2.mp3')] },
  fx1: { press: [path.join(PACKAGE_ROOT, 'assets', 'D1.mp3')], release: [path.join(PACKAGE_ROOT, 'assets', 'D2.mp3')] },
}
function soundSetFromUrl(url) {
  try {
    const q = String(url || '').split('?')[1] || ''
    const m = /(?:^|&)set=([^&]+)/.exec(q)
    return m ? decodeURIComponent(m[1]) : ''
  } catch (err) { return '' }
}

const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Access-Control-Allow-Origin': '*',
  'Cache-Control': 'no-store',
}

// 浏览器端挂件代码已拆分为独立文件 whale-widget.js(与本文件同目录),
// 不再内嵌模板字面量:可直接 node --check / IDE 高亮,改 widget 后硬刷新页面即生效(无需重启 DSH)。
// 每次请求按 mtime 判断是否需要重读,避免常驻缓存导致改了不生效。
const WIDGET_FILE_CANDIDATES = [
  path.join(path.dirname(fileURLToPath(import.meta.url)), 'whale-widget.js'),
  path.join(PACKAGE_ROOT, 'whale-widget.js'),
  path.join(PACKAGE_ROOT, 'assets', 'whale-widget.js'),
]
// 群星移植：角色台词和颜色放在挂件前面一起送出去，改了刷新页面就生效
function loadCharacters() {
  try { return fs.readFileSync(path.join(PACKAGE_ROOT, 'assets', 'characters.js'), 'utf8') + '\n;\n' } catch (err) { return '' }
}
let widgetJsCache = null // { text, mtimeMs }
function loadWidgetJs() {
  for (const p of WIDGET_FILE_CANDIDATES) {
    try {
      const st = fs.statSync(p)
      if (widgetJsCache && widgetJsCache.mtimeMs === st.mtimeMs) return widgetJsCache.text
      const text = fs.readFileSync(p, 'utf8')
      widgetJsCache = { text, mtimeMs: st.mtimeMs }
      return text
    } catch (err) {}
  }
  return widgetJsCache ? widgetJsCache.text : ''
}

export default {
  name: 'whale-balance-widget',
  // v758：**有意去掉对象级 `inject: ['webServer','credentials','connection']`**（issue #154 的隐患面）。
  // 对象级 inject 会把整个 apply() 推迟到三个服务就绪之后；而桌面端的注入表是**宿主启动时一次性
  // 收集**的（`dsh-desktop-host`：`collectIndexInjections()` → IPC → 渲染层），订阅一旦晚于那次收集，
  // 这一行就永远进不了表 = 桌面端挂件完全不出现（#152/#153 那位报告人无法稳定复现的正是这个竞态）。
  // 现在 apply() 立刻执行、**第一件事就是注册注入行**（它不依赖任何服务），其余逻辑原样放进
  // `root.inject([...], cb)` 局部等待 —— 语义与原来的对象级 inject 等价，但行的注册不再被推迟。
  apply(root) {
    root.inject(['webServer', 'connection'], (ctx) => {
    // —— 浏览器信任栅栏（issue #92 建立，issue #136 补 fail-closed）——
    // dsh 的 connection 服务提供 requestRejection(req)：Host/Origin 被伪造（DNS 重绑定）或未认证的
    // 请求必须被拒。**但这个方法在较老的 dsh 上不存在**（#136 实测：0.1.5-rc.2/rc.3 有、0.1.0-rc.3 没有），
    // 而旧实现在"服务缺失"与"栅栏自己抛异常"两条路径上都是 fail-open（放行）—— 于是 22 条 /dsh-whale/*
    // 路由会**集体**失去校验：伪造 Host 可读写、普通跨站 POST 可直接写配置，而 api-models.json 还连着
    // ctx.credentials（可 set/delete key）。现在改成三层：
    //   ① **插件自己的轻量校验**（永远先跑；正常浏览器与本地脚本都不受影响）：
    //      Host 必须是回环权威或 DSHW_TRUSTED_HOSTS 里显式声明的，`Sec-Fetch-Site: cross-site` 一律拒，
    //      带 Origin 时必须与 Host 同源；
    //   ② 宿主栅栏可用 → **委托**它（不重写它的语义：它里面还有一层浏览器鉴权 401），返回码照用；
    //      **它抛异常则按拒绝处理**（旧实现这条路径静默放行，且连 warn 都没有）；
    //   ③ 宿主栅栏不可用 → 只靠 ①，并在**插件加载时**就打一条醒目 warn（不是等第一次请求才打）。
    const TRUSTED_AUTHORITIES = String(process.env.DSHW_TRUSTED_HOSTS || '')
      .split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)
    // 只认回环：localhost / *.localhost / 127.0.0.0/8（逐段校验，防 `127.0.0.1.evil.com` 这类相似域名）/ ::1
    function isLoopbackHostname(hn) {
      const h = String(hn || '').toLowerCase().replace(/^\[/, '').replace(/\]$/, '')
      if (!h) return false
      if (h === 'localhost' || h.endsWith('.localhost')) return true
      if (h === '::1') return true
      const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h)
      if (!m) return false
      if (Number(m[1]) !== 127) return false
      return [m[2], m[3], m[4]].every((x) => Number(x) <= 255)
    }
    // 通过 → null；否则返回应当拒绝的状态码。
    // opts.fenceAvailable：宿主栅栏此刻可用时，**非回环 Host 交给它判** —— 它知道 dsh 自己的
    // `--trusted-host` 声明了谁；我们只在"确实没有栅栏"时才回落到 DSHW_TRUSTED_HOSTS。
    // （0.3.11 把自校验放在委托之前，导致宿主已信任的权威在插件这边被 403，见 issue #136 后续的 A/B。）
    function selfRejection(req, opts) {
      try {
        const headers = (req && req.headers) || {}
        let hostUrl = null
        try { hostUrl = new URL('http://' + String(headers.host || '')) } catch (err) { return 403 } // 缺 Host / 畸形 → 拒
        const hostname = hostUrl.hostname
        const authority = hostUrl.host
        if (!isLoopbackHostname(hostname)) {
          const listed = TRUSTED_AUTHORITIES.some((e) => (e.indexOf(':') >= 0 ? e === authority.toLowerCase() : e === hostname.toLowerCase()))
          const fenceAvailable = !!(opts && opts.fenceAvailable)
          if (!listed && !fenceAvailable) return 403
        }
        // 下面两条与"信任列表"无关，任何情况下都执行：跨站标记、Origin 与 Host 不同源。
        const site = String(headers['sec-fetch-site'] || '').toLowerCase()
        if (site === 'cross-site') return 403
        const origin = headers.origin
        if (typeof origin === 'string' && origin && origin !== 'null') {
          let originUrl = null
          try { originUrl = new URL(origin) } catch (err) { return 403 }
          if (originUrl.host.toLowerCase() !== authority.toLowerCase()) return 403
        }
        return null
      } catch (err) { return 403 } // 校验器自身出错 → 拒绝（fail-closed）
    }
    function connectionFence() {
      try {
        const conn = ctx.get('connection') || ctx.connection
        return conn && typeof conn.requestRejection === 'function' ? conn : null
      } catch (err) { return null }
    }
    if (!connectionFence()) {
      try {
        console.warn('[whale-balance] 宿主信任栅栏不可用（connection.requestRejection 缺失）：已启用插件自带的回环/同源校验，'
          + '所有路由（含写接口）仍受它保护；若本机 dsh 部署在非回环地址（反代/局域网），请用环境变量 '
          + 'DSHW_TRUSTED_HOSTS 声明允许的 Host（逗号分隔，可带端口）。')
      } catch (err) {}
    }
    // v761（安全修复 S1）：**写请求（POST/PUT/PATCH/DELETE）必须来自本机（回环）**。
    // 为什么：任意持有 DSH Web 会话的人都能 `POST /dsh-whale/api-models.json` 写一个自定义模型，
    // 而余额 / 探活 / 额度会**带着解析出来的真实凭据**去请求模型里那个 URL ⇒ 凭据外带。
    // 「改配置」等于「决定把凭据发往哪里」，所以它必须与"坐在这台机器前"绑定；
    // **只读接口不受影响**（局域网里仍能正常看挂件）。
    // 运维若确实需要远端管理，显式声明 DSHW_ADMIN_HOSTS（逗号分隔，可带端口），默认为空。
    const ADMIN_AUTHORITIES = String(process.env.DSHW_ADMIN_HOSTS || '')
      .split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)
    const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])
    function writeRejection(req) {
      try {
        const method = String((req && req.method) || 'GET').toUpperCase()
        if (!WRITE_METHODS.has(method)) return null
        const headers = (req && req.headers) || {}
        let hostUrl = null
        try { hostUrl = new URL('http://' + String(headers.host || '')) } catch (err) { return 403 }
        if (isLoopbackHostname(hostUrl.hostname)) return null
        const authority = hostUrl.host.toLowerCase()
        const hostname = hostUrl.hostname.toLowerCase()
        if (ADMIN_AUTHORITIES.some((e) => (e.indexOf(':') >= 0 ? e === authority : e === hostname))) return null
        if (!writeRejection.warned) {
          writeRejection.warned = true
          try {
            console.warn('[whale-balance] 已拒绝一个来自非本机的**写请求**（Host=' + authority + '）。'
              + '自 0.3.15 起，配置与凭据的改动只能在**本机**（回环地址）打开界面进行 —— '
              + '否则任何拿到 Web 会话的人都能把凭据改指向自己的服务器，从而把真实 API key 带走。'
              + '确需远端管理，请用环境变量 DSHW_ADMIN_HOSTS 声明允许的管理主机。')
          } catch (err) {}
        }
        return 403
      } catch (err) { return 403 } // 自身出错 → 拒绝（fail-closed）
    }
    function rejected(req, res) {
      const deny = (code) => {
        try { res.statusCode = code || 403; res.end() } catch (err) {}
        return true
      }
      const conn = connectionFence()
      // 先算栅栏可用性，再自校验：非回环 Host 在"栅栏可用"时交给栅栏判（它知道 --trusted-host）
      const self = selfRejection(req, { fenceAvailable: !!conn })
      if (self !== null) return deny(self)
      // v761（安全修复 S1）：写完再放行 —— 读请求不受影响
      const write = writeRejection(req)
      if (write !== null) return deny(write)
      if (!conn) return false // 已通过自校验；此刻没有宿主栅栏可委托（加载时已 warn）
      let code
      try {
        code = conn.requestRejection(req)
      } catch (err) {
        // 旧实现这里是 `return false`：栅栏自己抛异常被当成"没被拒"而静默放行（#136 的第二条路径）
        if (!rejected.warned) {
          rejected.warned = true
          try { console.warn('[whale-balance] 信任栅栏抛异常，已按拒绝处理：' + String((err && err.message) || err)) } catch (e2) {}
        }
        return deny(403)
      }
      if (code === undefined || code === null || code === false) return false
      return deny(typeof code === 'number' ? code : 403)
    }
    // 统一注册入口：所有路由自动套上信任栅栏
    function registerRoute(route) {
      const inner = route && route.handler
      const wrapped = Object.assign({}, route, {
        handler: async (req, res) => {
          if (rejected(req, res)) return
          return inner(req, res)
        },
      })
      return ctx.webServer.register(wrapped)
    }
    let imageBytes = null
    // 每轮对话消耗统计：按 (session.id, turn) 分桶聚合，完成后写入 lastTurn。
    // 用 Map 分桶避免主会话与子代理（spawn/fork）并行时串账。
    const answered = new Set() // 这一轮里已经回答过的会话
    // 每会话的「网页搜索 / 抓取」调用次数（按轮结算后清零；见文件头的 SEARCH_FEE_* 说明）
     // sessionId -> { search, fetch }
    let lastTurnSeq = 0
    const disposers = []

    // 持久化 seq：热重载/重启后 seq 继续递增，前端不会把新轮次误判为旧轮次
    function readTurnSeq() {
      for (const p of TURN_FILE_CANDIDATES) {
        try {
          const parsed = JSON.parse(fs.readFileSync(p, 'utf8'))
          if (parsed && typeof parsed.seq === 'number' && parsed.seq >= 0) return parsed.seq
        } catch (err) {}
      }
      return 0
    }
    function writeTurnSeq(seq) {
      const body = JSON.stringify({ seq, updatedAt: new Date().toISOString() })
      for (const p of TURN_FILE_CANDIDATES) {
        try { fs.writeFileSync(p, body, 'utf8'); return } catch (err) {}
      }
    }
    lastTurnSeq = readTurnSeq()

    
    // 监听会话事件流：assistant/message 携带每步真实 usage，按 (session,turn) 聚合；
    // turn/end 时结算该会话本轮并写入 lastTurn
    function handleSessionEvent(sessionId, event) {
      const type = event && event.type
      if (type === 'assistant/message') answered.add(sessionId)
      if (type !== 'turn/end' || !answered.delete(sessionId)) return
      if (subagentSessions.has(String(sessionId || '')) && subagentMuteOn()) return
      lastTurnSeq++
      writeTurnSeq(lastTurnSeq)
    }

    // v761（issue #161 / 全局音效设置）：**等待用户交互**的挂起状态。
    // 为什么需要它：`ask_user_question` 是一次**挂起**的工具调用 —— 模型发出后 DSH 追加 `tool/call`
    // 然后等你点，等待期间 `last-turn.json` 的 `seq` 不变、`turn/end` 也不会来，所以「任务结束音」
    // 覆盖不到这两个时刻；`turn/end.reason` 里也没有可用信号（`blocked` 是 agent-loop preStep 被 reject，
    // 与用户提问无关）。只保留**最新**一条挂起，不做多会话队列（子代理不允许提问，授权并发极少）。
    const waitState = { pending: null, sessionName: "" }
    const WAIT_QUESTION_TOOL = 'ask_user_question'
    // v761：对话名的**权威来源** —— DSH 的 `sessionTitle` 服务。
    // `sessionTitle.get(session)` 是「折叠会话日志」得来的（其文档原话：Read the latest folded title
    // from one live or replayed session）⇒ **对本插件启动之前就已写入的标题同样有效**，
    // 而只监听 `session/title` 事件只能拿到"启动之后新增/更新"的标题。
    // 全程判空 + try/catch：老宿主没有这个服务时静默回落，绝不因此影响挂起跟踪。
    function titleFromService(session) {
      try {
        const svc = typeof ctx.get === 'function' ? ctx.get('sessionTitle') : null
        if (!svc || typeof svc.get !== 'function' || !session) return ''
        const snap = svc.get(session)
        const ti = typeof snap === 'string' ? snap : (snap && (snap.title || snap.text))
        return String(ti == null ? '' : ti).trim().slice(0, 120)
      } catch (err) { return '' }
    }

    function pickSessionName(session) {
      try {
        if (!session || typeof session !== 'object') return ''
        const cands = [session.name, session.title, session.label,
          session.summary && session.summary.title, session.summary && session.summary.name,
          session.meta && session.meta.title, session.meta && session.meta.name]
        for (const c of cands) { const s = String(c == null ? '' : c).trim(); if (s) return s.slice(0, 120) }
      } catch (err) {}
      return ''
    }
    // 提取 callId / approval id（字段位置随 DSH 版本略有差异，全都兜一遍）
    function eventCallId(event) {
      try {
        const d = (event && event.data) || {}
        const msg = d.message || {}
        const list = Array.isArray(msg.content) ? msg.content : []
        for (const c of list) if (c && (c.toolCallId || c.tool_call_id)) return String(c.toolCallId || c.tool_call_id)
        // DSH 实际把 callId 放在 event.data.message.callId 上（tool/result 的 payload 是 {turn,step,message}）。
        // 读出它能让「按 callId 精确解除」生效；读不到时下面的兜底逻辑仍会清空挂起
        // （挂起期间那一轮正卡在等用户回答，不会有别的 tool/result）。
        if (msg && (msg.callId || msg.toolCallId || msg.tool_call_id)) return String(msg.callId || msg.toolCallId || msg.tool_call_id)
        return String(d.callId || d.call_id || d.toolCallId || d.id || '')
      } catch (err) { return '' }
    }
    function notePendingEvent(sid, event, session) {
      try {
        const type = String((event && event.type) || '')
        const data = (event && event.data) || {}
        const now = Date.now()
        // v761：**对话名**有两个来源 —— ① `session/title` 事件（DSH 会话标题本身就是一条日志事件：
        //   `session.append("session/title", { title, messageSeqs, source })`，投影键 title 由它折叠而来；
        //   本插件已监听 session/event ⇒ 直接取 event.data.title，不需要任何新服务）；
        //   ② `session` 对象上的 name/title 等字段（不同 DSH 版本可能有、也可能没有）。
        //   ⚠️ 必须放在 type/data 声明**之后** —— 放前面会撞 const 的暂时性死区（TDZ），
        //   抛 ReferenceError 后被外层 try/catch 静默吞掉 ⇒ 整个挂起跟踪失效（本批真踩过）。
        if (type === 'session/title') {
          const ti = String(data.title == null ? '' : data.title).trim()
          if (ti) waitState.sessionName = ti.slice(0, 120)
          return
        }
        // 三个来源，按可靠性排序：① sessionTitle 服务（可折叠日志，含启动前的标题）
        // ② session/title 事件（启动后新增/更新）③ session 对象字段（版本相关，兜底）
        const svcName = titleFromService(session)
        if (svcName) waitState.sessionName = svcName
        else {
          const name = pickSessionName(session)
          if (name) waitState.sessionName = name
        }
        if (type === 'tool/call') {
          const tname = String(data.name || data.toolName || '')
          // 网页搜索 / 抓取：按次计费（生效日之前只是计数、不产生金额）
          
          if (tname === WAIT_QUESTION_TOOL) {
            waitState.pending = { kind: 'question', id: eventCallId(event) || ('q' + now), ts: now, session: sid }
            return
          }
        }
        if (type === 'tool/result') {
          if (waitState.pending && waitState.pending.kind === 'question') {
            const cid = eventCallId(event)
            if (!cid || cid === waitState.pending.id) waitState.pending = null
          }
          return
        }
        if (type === 'approval/asked') {
          waitState.pending = { kind: 'approval', id: String(data.id || ('a' + now)), ts: now, session: sid }
          return
        }
        if (type.indexOf('approval/') === 0) {
          if (waitState.pending && waitState.pending.kind === 'approval') {
            const id2 = String(data.id || '')
            if (!id2 || id2 === waitState.pending.id) waitState.pending = null
          }
          return
        }
        if (type === 'turn/end' || type === 'turn/start') waitState.pending = null
      } catch (err) {}
    }

    // v862（用户实测确认：跑一次子智能体，last-turn 的 seq 会 +1 ⇒ 前端跟着响"任务结束音"）——
    //   机制：finalizeTurn(sessionId) 对**每个 session 的 turn/end** 都推进 lastTurnSeq，
    //   子智能体跑完自己的 turn 同样让 seq 变大 ⇒ 响。实测：seq 362 →（子智能体跑完）→ 363。
    //   区分依据（DSH Host Event 契约，已用 Inspector 核对）：
    //     'subagent/start'(info: SubagentRunInfo)   info = { runId, provider, id: SessionId, local }
    //     'subagent/end'(info: SubagentRunEndInfo)  info = { runId, provider, id, local, stopReason, … }
    //   ⇒ 子会话 id = info.id。
    // v862b（用户要求）：做成**设置项**「子智能体完成时不提示」（键 = settings.subagent.mute，默认 true）。
    let subagentMuteCache = { at: 0, val: true }
    function subagentMuteOn() {
      try {
        const now = Date.now()
        if (now - subagentMuteCache.at < 2000) return subagentMuteCache.val
        const s = readUsageSettings() || {}
        const sg = (s && typeof s.subagent === 'object' && s.subagent) ? s.subagent : {}
        subagentMuteCache = { at: now, val: sg.mute !== false } // 缺省 = 不提示
      } catch (err) {
        subagentMuteCache = { at: Date.now(), val: true }
      }
      return subagentMuteCache.val
    }
    const subagentSessions = new Set()
    const SUBAGENT_ID_MAX = 500
    function rememberSubagentSession(info) {
      try {
        const id = info && info.id ? String(info.id) : ''
        if (!id || subagentSessions.has(id)) return
        if (subagentSessions.size >= SUBAGENT_ID_MAX) {
          const keep = Array.from(subagentSessions).slice(-Math.floor(SUBAGENT_ID_MAX / 2))
          subagentSessions.clear()
          for (const k of keep) subagentSessions.add(k)
        }
        subagentSessions.add(id)
      } catch (err) {}
    }
    try { disposers.push(ctx.on('subagent/start', (info) => rememberSubagentSession(info))) } catch (err) {}
    try { disposers.push(ctx.on('subagent/end', (info) => rememberSubagentSession(info))) } catch (err) {}

    // 监听所有会话的追加事件；按会话 id 分桶，turn/end 时结算该会话本轮
    disposers.push(ctx.on('session/event', (session, event) => {
      const sid = session && session.id ? session.id : 'default'
      handleSessionEvent(sid, event)
      notePendingEvent(sid, event, session)
    }))
    // 会话销毁时清理残留聚合，避免内存泄漏
    disposers.push(ctx.on('session/disposed', (session) => {
      if (session && session.id) answered.delete(session.id)
    }))

    function loadImage() {
      if (imageBytes) return imageBytes
      for (const p of IMAGE_CANDIDATES) {
        try {
          const bytes = fs.readFileSync(p)
          if (bytes && bytes.length > 0) {
            imageBytes = bytes
            return bytes
          }
        } catch (err) {}
      }
      throw new Error('whale image not found')
    }

    function readSettingsFile() {
      for (const p of USAGE_FILE_CANDIDATES) {
        try { const parsed = JSON.parse(fs.readFileSync(p, 'utf8')); return { settings: parsed && typeof parsed.settings === 'object' && parsed.settings || {} } } catch (err) {}
      }
      return { settings: {} }
    }
    function writeSettingsFile(led) {
      for (const p of USAGE_FILE_CANDIDATES) {
        try { fs.writeFileSync(p + '.tmp', JSON.stringify({ settings: led.settings }, null, 2), 'utf8'); fs.renameSync(p + '.tmp', p); return true } catch (err) {}
      }
      return false
    }
    // 用量相关设置(任务结束音 / 余额预警 / 今日预算)存于用量账本 settings
    // v761（全局音效设置面板 / issue #161）：每个事件的音效 + 冒泡配置。
    // 命名沿用既有约定：`sel` 音效绑定（'' = 静音）、`lines` 泡泡内容模块列表（与 alert / turnCost 同构）、
    // `bubbleOn` 是否冒泡、`vol` 该事件独立音量；提问/授权另有 `autoClose` + `ttlSec`（与 alert 同名）。
    // ⚠️ v764：`events.turnCost` **不再有** `autoClose`/`ttlSec` —— 它们从来没有消费方，② 区「自动关闭」
    //    的真实落点是 `.dshw-size.json` 的 `turnCostCloseMs`（默认 5000ms，见 readSizeConfig）。
    // ⚠️ 这里的 question/approval 默认内容与前端 `usageWaitDefaultLines()` **必须逐字段一致**
    //    （同 alert/turnCost 的既有约定：host = 新用户默认；前端 = 编辑器「恢复默认」的目标）。
    function waitDefaultLines(kind) {
      // v774：出厂默认内容 = 作者当前实际使用的那一套（对话名模块 + 一句提示语，都带跑马灯配色）。
      // ⚠️ 必须与前端 whale-widget.js 的 usageWaitDefaultLines() 逐字段一致（有跨端一致性探针钉住）。
      const isApproval = kind === 'approval'
      return [
        { type: 'session', size: 10, bold: true, tpl: '[ {session} ]', len: 5, rgb: 'champagne', color: '' },
        { type: 'text', text: isApproval ? '正在等待老大授权' : '正在等待老大回答', size: 7, bold: true, bgRgb: '', bg: '', rgb: 'indigo', color: '' },
      ]
    }
    function soundEventsDefaults() {
      return {
        // 按压音效（按压 + 松开）：音量与音效组仍在 .dshw-size.json（vol / soundSet），
        // 这里只占位，便于面板把四个事件写成同一结构。
        press: { vol: 1 },
        // ⚠️ turnCost **不带** soundOn：它的"这个音效播不播"就是既有的 `taskEnd.on`。
        //    提问/授权用 soundOn；v774 起它俩的出厂默认 = 作者当前用法：事件**开**着、但音效**不响**
        //    （只冒泡）—— 要响就把音效行的 [✓] 勾上。
        // v764：turnCost **刻意不带** autoClose / ttlSec —— 自动关闭的真实来源是 .dshw-size.json 的
        //    turnCostCloseMs，留着这两个键会让同一个设置有两个来源（其中一个永远是假的）。
        // v778：`volSet` = 用户**显式**调过②区「提示音量」没有（默认 false = 跟随①区按压音量）。
        //    没有它就无法区分"默认 100%"与"用户设了 100%"，前端 soundVolumeOf() 靠它决定优先级。
        //    ⚠️ 与前端 soundEventDefaults().turnCost **必须逐字段一致**（探针 §⑥ 跨端一致钉住）。
        turnCost: { vol: 1, volSet: false, bubbleOn: true },
        // v859：提问/授权的出厂默认音效改为随包内置的 ask_a / approve_a（= 当前正在用的那两个）
        question: { on: true, soundOn: false, sel: 'frag:ask_a', vol: 1, autoClose: true, ttlSec: 180, bubbleOn: true, lines: waitDefaultLines('question') },
        approval: { on: true, soundOn: false, sel: 'frag:approve_a', vol: 1, autoClose: true, ttlSec: 180, bubbleOn: true, lines: waitDefaultLines('approval') },
      }
    }
    function usageSettingsDefaults() {
      return {        // 任务结束音：v774 起出厂默认 = **开**（作者当前用法），默认音 = 内置 A（end_a）
        // v859：任务结束/每轮消耗音的出厂默认改为随包内置的 cost_a（= 当前正在用的那一个）
        taskEnd: { on: true, sel: 'frag:cost_a' },
        // v863：子智能体完成是否提示（默认 true = 不提示；键 = settings.subagent.mute）
        subagent: { mute: true },
        // v777：「等待交互提示」的交互开关（用户 2026-09-26 要求）
        //   charClose=false（出厂默认）＝ 只有**点泡泡**能收起等待提示；true ＝ **点角色**也能收起。
        //   两种情况下"点掉的那条挂起"都不会再被每秒轮询自动弹回（前端 waitDismissedId）。
        wait: { charClose: false },
        // v761：四个事件的音效/自动关闭/冒泡配置（面板「全局音效设置」）
        events: soundEventsDefaults(),
      }
    }
    function readUsageSettings() {
      const led = readSettingsFile()
      const d = usageSettingsDefaults()
      const s = led && led.settings && typeof led.settings === 'object' ? led.settings : {}
      if (s.taskEnd && typeof s.taskEnd === 'object') d.taskEnd = Object.assign({}, d.taskEnd, s.taskEnd)
      // v812（用户报"点按角色关闭提示气泡不会被保存"）：这一项**写进去了却读不回来** ——
      //   写侧一直有（writeUsageSettings 的 `p.wait` 分支，磁盘上确实存着 {"charClose":true}），
      //   但读侧漏了 ⇒ GET 永远下发默认 false ⇒ 面板显示与运行期行为都被"打回默认"，看着就像没保存。
      //   ⚠️ 凡是 writeUsageSettings 支持的键，这里都必须有对应的读回分支（本轮核对过：
      //   taskEnd / alert / budget / turnCost / wait / events / models —— 当时只漏了 wait）。
      if (s.wait && typeof s.wait === 'object') d.wait = Object.assign({}, d.wait, { charClose: !!s.wait.charClose })
      // v863：子智能体完成是否提示（默认 true = 不提示）。写侧有分支、读侧也必须合并，
      //   否则刷新后前端读回的是默认值（"保存了但不生效"的经典半截活）。
      if (s.subagent && typeof s.subagent === 'object') d.subagent = Object.assign({}, d.subagent, { mute: s.subagent.mute !== false })
      // v761（全局音效设置）：四个事件逐个合并（缺字段回落到默认，不整块替换）
      if (s.events && typeof s.events === 'object') {
        for (const k of Object.keys(d.events)) {
          if (s.events[k] && typeof s.events[k] === 'object') d.events[k] = Object.assign({}, d.events[k], s.events[k])
        }
        // v764：老数据里若还留着 events.turnCost.autoClose / ttlSec（已摘除的死键），读的时候就丢掉，
        // 免得它们继续随 settings 下发给前端（真实来源是 .dshw-size.json 的 turnCostCloseMs）。
        if (d.events.turnCost) { delete d.events.turnCost.autoClose; delete d.events.turnCost.ttlSec }
      }
      return d
    }
    function writeUsageSettings(patch) {
      const led = readSettingsFile()
      led.settings = led.settings && typeof led.settings === 'object' ? led.settings : {}
      const p = patch || {}
      if (p.taskEnd && typeof p.taskEnd === 'object') led.settings.taskEnd = Object.assign({}, led.settings.taskEnd || {}, p.taskEnd)
      // 每轮消耗提示内容(自定义提示窗口)
      // v777：「等待交互提示」的交互开关（点角色是否也能关闭等待提示气泡）
      if (p.wait && typeof p.wait === 'object') led.settings.wait = Object.assign({}, led.settings.wait || {}, p.wait)
      // v863（用户报"取消勾选保存后重开仍是勾选"）：**写侧原来没有 subagent 分支** ⇒
      //   前端 PUT 的 { subagent: { mute:false } } 被静默丢掉，重开只能读到默认值(true=不提示)。
      //   这里只放行 mute 一个键（与其它分支一样，白名单式合并）。
      if (p.subagent && typeof p.subagent === 'object') {
        led.settings.subagent = Object.assign({}, led.settings.subagent || {}, { mute: p.subagent.mute !== false })
      }
      // v761（全局音效设置）：events 补丁逐事件合并（前端只发改动的那几个字段）
      if (p.events && typeof p.events === 'object') {
        led.settings.events = led.settings.events && typeof led.settings.events === 'object' ? led.settings.events : {}
        for (const k of Object.keys(p.events)) {
          if (!p.events[k] || typeof p.events[k] !== 'object') continue
          led.settings.events[k] = Object.assign({}, led.settings.events[k] || {}, p.events[k])
        }
        // v764：events.turnCost 的 autoClose / ttlSec 已摘除（真实来源是 .dshw-size.json 的
        // turnCostCloseMs）—— 老数据里若还留着，借着这次保存删掉；老前端若还发这两个键也一并丢掉。
        const tcEv = led.settings.events.turnCost
        if (tcEv && typeof tcEv === 'object') { delete tcEv.autoClose; delete tcEv.ttlSec }
      }
      // 「恢复默认」：只重置音效/提示类键（不动外观、位置、账本、角色与泡泡自定义）
      if (p.resetEvents === true) {
        led.settings.events = soundEventsDefaults()
        // v777：等待提示的交互开关也属于"提示类键" ⇒ 一起恢复出厂默认（charClose=false）
        led.settings.wait = { charClose: false }
        // 任务结束音也属于「音效类键」：宿主重置与面板显示必须口径一致（否则面板显示与真实状态撕裂）
        // v774：重置目标 = 新的出厂默认（开 + 内置 A）
        led.settings.taskEnd = { on: true, sel: 'frag:cost_a' }
      }
      if (!writeSettingsFile(led)) return { ok: false, error: '保存失败' }
      return { ok: true, settings: readUsageSettings() }
    }

    

    function readSizeConfig() {
      for (const p of SIZE_FILE_CANDIDATES) {
        try {
          const parsed = JSON.parse(fs.readFileSync(p, 'utf8'))
          if (parsed && typeof parsed.scale === 'number') {
            return {
              scale: parsed.scale,
              sound: parsed.sound !== false,
              vol: typeof parsed.vol === 'number' ? parsed.vol : 0.9,
              soundSet: typeof parsed.soundSet === 'string' && parsed.soundSet ? parsed.soundSet : 'duck',
              bubbleOn: parsed.bubbleOn !== false,
              // v866（用户要求）：按压/松开音的**独立**开关（原来是全局 soundOn 兼着当它用）
              pressOn: parsed.pressOn !== false,
              scrollGapOn: parsed.scrollGapOn === true,
              scrollGapPx: typeof parsed.scrollGapPx === 'number' ? Math.round(parsed.scrollGapPx) : 17,
              menuBtnHide: parsed.menuBtnHide === true,
            }
          }
        } catch (err) {}
      }
      return null
    }

    function writeSizeConfig(scale, sound, vol, soundSet, bubbleOn, pressOnArg, scrollGapOn, scrollGapPx, menuBtnHide) {
      const bo = bubbleOn !== false
      const po = pressOnArg !== false // v866：按压/松开音独立开关（默认开）
      const sgo = scrollGapOn === true
      const sgp = typeof scrollGapPx === 'number' && scrollGapPx > 0 ? Math.round(scrollGapPx) : 0
      const mbh = menuBtnHide === true
      const body = JSON.stringify({
        scale: scale,
        sound: sound !== false,
        vol: typeof vol === 'number' ? vol : 0.9,
        soundSet: typeof soundSet === 'string' && soundSet ? soundSet : 'duck',
        bubbleOn: bo,
        pressOn: po,
        scrollGapOn: sgo,
        scrollGapPx: sgp,
        menuBtnHide: mbh,
        updatedAt: new Date().toISOString(),
      })
      let lastSizeErr = null
      for (const p of SIZE_FILE_CANDIDATES) {
        try {
          fs.writeFileSync(p, body, 'utf8')
          return {
            ok: true,
            scale: scale,
            sound: sound !== false,
            vol: typeof vol === 'number' ? vol : 0.9,
            soundSet: typeof soundSet === 'string' && soundSet ? soundSet : 'duck',
            bubbleOn: bo,
            pressOn: po,
            scrollGapOn: sgo,
            scrollGapPx: sgp,
            menuBtnHide: mbh,
          }
        } catch (err) { lastSizeErr = err }
      }
      // #88 / #97 报告者建议：把底层原因（EPERM / EACCES / 路径问题…）带出去。
      // 原先无论哪个候选路径失败，返回的都是同一句固定文案，即使前端检查了响应也定位不到原因。
      return { ok: false, error: '无法持久化挂件尺寸' + (lastSizeErr && lastSizeErr.message ? '：' + lastSizeErr.message : '') }
    }

    function readBody(req) {
      return new Promise((resolve, reject) => {
        const chunks = []
        let size = 0
        req.on('data', (c) => {
          size += c.length
          if (size > 8192) {
            reject(new Error('body too large'))
            req.destroy()
            return
          }
          chunks.push(c)
        })
        req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
        req.on('error', reject)
      })
    }

    function readBodyMax(req, maxBytes) {
      return new Promise((resolve, reject) => {
        const chunks = []
        let size = 0
        req.on('data', (c) => {
          size += c.length
          if (size > maxBytes) {
            reject(new Error('body too large'))
            req.destroy()
            return
          }
          chunks.push(c)
        })
        req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
        req.on('error', reject)
      })
    }

    // —— 自定义角色存储：whale-roles/ 目录，每个角色一个 <id>.png + roles.json 索引 ——
    function pickRoleDir() {
      for (const p of ROLE_DIR_CANDIDATES) {
        try {
          fs.mkdirSync(p, { recursive: true })
          fs.accessSync(p, fs.constants.W_OK)
          return p
        } catch (err) {}
      }
      return ROLE_DIR_CANDIDATES[0]
    }

    function defaultRolesIndex() {
      return {
        version: 1,
        roles: [
          // 默认小鲸鱼初始置顶；pinnedAt=1 作为基线，任何新置顶（Date.now()）都会排在它上面
          { id: ROLE_DEFAULT_ID, name: '星枢娘', pinnedAt: 1, createdAt: 0 },
        ],
      }
    }

    function readRolesIndex() {
      const dir = pickRoleDir()
      try {
        const parsed = JSON.parse(fs.readFileSync(path.join(dir, ROLE_INDEX_NAME), 'utf8'))
        if (parsed && Array.isArray(parsed.roles)) {
          if (!parsed.roles.some((r) => r && r.id === ROLE_DEFAULT_ID)) {
            parsed.roles.unshift(defaultRolesIndex().roles[0])
          }
          return parsed
        }
      } catch (err) {}
      return defaultRolesIndex()
    }

    function writeRolesIndex(index) {
      const dir = pickRoleDir()
      try {
        fs.writeFileSync(path.join(dir, ROLE_INDEX_NAME), JSON.stringify(index, null, 2), 'utf8')
        return true
      } catch (err) {
        return false
      }
    }

    // 排序：置顶的在前（pinnedAt 大者先，即最新置顶在最上面），未置顶按创建时间倒序
    function sortRoles(roles) {
      return roles.slice().sort((a, b) => {
        const ap = a.pinnedAt && a.pinnedAt > 0 ? a.pinnedAt : 0
        const bp = b.pinnedAt && b.pinnedAt > 0 ? b.pinnedAt : 0
        if (ap && bp) return bp - ap
        if (ap) return -1
        if (bp) return 1
        return (b.createdAt || 0) - (a.createdAt || 0)
      })
    }

    function rolesPayload() {
      const index = readRolesIndex()
      return {
        ok: true,
        roles: sortRoles(index.roles).sort((a, b) => (b.id === ROLE_DEFAULT_ID) - (a.id === ROLE_DEFAULT_ID)).map((r) => ({
          id: r.id,
          name: r.id === ROLE_DEFAULT_ID ? '星枢娘' : String(r.name || r.id),
          url: r.id === ROLE_DEFAULT_ID ? '/dsh-whale/image.png' : '/dsh-whale/role-image.png?id=' + encodeURIComponent(r.id),
          pinned: !!(r.pinnedAt && r.pinnedAt > 0),
          pinnedAt: r.pinnedAt || null,
          createdAt: r.createdAt || null,
          // format: 'png' | 'gif' | 'apng'（旧角色无 format 字段 → png）
          format: r.format === 'gif' || r.format === 'apng' ? r.format : 'png',
        })).flatMap((r) => (r.id === ROLE_DEFAULT_ID ? [r, ...STAR_ROLES.map(([key, name]) => ({
          id: 'star_' + key, name, url: '/dsh-whale/role-image.png?id=star_' + key, pinned: false, pinnedAt: null, createdAt: null, format: 'png', builtin: true,
        }))] : [r])),
      }
    }

    // 角色文件按格式映射扩展名：gif→.gif，apng/png→.png（APNG 文件仍是 PNG 容器）
    function roleFileExt(format) {
      return format === 'gif' ? 'gif' : 'png'
    }

    function roleFilePath(id, format) {
      if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(id) || id === ROLE_DEFAULT_ID) return null
      return path.join(pickRoleDir(), id + '.' + roleFileExt(format))
    }

    function roleImagePath(id) {
      // 查找角色元数据确定扩展名；找不到默认 png
      const { role } = roleIndexFind(id)
      const format = role && (role.format === 'gif' || role.format === 'apng') ? role.format : 'png'
      const p = roleFilePath(id, format)
      return p
    }

    function roleIdFromUrl(url) {
      try {
        const q = String(url || '').split('?')[1] || ''
        const m = /(?:^|&)id=([^&]+)/.exec(q)
        return m ? decodeURIComponent(m[1]) : ''
      } catch (err) { return '' }
    }

    function roleIndexFind(id) {
      const index = readRolesIndex()
      const role = index.roles.find((r) => r && r.id === id)
      return { index, role }
    }

    // —— 自定义音频：whale-audio/ 目录，片段 <id>.wav + audio.json 索引 ——
    function pickAudioDir() {
      for (const p of AUDIO_DIR_CANDIDATES) {
        try {
          fs.mkdirSync(p, { recursive: true })
          fs.accessSync(p, fs.constants.W_OK)
          return p
        } catch (err) {}
      }
      return AUDIO_DIR_CANDIDATES[0]
    }

    function defaultAudioIndex() {
      return { version: 1, groups: [], fragments: [] }
    }

    function readAudioIndex() {
      const dir = pickAudioDir()
      try {
        const parsed = JSON.parse(fs.readFileSync(path.join(dir, AUDIO_INDEX_NAME), 'utf8'))
        if (parsed && Array.isArray(parsed.groups) && Array.isArray(parsed.fragments)) {
          return parsed
        }
      } catch (err) {}
      return defaultAudioIndex()
    }

    function writeAudioIndex(index) {
      const dir = pickAudioDir()
      try {
        fs.writeFileSync(path.join(dir, AUDIO_INDEX_NAME), JSON.stringify(index, null, 2), 'utf8')
        return true
      } catch (err) {
        return false
      }
    }

    // 自定义片段 id -> 文件路径；预设片段无文件
    function audioFragmentPath(id) {
      if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(id)) return null
      if (PRESET_FRAGMENTS[id]) return null
      return path.join(pickAudioDir(), id + '.wav')
    }

    function audioIdFromUrl(url) {
      try {
        const q = String(url || '').split('?')[1] || ''
        const m = /(?:^|&)id=([^&]+)/.exec(q)
        return m ? decodeURIComponent(m[1]) : ''
      } catch (err) { return '' }
    }

    // 片段列表：预设片段 + 用户自定义片段
    function audioFragmentsPayload() {
      const index = readAudioIndex()
      const presets = Object.keys(PRESET_FRAGMENTS).map((k) => ({
        id: k,
        name: PRESET_FRAGMENTS[k].name,
        preset: true,
      }))
      const custom = index.fragments.map((f) => ({
        id: f.id,
        name: String(f.name || f.id),
        preset: false,
        createdAt: f.createdAt || null,
      }))
      return presets.concat(custom)
    }

    // 音效组列表：预设组 + 用户自定义组（置顶优先，组内按创建时间倒序）
    function audioGroupsPayload() {
      const index = readAudioIndex()
      // 排序：置顶的自定义组最前，其次预设组，最后未置顶的自定义组（按创建时间倒序）
      const customs = index.groups.slice().map((g) => ({
        id: g.id,
        name: String(g.name || g.id),
        press: typeof g.press === 'string' ? g.press : null,
        release: typeof g.release === 'string' ? g.release : null,
        preset: false,
        pinned: !!(g.pinnedAt && g.pinnedAt > 0),
        pinnedAt: g.pinnedAt || null,
        createdAt: g.createdAt || 0,
      }))
      const pinned = customs.filter((g) => g.pinned).sort((a, b) => b.pinnedAt - a.pinnedAt)
      const unpinned = customs.filter((g) => !g.pinned).sort((a, b) => b.createdAt - a.createdAt)
      const presets = Object.keys(PRESET_GROUPS).map((k) => {
        const g = PRESET_GROUPS[k]
        return { id: g.id, name: g.name, press: g.press, release: g.release, preset: true, pinned: false, pinnedAt: null, createdAt: 0 }
      })
      return pinned.concat(presets, unpinned)
    }

    function audioPayload() {
      return {
        ok: true,
        groups: audioGroupsPayload(),
        fragments: audioFragmentsPayload(),
      }
    }

    // 取片段音频字节：内置随包片段 → 预设(SOUND_SETS) → 自定义 whale-audio/<id>.wav
    function loadAudioFragmentBytes(fragId) {
      if (BUILTIN_FRAGMENT_FILES[fragId]) {
        return loadSound(BUILTIN_FRAGMENT_FILES[fragId])
      }
      if (PRESET_FRAGMENTS[fragId]) {
        // 预设片段映射到对应音效文件：ya1->duck.press, ya2->duck.release, d1->fx1.press, d2->fx1.release
        const map = { ya1: ['duck', 'press'], ya2: ['duck', 'release'], d1: ['fx1', 'press'], d2: ['fx1', 'release'] }
        const [setName, slot] = map[fragId]
        const set = SOUND_SETS[setName]
        if (!set) return null
        return loadSound(set[slot])
      }
      const p = audioFragmentPath(fragId)
      if (!p) return null
      try {
        const bytes = fs.readFileSync(p)
        if (bytes && bytes.length > 0) return bytes
      } catch (err) {}
      return null
    }

    // 组内实际使用的片段：若自定义组引用的片段被删，回退到预设
    // 返回 '' 表示该槽显式留空（该事件静音），调用方应据此不发音频
    function groupFragmentId(groupId, slot) {
      const custom = readAudioIndex().groups.find((g) => g && g.id === groupId)
      if (custom) {
        const fid = custom[slot]
        if (fid === '') return ''
        if (fid) {
          if (PRESET_FRAGMENTS[fid]) return fid
          if (customFragExists(fid)) return fid
        }
        // 无字段/引用失效 → 回退预设：新组无引用时用 duck
        return slot === 'press' ? PRESET_GROUPS.duck.press : PRESET_GROUPS.duck.release
      }
      const preset = PRESET_GROUPS[groupId]
      if (preset) return preset[slot]
      return slot === 'press' ? PRESET_GROUPS.duck.press : PRESET_GROUPS.duck.release
    }

    function customFragExists(id) {
      try {
        const p = audioFragmentPath(id)
        if (!p) return false
        const st = fs.statSync(p)
        return st.isFile()
      } catch (err) { return false }
    }

    disposers.push(registerRoute({
      kind: 'exact',
      path: '/dsh-whale/image.png',
      handler: (req, res) => {
        try {
          const bytes = loadImage()
          res.writeHead(200, {
            'Content-Type': 'image/png',
            'Cache-Control': 'no-store',
            'Content-Length': String(bytes.length),
          })
          res.end(bytes)
        } catch (err) {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
          res.end('whale image unavailable: ' + String((err && err.message) || err))
        }
      },
    }))

    

    

    disposers.push(registerRoute({
      kind: 'exact',
      path: '/dsh-whale/last-turn.json',
      handler: (req, res) => {
        // 返回最近一轮已完成的对话消耗；seq 递增供前端判断「新的一轮」
        const payload = { ok: true, seq: lastTurnSeq }
        res.writeHead(200, JSON_HEADERS)
        res.end(JSON.stringify(payload))
      },
    }))

    disposers.push(registerRoute({
      kind: 'exact',
      path: '/dsh-whale/size.json',
      handler: async (req, res) => {
        if (req.method === 'PUT' || req.method === 'POST') {
          try {
            const body = await readBody(req)
            const parsed = JSON.parse(body)
            const scale = typeof parsed.scale === 'number' ? parsed.scale : null
            if (scale === null) {
              res.writeHead(400, JSON_HEADERS)
              res.end(JSON.stringify({ ok: false, error: 'missing scale' }))
              return
            }
            // issue #97：缺字段一律「沿用现有值」，绝不落默认 —— 否则任何不全的 PUT
            // （旧客户端 / 手写 curl / 加载竞态）都会把用户的设置洗成默认值。
            // 特别注意 scrollGapPx：读取默认是 17，而写入缺省曾是 0，会静默把避让宽度改掉。
            const old = readSizeConfig() || {}
            const pickB = (v, cur, dflt) => (typeof v === 'boolean' ? v : (typeof cur === 'boolean' ? cur : dflt))
            const pickN = (v, cur, dflt) => (typeof v === 'number' ? v : (typeof cur === 'number' ? cur : dflt))
            const pickS = (v, cur, dflt) => (typeof v === 'string' && v ? v : (typeof cur === 'string' && cur ? cur : dflt))
            // 用量模式变化时让余额缓存失效，下次请求立即按新模式计算
            
            const result = writeSizeConfig(
              scale,
              pickB(parsed.sound, old.sound, true),
              pickN(parsed.vol, old.vol, 0.9),
              pickS(parsed.soundSet, old.soundSet, 'duck'),
              pickB(parsed.bubbleOn, old.bubbleOn, true),
              pickB(parsed.pressOn, old.pressOn, true),
              pickB(parsed.scrollGapOn, old.scrollGapOn, false),
              pickN(parsed.scrollGapPx, old.scrollGapPx, 17),
              pickB(parsed.menuBtnHide, old.menuBtnHide, false)
            )
            res.writeHead(result.ok ? 200 : 500, JSON_HEADERS)
            res.end(JSON.stringify(result))
          } catch (err) {
            res.writeHead(400, JSON_HEADERS)
            res.end(JSON.stringify({ ok: false, error: String((err && err.message) || err) }))
          }
          return
        }
        res.writeHead(200, JSON_HEADERS)
        // v794：GET 也带上版本（客户端启动就会读这份配置 ⇒ 菜单底部那行版本小字**不必等余额请求**，
        //   余额首次请求失败时也不会一直空着 —— 这是用户报的"刚启动时版号消失"）
        res.end(JSON.stringify(Object.assign({}, readSizeConfig() || {}, {
          version: BUILD_VERSION,
          versionLabel: VERSION_LABEL,
        })))
      },
    }))

    disposers.push(registerRoute({
      kind: 'exact',
      path: '/dsh-whale/wait.json',
      handler: (req, res) => {
        // v761（issue #161）：等待用户交互的挂起状态（提问 / 授权）。
        // 沿用"宿主出状态 + 前端每秒轮询"的既有模式，不引入新通道。
        res.writeHead(200, JSON_HEADERS)
        res.end(JSON.stringify({
          ok: true,
          pending: waitState.pending,
          sessionName: waitState.sessionName || '',
        }))
      },
    }))
    // 数据来源全部是宿主已有状态；路径一律脱敏；**点开才请求，不轮询**。
    
    
    

    // 用量设置(任务结束音/余额预警/今日预算)
    disposers.push(registerRoute({
      kind: 'exact',
      path: '/dsh-whale/usage-settings.json',
      handler: async (req, res) => {
        try {
          if (req.method === 'PUT' || req.method === 'POST') {
            const body = await readBody(req)
            const parsed = JSON.parse(body || '{}')
            if (!parsed || typeof parsed !== 'object') throw new Error('bad body')
            const result = writeUsageSettings(parsed)
            res.writeHead(result.ok ? 200 : 400, JSON_HEADERS)
            res.end(JSON.stringify(result))
            return
          }
          res.writeHead(200, JSON_HEADERS)
          res.end(JSON.stringify({ ok: true, settings: readUsageSettings() }))
        } catch (err) {
          res.writeHead(400, JSON_HEADERS)
          res.end(JSON.stringify({ ok: false, error: String((err && err.message) || err) }))
        }
      },
    }))

    // 自定义 API 模型：GET 列表（含实时余额/今日已用/各模型提醒预算）
    // POST {action: model-settings}
    

    disposers.push(registerRoute({
      kind: 'exact',
      path: '/dsh-whale/roles.json',
      handler: async (req, res) => {
        if (req.method === 'POST' || req.method === 'PUT') {
          try {
            // 放宽到 30MB：支持最大 20MB 的 GIF（base64 膨胀约 1.33 倍）
            const body = await readBodyMax(req, 30 * 1024 * 1024)
            const parsed = JSON.parse(body)
            const name = String(parsed.name || '').trim().slice(0, 20) || '新角色'
            const image = String(parsed.image || '')
            const m = /^data:image\/(png|jpeg|webp|gif);base64,([A-Za-z0-9+/=]+)$/.exec(image)
            if (!m) {
              res.writeHead(400, JSON_HEADERS)
              res.end(JSON.stringify({ ok: false, error: 'invalid image data' }))
              return
            }
            const buf = Buffer.from(m[2], 'base64')
            if (buf.length < 8 || buf.length > 20 * 1024 * 1024) {
              res.writeHead(400, JSON_HEADERS)
              res.end(JSON.stringify({ ok: false, error: 'image too large' }))
              return
            }
            // format：客户端显式告知 gif/apng（APNG 的 dataURL 是 image/png，需客户端区分）；
            // 未显式给时按 dataURL 的 MIME 推断（gif→gif，其余 png）
            const declared = parsed.format === 'gif' ? 'gif' : (parsed.format === 'apng' ? 'apng' : null)
            const fmt = declared || (m[1] === 'gif' ? 'gif' : 'png')
            const id = 'role_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8)
            const dir = pickRoleDir()
            fs.writeFileSync(path.join(dir, id + '.' + roleFileExt(fmt)), buf)
            const index = readRolesIndex()
            index.roles.push({ id, name, format: fmt, pinnedAt: null, createdAt: Date.now() })
            writeRolesIndex(index)
            res.writeHead(200, JSON_HEADERS)
            res.end(JSON.stringify(rolesPayload()))
          } catch (err) {
            res.writeHead(400, JSON_HEADERS)
            res.end(JSON.stringify({ ok: false, error: String((err && err.message) || err).slice(0, 200) }))
          }
          return
        }
        res.writeHead(200, JSON_HEADERS)
        res.end(JSON.stringify(rolesPayload()))
      },
    }))

    disposers.push(registerRoute({
      kind: 'exact',
      path: '/dsh-whale/role-pin.json',
      handler: async (req, res) => {
        try {
          const body = await readBodyMax(req, 8192)
          const parsed = JSON.parse(body)
          const id = String(parsed.id || '')
          const { index, role } = roleIndexFind(id)
          if (!role) {
            res.writeHead(404, JSON_HEADERS)
            res.end(JSON.stringify({ ok: false, error: 'role not found' }))
            return
          }
          role.pinnedAt = parsed.pinned === true ? Date.now() : null
          writeRolesIndex(index)
          res.writeHead(200, JSON_HEADERS)
          res.end(JSON.stringify(rolesPayload()))
        } catch (err) {
          res.writeHead(400, JSON_HEADERS)
          res.end(JSON.stringify({ ok: false, error: String((err && err.message) || err).slice(0, 200) }))
        }
      },
    }))

    disposers.push(registerRoute({
      kind: 'exact',
      path: '/dsh-whale/role-delete.json',
      handler: async (req, res) => {
        try {
          const body = await readBodyMax(req, 8192)
          const parsed = JSON.parse(body)
          const id = String(parsed.id || '')
          if (id === ROLE_DEFAULT_ID) {
            res.writeHead(400, JSON_HEADERS)
            res.end(JSON.stringify({ ok: false, error: 'cannot delete default role' }))
            return
          }
          const { index, role } = roleIndexFind(id)
          if (!role) {
            res.writeHead(404, JSON_HEADERS)
            res.end(JSON.stringify({ ok: false, error: 'role not found' }))
            return
          }
          // 先按角色 format 确定文件路径（必须在从索引移除之前，否则查不到 format 默认成 png，删不掉 .gif）
          const fmt = role.format === 'gif' || role.format === 'apng' ? role.format : 'png'
          const p = roleFilePath(id, fmt)
          index.roles = index.roles.filter((r) => r.id !== id)
          writeRolesIndex(index)
          if (p) { try { fs.unlinkSync(p) } catch (err) {} }
          res.writeHead(200, JSON_HEADERS)
          res.end(JSON.stringify(rolesPayload()))
        } catch (err) {
          res.writeHead(400, JSON_HEADERS)
          res.end(JSON.stringify({ ok: false, error: String((err && err.message) || err).slice(0, 200) }))
        }
      },
    }))

    disposers.push(registerRoute({
      kind: 'exact',
      path: '/dsh-whale/role-image.png',
      handler: (req, res) => {
        try {
          const id = roleIdFromUrl(req.url)
          const star = starRoleFile(id)
          const p = star || roleImagePath(id)
          if (!p) throw new Error('bad role id')
          const bytes = fs.readFileSync(p)
          // 按角色格式返回对应 MIME：gif 动图 → image/gif；png/apng 都是 PNG 容器 → image/png
          const { role } = roleIndexFind(id)
          const mime = star ? 'image/webp' : role && role.format === 'gif' ? 'image/gif' : 'image/png'
          res.writeHead(200, {
            'Content-Type': mime,
            'Cache-Control': 'no-store',
            'Content-Length': String(bytes.length),
          })
          res.end(bytes)
        } catch (err) {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
          res.end('role image unavailable')
        }
      },
    }))

    disposers.push(registerRoute({
      kind: 'exact',
      path: '/dsh-whale/audio.json',
      handler: async (req, res) => {
        if (req.method === 'POST' || req.method === 'PUT') {
          try {
            const body = await readBodyMax(req, 8 * 1024 * 1024)
            const parsed = JSON.parse(body)
            const action = parsed.action
            const index = readAudioIndex()
            if (action === 'upload-fragment') {
              const name = String(parsed.name || '').trim().slice(0, 40) || '未命名音频'
              const audio = String(parsed.audio || '')
              const m = /^data:audio\/wav;base64,([A-Za-z0-9+/=]+)$/.exec(audio)
              if (!m) {
                res.writeHead(400, JSON_HEADERS)
                res.end(JSON.stringify({ ok: false, error: 'invalid wav data' }))
                return
              }
              const buf = Buffer.from(m[1], 'base64')
              if (buf.length < 44 || buf.length > 8 * 1024 * 1024) {
                res.writeHead(400, JSON_HEADERS)
                res.end(JSON.stringify({ ok: false, error: 'audio too large' }))
                return
              }
              const id = 'audio_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8)
              fs.writeFileSync(path.join(pickAudioDir(), id + '.wav'), buf)
              index.fragments.push({ id, name, createdAt: Date.now() })
              writeAudioIndex(index)
              res.writeHead(200, JSON_HEADERS)
              res.end(JSON.stringify({ ok: true, id, fragments: audioFragmentsPayload() }))
              return
            }
            if (action === 'save-group') {
              const id = String(parsed.id || '')
              const name = String(parsed.name || '').trim().slice(0, 20) || '未命名音效组'
              const press = String(parsed.press ?? '')
              const release = String(parsed.release ?? '')
              // 校验引用片段存在（预设或自定义）；空字符串=该槽留空(该事件静音)，允许保存
              const frags = audioFragmentsPayload().map((f) => f.id)
              const validPress = press === '' ? '' : (frags.includes(press) ? press : PRESET_GROUPS.duck.press)
              const validRelease = release === '' ? '' : (frags.includes(release) ? release : PRESET_GROUPS.duck.release)
              if (id && index.groups.some((g) => g.id === id)) {
                const g = index.groups.find((x) => x.id === id)
                g.name = name
                g.press = validPress
                g.release = validRelease
              } else {
                const gid = 'group_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8)
                index.groups.push({ id: gid, name, press: validPress, release: validRelease, pinnedAt: null, createdAt: Date.now() })
              }
              writeAudioIndex(index)
              res.writeHead(200, JSON_HEADERS)
              res.end(JSON.stringify({ ok: true, groups: audioGroupsPayload() }))
              return
            }
            if (action === 'delete-group') {
              const id = String(parsed.id || '')
              if (PRESET_GROUPS[id]) {
                res.writeHead(400, JSON_HEADERS)
                res.end(JSON.stringify({ ok: false, error: 'cannot delete preset group' }))
                return
              }
              index.groups = index.groups.filter((g) => g.id !== id)
              writeAudioIndex(index)
              res.writeHead(200, JSON_HEADERS)
              res.end(JSON.stringify({ ok: true, groups: audioGroupsPayload() }))
              return
            }
            if (action === 'delete-fragment') {
              const id = String(parsed.id || '')
              if (PRESET_FRAGMENTS[id]) {
                res.writeHead(400, JSON_HEADERS)
                res.end(JSON.stringify({ ok: false, error: 'cannot delete preset fragment' }))
                return
              }
              index.fragments = index.fragments.filter((f) => f.id !== id)
              writeAudioIndex(index)
              const p = audioFragmentPath(id)
              if (p) { try { fs.unlinkSync(p) } catch (err) {} }
              res.writeHead(200, JSON_HEADERS)
              res.end(JSON.stringify({ ok: true, fragments: audioFragmentsPayload(), groups: audioGroupsPayload() }))
              return
            }
            if (action === 'pin-group') {
              const id = String(parsed.id || '')
              const g = index.groups.find((x) => x.id === id)
              if (!g) {
                res.writeHead(404, JSON_HEADERS)
                res.end(JSON.stringify({ ok: false, error: 'group not found' }))
                return
              }
              g.pinnedAt = parsed.pinned === true ? Date.now() : null
              writeAudioIndex(index)
              res.writeHead(200, JSON_HEADERS)
              res.end(JSON.stringify({ ok: true, groups: audioGroupsPayload() }))
              return
            }
            res.writeHead(400, JSON_HEADERS)
            res.end(JSON.stringify({ ok: false, error: 'unknown action' }))
          } catch (err) {
            res.writeHead(400, JSON_HEADERS)
            res.end(JSON.stringify({ ok: false, error: String((err && err.message) || err).slice(0, 200) }))
          }
          return
        }
        res.writeHead(200, JSON_HEADERS)
        res.end(JSON.stringify(audioPayload()))
      },
    }))

    // v860（issue #226）：路由**不再以 .wav 结尾** —— 带后缀的 URL 会被部分环境（下载器/扩展/反代）
    //   当成"下载文件"劫持，导致试听与任务结束音无声。Content-Type 由 fragmentMime() 决定，
    //   与 URL 后缀无关 ⇒ 改成无后缀路径，同时**保留旧路径作为兼容别名**（老客户端仍能用）。
    const audioFragmentHandler = (req, res) => {
        try {
          const id = audioIdFromUrl(req.url)
          const bytes = loadAudioFragmentBytes(id)
          if (!bytes) throw new Error('bad fragment id')
          // 预设/内置片段可能是 mp3 也可能是 wav —— Content-Type 必须与字节匹配，
          // 否则浏览器解码路径/加载行为异常（MIME 与字节不符会导致听感差异）
          const mime = fragmentMime(id)
          res.writeHead(200, {
            'Content-Type': mime,
            'Cache-Control': 'no-store',
            'Content-Length': String(bytes.length),
          })
          res.end(bytes)
        } catch (err) {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
          res.end('audio fragment unavailable')
        }
      }
    disposers.push(registerRoute({ kind: 'exact', path: '/dsh-whale/audio-fragment', handler: audioFragmentHandler }))
    disposers.push(registerRoute({ kind: 'exact', path: '/dsh-whale/audio-fragment.wav', handler: audioFragmentHandler }))

    // 片段字节对应的 MIME：内置/预设片段按声明，自定义片段一律 wav
    function fragmentMime(fragId) {
      const f = PRESET_FRAGMENTS[fragId]
      return (f && f.mime) || 'audio/wav'
    }

    function loadSound(candidates) {
      for (const p of candidates) {
        try {
          const bytes = fs.readFileSync(p)
          if (bytes && bytes.length > 0) return bytes
        } catch (err) {}
      }
      return null
    }

    function serveSound(req, res, candidates) {
      const bytes = loadSound(candidates)
      if (!bytes) {
        // v752：404 也带 no-store。原来只有 200 分支有缓存头，失败的响应可能被浏览器/中间层
        // 缓存住，一旦缓存就会变成"永久没声音、刷新也没用"。
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
        res.end('sound unavailable')
        return
      }
      res.writeHead(200, {
        'Content-Type': 'audio/mpeg',
        'Cache-Control': 'no-store',
        'Content-Length': String(bytes.length),
      })
      res.end(bytes)
    }

    disposers.push(registerRoute({
      kind: 'exact',
      path: '/dsh-whale/sound/press.mp3',
      handler: (req, res) => {
        const set = SOUND_SETS[soundSetFromUrl(req.url)] || SOUND_SETS.duck
        // 自定义音效组：set 为组 id 时按组内 press 片段取音频
        const setName = soundSetFromUrl(req.url)
        if (setName && !SOUND_SETS[setName]) {
          const fragId = groupFragmentId(setName, 'press')
          if (fragId === '') { res.writeHead(204, { 'Cache-Control': 'no-store' }); res.end(); return } // 留空槽：该事件静音（v752：补 no-store，空响应不允许被缓存）
          const bytes = loadAudioFragmentBytes(fragId)
          if (bytes) {
            res.writeHead(200, {
              'Content-Type': fragmentMime(fragId),
              'Cache-Control': 'no-store',
              'Content-Length': String(bytes.length),
            })
            res.end(bytes)
            return
          }
        }
        serveSound(req, res, set.press)
      },
    }))

    disposers.push(registerRoute({
      kind: 'exact',
      path: '/dsh-whale/sound/release.mp3',
      handler: (req, res) => {
        const set = SOUND_SETS[soundSetFromUrl(req.url)] || SOUND_SETS.duck
        const setName = soundSetFromUrl(req.url)
        if (setName && !SOUND_SETS[setName]) {
          const fragId = groupFragmentId(setName, 'release')
          if (fragId === '') { res.writeHead(204, { 'Cache-Control': 'no-store' }); res.end(); return } // 留空槽：该事件静音（v752：补 no-store，空响应不允许被缓存）
          const bytes = loadAudioFragmentBytes(fragId)
          if (bytes) {
            res.writeHead(200, {
              'Content-Type': fragmentMime(fragId),
              'Cache-Control': 'no-store',
              'Content-Length': String(bytes.length),
            })
            res.end(bytes)
            return
          }
        }
        serveSound(req, res, set.release)
      },
    }))

    function pickBubbleImgDir() {
      for (const p of BUBBLE_IMG_DIR_CANDIDATES) {
        try {
          fs.mkdirSync(p, { recursive: true })
          fs.accessSync(p, fs.constants.W_OK)
          return p
        } catch (err) {}
      }
      return BUBBLE_IMG_DIR_CANDIDATES[0]
    }
    function defaultBubbleImgIndex() {
      return { version: 1, images: [] }
    }
    function readBubbleImgIndex() {
      try {
        const parsed = JSON.parse(fs.readFileSync(path.join(pickBubbleImgDir(), BUBBLE_IMG_INDEX_NAME), 'utf8'))
        if (parsed && Array.isArray(parsed.images)) return parsed
      } catch (err) {}
      return defaultBubbleImgIndex()
    }
    function writeBubbleImgIndex(index) {
      try {
        fs.writeFileSync(path.join(pickBubbleImgDir(), BUBBLE_IMG_INDEX_NAME), JSON.stringify(index, null, 2), 'utf8')
        return true
      } catch (err) {
        return false
      }
    }
    function bubbleImgPayload() {
      const index = readBubbleImgIndex()
      // 内置默认图常驻(先列出,不占 createdAt 排序;用户图库含同 id 时不重复)
      const seen = {}
      index.images.forEach((im) => { seen[im.id] = 1 })
      const builtins = DEFAULT_BUBBLE_IMGS.filter((d) => !seen[d.id]).map((d) => ({
        id: d.id,
        name: String(d.name || d.id),
        format: d.format === 'gif' ? 'gif' : 'png',
        url: '/dsh-whale/bubble-img.png?id=' + encodeURIComponent(d.id),
        createdAt: null,
        builtin: true,
      }))
      return {
        ok: true,
        images: builtins.concat(index.images.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).map((im) => ({
          id: im.id,
          name: String(im.name || im.id),
          format: im.format === 'gif' ? 'gif' : 'png',
          url: '/dsh-whale/bubble-img.png?id=' + encodeURIComponent(im.id),
          createdAt: im.createdAt || null,
        }))),
      }
    }
    function bubbleImgIdFromUrl(url) {
      try {
        const q = String(url || '').split('?')[1] || ''
        const m = /(?:^|&)id=([^&]+)/.exec(q)
        return m ? decodeURIComponent(m[1]) : ''
      } catch (err) { return '' }
    }
    function loadBubbleConfig() {
      for (const p of BUBBLE_FILE_CANDIDATES) {
        try {
          const parsed = JSON.parse(fs.readFileSync(p, 'utf8'))
          if (parsed && parsed.v === 1) return parsed
        } catch (err) {}
      }
      return null
    }
    // ===== v815：自定义泡泡框 —— 宿主侧净化 =====
    // 用户可以在"泡泡框"里写 SVG 代码 ⇒ 这些片段最终会进 innerHTML ⇒ **必须白名单化**：
    //   · 只放行无脚本、无外链的几何标签；
    //   · 标签属性只放行几何/描边类；
    //   · 直接删掉 <script>/<foreignObject>/on* 事件/href(javascript:)/style 里的 url()、expression。
    // 探针 `_v815-frame-lib-check.mjs` 带一批负样本（见 §验证），改这里必须同步那些断言。
    const FRAME_SVG_TAGS = ['path', 'ellipse', 'circle', 'rect', 'polygon', 'polyline', 'g']
    // v828：补 `r`（`<circle>` 的半径）—— 标签在白名单里却漏了属性，用户写 `<circle r="30"/>` 会被剥成画不出来
    const FRAME_SVG_ATTRS = ['d', 'points', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'width', 'height', 'fill', 'stroke',
      'stroke-width', 'stroke-dasharray', 'stroke-linejoin', 'stroke-linecap', 'transform', 'opacity', 'fill-opacity', 'stroke-opacity']
    function frameColorOk(v, def) {
      const s = String(v == null ? '' : v).trim()
      if (/^#[0-9a-fA-F]{3}$/.test(s) || /^#[0-9a-fA-F]{6}$/.test(s)) return s
      if (/^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(,\s*(0|1|0?\.\d+)\s*)?\)$/.test(s)) return s
      if (s === 'transparent' || s === 'none') return s
      return def
    }
    function frameNumIn(v, def, min, max) {
      const n = Number(v)
      let x = isFinite(n) ? n : def
      if (typeof min === 'number' && x < min) x = min
      if (typeof max === 'number' && x > max) x = max
      return Math.round(x * 1000) / 1000
    }
    function frameSvgSanitize(code) {
      let s = String(code == null ? '' : code).slice(0, 8000)
      if (!s) return ''
      // 整块危险元素直接删（含内容）
      s = s.replace(/<\s*(script|foreignObject|style|iframe|image|use|animate|set)\b[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
      s = s.replace(/<\s*(script|foreignObject|style|iframe|image|use|animate|set)\b[^>]*\/?>/gi, '')
      // 只保留白名单标签；其它标签（含自闭合）整体删除
      s = s.replace(/<\s*\/?\s*([A-Za-z][\w:-]*)((?:[^>"']|"[^"]*"|'[^']*')*)\/?>/g, (m0, tag, attrs) => {
        const t = String(tag)
        if (FRAME_SVG_TAGS.indexOf(t) < 0) return ''
        const closing = /^<\s*\//.test(m0)
        // v823（P2）：**保住自闭合的斜杠**。P0 首版一律重拼成 `<tag …>`，而内联 SVG 里 `<path>` 不是空元素
        //   ⇒ HTML 解析器会把后面的兄弟塞进它里面（`<path a/><path b/>` → path a > path b，子节点不渲染）
        //   ⇒ 用户写的多形状自定义 SVG 只有第一个能显示。P2 才引入"自定义 SVG 代码"，所以坑到这时才暴露。
        const selfClose = /\/\s*>$/.test(m0)
        let out = '<' + (closing ? '/' : '') + t
        if (!closing) {
          const re = /([A-Za-z][\w:-]*)\s*=\s*("([^"]*)"|'([^']*)')/g
          let m
          let kept = 0
          while ((m = re.exec(attrs))) {
            const name = String(m[1]).toLowerCase()
            const val = String(m[3] !== undefined ? m[3] : m[4])
            if (FRAME_SVG_ATTRS.indexOf(name) < 0) continue
            // 值里也不许出现 javascript:/url(/expression
            if (/javascript:|url\s*\(|expression\s*\(/i.test(val)) continue
            if (/[<>]/.test(val)) continue
            out += ' ' + name + '="' + val.replace(/"/g, '&quot;') + '"'
            kept++
          }
          void kept
        }
        return out + ((selfClose && !closing) ? '/>' : '>')
      })
      //   块删除与标签白名单都只处理"标签"，会留下裸文本 `alert(1)` —— 它在 SVG 里是惰性文本、不会执行，
      //   但把与形状无关的文字塞进 innerHTML 没有意义，也少留一条"文本被解释"的可能性。
      //   属性值里不可能含 < >（上面的属性白名单已拒），所以按 <…> 切分是安全的。
      s = s.replace(/[^<>]+(?=<|$)/g, '')
      return s
    }
    function frameSanitizeOne(raw, idx) {
      const s = raw && typeof raw === 'object' ? raw : {}
      let id = String(s.id == null ? '' : s.id).trim().slice(0, 64)
      if (!id) id = 'frame_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6)
      const slotsIn = s.slots && typeof s.slots === 'object' ? s.slots : {}
      function slot(kind) {
        const d = slotsIn[kind] && typeof slotsIn[kind] === 'object' ? slotsIn[kind] : {}
        const paint = d.paint && typeof d.paint === 'object' ? d.paint : {}
        const out = {
          dx: frameNumIn(d.dx, 0, -1026, 1026),
          dy: frameNumIn(d.dy, 0, -700, 700),
          scale: frameNumIn(d.scale, 1, 0.2, 4),
          kind: d.kind === 'image' ? 'image' : 'svg',
          svgPreset: ['classic', 'roundrect', 'zigzag', 'custom'].indexOf(String(d.svgPreset)) >= 0 ? String(d.svgPreset) : 'classic',
          svgCode: frameSvgSanitize(d.svgCode),
          imgId: String(d.imgId == null ? '' : d.imgId).slice(0, 64),
          imgScale: frameNumIn(d.imgScale, 1, 0.1, 6),
          imgOpacity: frameNumIn(d.imgOpacity, 1, 0, 1),
          paint: {
            bgOn: paint.bgOn === undefined ? true : paint.bgOn !== false,
            bg: frameColorOk(paint.bg, '#FFFFFF'),
            bgAlpha: frameNumIn(paint.bgAlpha, 1, 0, 1),
            lineOn: paint.lineOn === undefined ? true : paint.lineOn !== false,
            line: frameColorOk(paint.line, '#203170'),
            lineW: frameNumIn(paint.lineW, 18, 0, 120),
            lineAlpha: frameNumIn(paint.lineAlpha, 1, 0, 1),
            dashOn: paint.dashOn === true,
            dash: /^[0-9][0-9.,\s]*$/.test(String(paint.dash == null ? '' : paint.dash).trim()) ? String(paint.dash).trim().slice(0, 40) : '0',
            cap: ['butt', 'square', 'round'].indexOf(String(paint.cap)) >= 0 ? String(paint.cap) : 'round',
            join: ['miter', 'bevel', 'round'].indexOf(String(paint.join)) >= 0 ? String(paint.join) : 'round',
          },
        }
        if (kind === 'small1' || kind === 'small2') out.on = d.on === undefined ? true : d.on !== false
        return out
      }
      const safe = s.safe && typeof s.safe === 'object' ? s.safe : {}
      const w = frameNumIn(safe.w, 646, 40, 1026)
      const h = frameNumIn(safe.h, 400, 40, 700)
      return {
        id: id,
        name: String(s.name == null ? '' : s.name).trim().slice(0, 24) || ('泡泡框' + (idx + 1)),
        builtin: s.builtin === true,
        pinned: Math.round(frameNumIn(s.pinned, 0, 0, 9999)),
        createdAt: Math.round(frameNumIn(s.createdAt, Date.now(), 0, 1e15)),
        textColor: frameColorOk(s.textColor, ''),
        safe: { x: frameNumIn(safe.x, 190, 0, 1026 - w), y: frameNumIn(safe.y, 90, 0, 700 - h), w: w, h: h },
        slots: { big: slot('big'), small1: slot('small1'), small2: slot('small2') },
      }
    }
    // 整份框库净化：内置框强制只读（内容还原由前端做；宿主这里只保证"不许被改成非内置"）
    function framesSanitize(list, defId) {
      const arr = Array.isArray(list) ? list.slice(0, 50) : []
      const out = []
      for (let i = 0; i < arr.length; i++) {
        const f = frameSanitizeOne(arr[i], i)
        if (f.id === 'frame_classic') { f.builtin = true; f.name = '经典（内置）'; continue } // 内置框不进库（前端会补）
        out.push(f)
      }
      let def = String(defId == null ? '' : defId).slice(0, 64)
      if (!out.some((x) => x.id === def)) def = 'frame_classic'
      return { frames: out, defaultFrameId: def }
    }
    // items 里的"框引用 / 外观覆盖"：只保留已知形状的字段（逐字段白名单）
    function itemsSanitizeFrames(items) {
      const list = Array.isArray(items) ? items : []
      const cleanOne = (obj) => {
        if (!obj || typeof obj !== 'object') return obj
        const out = obj
        if (typeof out.frameId === 'string') out.frameId = out.frameId.slice(0, 64)
        else delete out.frameId
        const ov = out.frameOverride
        if (ov && typeof ov === 'object') {
          const keep = {}
          for (const slot of ['big', 'small1', 'small2']) {
            const raw = ov[slot]
            if (!raw || typeof raw !== 'object') continue
            const p = {}
            for (const k of ['bgOn', 'bg', 'bgAlpha', 'lineOn', 'line', 'lineW', 'lineAlpha', 'dashOn', 'dash', 'cap', 'join']) {
              if (Object.prototype.hasOwnProperty.call(raw, k)) p[k] = raw[k]
            }
            // 颜色/数值仍然过一遍校验，避免脏值写进配置
            const norm = frameSanitizeOne({ slots: { [slot]: { paint: p } } }, 0).slots[slot].paint
            const only = {}
            for (const k of Object.keys(p)) if (Object.prototype.hasOwnProperty.call(norm, k)) only[k] = norm[k]
            keep[slot] = only
          }
          if (Object.keys(keep).length) out.frameOverride = keep
          else delete out.frameOverride
        } else delete out.frameOverride
        return out
      }
      for (const it of list) {
        if (!it || typeof it !== 'object') continue
        cleanOne(it)
        if (it.kind === 'choice' && Array.isArray(it.options)) for (const o of it.options) { if (o) { cleanOne(o); if (o.item) cleanOne(o.item) } }
      }
      return list
    }
    function writeBubbleConfig(cfg) {
      const body = JSON.stringify(cfg, null, 2)
      for (const p of BUBBLE_FILE_CANDIDATES) {
        try { fs.writeFileSync(p, body, 'utf8'); return true } catch (err) {}
      }
      return false
    }

    disposers.push(registerRoute({
      kind: 'exact',
      path: '/dsh-whale/bubble.json',
      handler: async (req, res) => {
        try {
          if (req.method === 'POST' || req.method === 'PUT') {
            const body = await readBodyMax(req, 512 * 1024)
            const parsed = JSON.parse(body)
            if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.items) || !Array.isArray(parsed.lib)) {
              res.writeHead(400, JSON_HEADERS)
              res.end(JSON.stringify({ ok: false, error: 'invalid bubble config' }))
              return
            }
            // v727：tapAdvance =「点按角色推进泡泡队列」（只存布尔值，不放行其它字段）
            // v815：泡泡框（frames/defaultFrameId）与 items 上的框引用/外观覆盖走净化后落盘。
            //   没带 frames 的老客户端 ⇒ 不写这两个键（老配置零 churn）。
            const itemsClean = itemsSanitizeFrames(parsed.items)
            const cfg = { v: 1, items: itemsClean, lib: parsed.lib, tapAdvance: parsed.tapAdvance === true }
            if (Array.isArray(parsed.frames)) {
              const fr = framesSanitize(parsed.frames, parsed.defaultFrameId)
              cfg.frames = fr.frames
              cfg.defaultFrameId = fr.defaultFrameId
            }
            writeBubbleConfig(cfg)
            res.writeHead(200, JSON_HEADERS)
            res.end(JSON.stringify({ ok: true, config: cfg }))
            return
          }
          const cfg = loadBubbleConfig()
          res.writeHead(200, JSON_HEADERS)
          res.end(JSON.stringify({ ok: true, config: cfg }))
        } catch (err) {
          res.writeHead(400, JSON_HEADERS)
          res.end(JSON.stringify({ ok: false, error: String((err && err.message) || err).slice(0, 200) }))
        }
      },
    }))

    disposers.push(registerRoute({
      kind: 'exact',
      path: '/dsh-whale/bubble-imgs.json',
      handler: (req, res) => {
        res.writeHead(200, JSON_HEADERS)
        res.end(JSON.stringify(bubbleImgPayload()))
      },
    }))

    disposers.push(registerRoute({
      kind: 'exact',
      path: '/dsh-whale/bubble-img-upload.json',
      handler: async (req, res) => {
        try {
          const body = await readBodyMax(req, 10 * 1024 * 1024)
          const parsed = JSON.parse(body)
          const action = parsed && parsed.action
          const index = readBubbleImgIndex()
          if (action === 'upload') {
            const name = String(parsed.name || '').trim().slice(0, 40) || ''
            const data = String(parsed.data || '')
            const m = /^data:image\/(png|gif);base64,([A-Za-z0-9+/=]+)$/.exec(data)
            if (!m) {
              res.writeHead(400, JSON_HEADERS)
              res.end(JSON.stringify({ ok: false, error: 'invalid image data' }))
              return
            }
            const format = m[1] === 'gif' ? 'gif' : 'png'
            const buf = Buffer.from(m[2], 'base64')
            if (buf.length < 64 || buf.length > 8 * 1024 * 1024) {
              res.writeHead(400, JSON_HEADERS)
              res.end(JSON.stringify({ ok: false, error: 'image too large' }))
              return
            }
            const id = 'bimg_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8)
            fs.writeFileSync(path.join(pickBubbleImgDir(), id + '.' + format), buf)
            index.images.push({ id, name, format, createdAt: Date.now() })
            writeBubbleImgIndex(index)
            res.writeHead(200, JSON_HEADERS)
            res.end(JSON.stringify(bubbleImgPayload()))
            return
          }
          if (action === 'delete') {
            const id = String(parsed.id || '')
            const img = index.images.find((x) => x.id === id)
            if (!img) {
              res.writeHead(404, JSON_HEADERS)
              res.end(JSON.stringify({ ok: false, error: 'image not found' }))
              return
            }
            index.images = index.images.filter((x) => x.id !== id)
            writeBubbleImgIndex(index)
            const ext = img.format === 'gif' ? 'gif' : 'png'
            try { fs.unlinkSync(path.join(pickBubbleImgDir(), id + '.' + ext)) } catch (err) {}
            res.writeHead(200, JSON_HEADERS)
            res.end(JSON.stringify(bubbleImgPayload()))
            return
          }
          res.writeHead(400, JSON_HEADERS)
          res.end(JSON.stringify({ ok: false, error: 'unknown action' }))
        } catch (err) {
          res.writeHead(400, JSON_HEADERS)
          res.end(JSON.stringify({ ok: false, error: String((err && err.message) || err).slice(0, 200) }))
        }
      },
    }))

    disposers.push(registerRoute({
      kind: 'exact',
      path: '/dsh-whale/bubble-img.png',
      handler: (req, res) => {
        try {
          const id = bubbleImgIdFromUrl(req.url)
          // 1) 用户图库优先
          const index = readBubbleImgIndex()
          const img = index.images.find((x) => x.id === id)
          if (img) {
            const ext = img.format === 'gif' ? 'gif' : 'png'
            const bytes = fs.readFileSync(path.join(pickBubbleImgDir(), id + '.' + ext))
            res.writeHead(200, {
              'Content-Type': img.format === 'gif' ? 'image/gif' : 'image/png',
              'Cache-Control': 'no-store',
              'Content-Length': String(bytes.length),
            })
            res.end(bytes)
            return
          }
          // 2) 内置默认图回退(全新安装无用户图库时,泡泡序列引用的语义 id 也能出图)
          const def = DEFAULT_BUBBLE_IMGS.find((x) => x.id === id)
          if (def) {
            const bytes = loadBuiltinBubbleImgBytes(def)
            if (bytes) {
              res.writeHead(200, {
                'Content-Type': def.format === 'gif' ? 'image/gif' : 'image/png',
                'Cache-Control': 'no-store',
                'Content-Length': String(bytes.length),
              })
              res.end(bytes)
              return
            }
          }
          throw new Error('bad image id')
        } catch (err) {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
          res.end('bubble image unavailable')
        }
      },
    }))

    // —— 群星移植：跳舞用的歌 ——
    // 先用用户自己选的（放在数据文件夹），没有就看插件文件夹里有没有带（assets/dance，不随仓库上传）
    const DANCE_DIR = path.join(DSH_HOME, 'whale-dance')
    const DANCE_MIME = { mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', ogg: 'audio/ogg', opus: 'audio/ogg', flac: 'audio/flac', webm: 'audio/webm' }
    function danceSong() {
      for (const dir of [DANCE_DIR, path.join(PACKAGE_ROOT, 'assets', 'dance')]) {
        try {
          for (const file of fs.readdirSync(dir)) {
            const ext = path.extname(file).slice(1).toLowerCase()
            if (DANCE_MIME[ext]) return { file: path.join(dir, file), name: path.basename(file, path.extname(file)), mime: DANCE_MIME[ext] }
          }
        } catch (err) { /* 文件夹不存在 */ }
      }
      return null
    }
    disposers.push(registerRoute({
      kind: 'exact',
      path: '/dsh-whale/dance-music',
      handler: (req, res) => {
        const reply = (code, data) => { res.writeHead(code, JSON_HEADERS); res.end(JSON.stringify(data)) }
        if (req.method === 'POST') {
          const chunks = []
          let size = 0
          req.on('data', (c) => { size += c.length; if (size <= 60 * 1024 * 1024) chunks.push(c) })
          req.on('error', () => reply(400, { ok: false, error: '没收完整' }))
          req.on('end', () => {
            try {
              const raw = new URL(req.url, 'http://x').searchParams.get('name') || ''
              const ext = path.extname(raw).slice(1).toLowerCase()
              const name = path.basename(raw, path.extname(raw)).replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ').trim().slice(0, 80) || '歌'
              if (!DANCE_MIME[ext]) return reply(400, { ok: false, error: '不支持这种声音文件' })
              if (!size || size > 60 * 1024 * 1024) return reply(400, { ok: false, error: '文件是空的，或者超过 60 MB' })
              fs.mkdirSync(DANCE_DIR, { recursive: true })
              const temp = path.join(DANCE_DIR, 'new.part')
              fs.writeFileSync(temp, Buffer.concat(chunks))
              // 只留一首：换掉上次选的
              for (const old of fs.readdirSync(DANCE_DIR)) if (DANCE_MIME[path.extname(old).slice(1).toLowerCase()]) fs.unlinkSync(path.join(DANCE_DIR, old))
              fs.renameSync(temp, path.join(DANCE_DIR, name + '.' + ext))
              reply(200, { ok: true, name })
            } catch (err) { reply(500, { ok: false, error: '保存失败' }) }
          })
          return
        }
        const song = danceSong()
        if (!song) return reply(404, { ok: false, error: '还没有选歌' })
        try {
          const bytes = fs.readFileSync(song.file)
          res.writeHead(200, { 'Content-Type': song.mime, 'Cache-Control': 'no-store', 'Content-Length': String(bytes.length), 'X-Song-Name': encodeURIComponent(song.name) })
          res.end(bytes)
        } catch (err) { reply(500, { ok: false, error: '歌打不开' }) }
      },
    }))

          disposers.push(registerRoute({
      kind: 'exact',
      path: '/dsh-whale/widget.js',
      handler: (req, res) => {
        res.writeHead(200, {
          'Content-Type': 'application/javascript; charset=utf-8',
          'Cache-Control': 'no-store',
        })
        res.end(loadCharacters() + loadWidgetJs())
      },
    }))

    ctx.effect(() => () => {
      for (const d of disposers) {
        try { d() } catch (err) {}
      }
    })
    }) // ← 结束 root.inject(['webServer', 'connection'], cb)
  },
}
