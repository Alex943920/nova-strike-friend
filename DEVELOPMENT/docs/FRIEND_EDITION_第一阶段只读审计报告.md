# NOVA STRIKE — FRIEND EDITION
# macOS / Windows 双平台离线发行与源码保护专项
# 第一阶段只读审计报告

> **阶段状态：第一阶段（只读审计）完成，等待项目所有者批准。**
> 本阶段**未修改任何现有文件**（38 / 39 等工程与当前 NEW6 r5 候选文件一字节未动），未安装任何工具链，未生成任何发行包。
> 本报告中所有数字均来自对磁盘文件的只读命令与脚本实测；未在真实目标设备上验证的项目全部明确标注为「未验证」。

- 审计时间：2026-12-24
- 审计机器：macOS 26.6.2（Build 25G83），arm64，Apple M5，16 GB RAM，磁盘可用 211 GB
- 审计对象（当前候选）：`output/NOVA STRIKE/39_B67_NEW6专项治理_INTERNAL/nova_strike_NEW6_INTERNAL.html`
  - 版本号：`NS-INTERNAL-2026.12.24-r5`
  - 大小：2,875,649 bytes，23,224 行
  - sha256：`a027af46954310cb37257b715fb1ab94fee97574d6da9e1631bda906a2c4fc32`
  - 标记：`INTERNAL ONLY`（正式发行前需移除）
- 审计产物目录：`output/NOVA STRIKE/40_FRIEND_EDITION_发行专项/01_只读审计/`
  - `FRIEND_EDITION_第一阶段只读审计报告.md`（本文件）
  - `架构图.svg`（真实分层与行号架构图）
  - `file_inventory.json`（文件清单/哈希/脚本块/存档键/核心行号机器可读数据）

---

## 0. 审计结论摘要（先看这一段）

1. **当前游戏形态完全具备离线化基础**：单文件 HTML 内联了 Three.js r160（MIT）、全部游戏代码、5 张 base64 JPEG 菜单插画（共约 945 KB）与全部程序化 WebAudio 音效；**无外部字体、无音频文件、无 CDN、无远程 API、无自动更新器、无 Source Map**。唯一外部运行时依赖是第 9 行 `<script src="https://sdk.crazygames.com/crazygames-sdk-v3.js">`（CrazyGames 平台 SDK）；代码中 `initCrazyGames()` / `cgSyncGameplay()` / `SV` 全部有 `cgReady` 守卫与 try/catch 本地降级，**删除该 script 标签即可 100% 离线**（此前 WKWebView 测试中已在临时副本去标签验证可正常跑通）。
2. **Tauri 2 路线可行，但本机当前工具链与凭据存在硬缺口**：
   - 本机 **Rust / cargo / rustup / Tauri CLI 均未安装**，**完整 Xcode 未安装**（仅 Command Line Tools，`xcodebuild` 不可用），无 `brew`、无 `makensis`、无 `wine`；Node v22.23.4 / npm 10.9.9 可用。
   - **`security find-identity -v -p codesigning` 返回 0 个有效签名身份**，无 `APPLE_ID / APPLE_TEAM_ID / APPLE_APP_SPECIFIC_PASSWORD / APPLE_CERTIFICATE` 等公证凭据环境变量。→ **无法在本机执行 Developer ID 签名 + Hardened Runtime + Notarization + Staple**（不伪造）。
   - **Windows 真机不可用**：本机是 macOS，没有 Windows 10/11 x64 机器、无 Windows 交叉 NSIS 打包工具。→ **Windows 安装包构建与实机验收需要外部 Windows 环境（实机或 CI）**；在真机验证前不得宣布 Windows 部分通过。
3. **“Rust 原生编译核心战斗逻辑”与现有架构存在明确冲突（必须先报批）**：
   - 当前核心战斗模拟（`update(dt)` 656 行 + `shoot`/`spawnEnemy`/`killEnemy`/`hurtPlayer`/`nextRoom` + 4 个 Boss AI 约 390 行 + `B67AI` 1201 行等）全部内联在 868,810 字符 / 16,928 行的单脚本中，并与 Three.js 场景对象、粒子 `burst()/ring()`、音效 `tone()/S.*`、DOM 提示 `say()`/`$()`、相机 `camShake()` 深度交织（实测 `script#3` 内：`THREE.` 992 次、`scene.` 114 次、`player.` 125 次、`burst()` 74 次、`ring()` 175 次、`tone()` 86 次、`S.` 462 次、`document.` 155 次、`$()` 183 次）。
   - 若把核心逻辑迁到 Rust：Tauri 的 Rust↔WebView IPC 是异步 JSON 序列化，**无法承载 60Hz 逐帧战斗状态同步**；即便改为 Rust→WASM，也需要重写数千行并重构状态/渲染/音效边界，**高风险破坏数值一致性、确定性、输入状态机与性能**，与任务书“不得擅自大规模重写 / 不得破坏既有功能与数值”冲突。
   - **建议（待批准）**：FRIEND EDITION v1 采用 **Tauri 2 + Rust 外壳保护**：Rust 负责窗口/全屏/单实例/自定义协议/把压缩混淆后的游戏包 `include_bytes!` 内嵌进二进制从内存提供/完整性校验；前端做生产压缩 + 合理混淆 + 去 Source Map + 去调试入口；**Rust 核心战斗逻辑迁移不作为 v1 阻塞项**，如需做，列为单独批准的 Phase 3 专项（优先只迁纯逻辑低耦合函数到 WASM，并做逐项数值/性能对照）。
4. **现有源码是“局部模块化”，不是完整模块树**：只有菜单/生存托管/NEW5/NEW6 组件/39 专项性能模块有独立 `src/` 文件；**核心游戏 868 KB 脚本没有独立源文件**（只存在于基线 `38` HTML 内联中，r5 由 `39/build_internal.py` 对只读基线 `38` HTML 做 73 处锚点补丁构建）。→ 第二阶段第一步必须先做 **DEVELOPMENT 源冻结快照**（把 35/36/38/39 的全部 `src/`、构建脚本、基线 HTML 归档），而不是假设已有完整工程树。
5. **建议的 v1 最小风险路径**（详见第 10、13 节）：独立三目录 `DEVELOPMENT / PROTECTED_RELEASE / RELEASE_OUTPUT` → 冻结 r5 为 DEVELOPMENT → Tauri 2 独立发行工程（去 CrazyGames 外链、去 INTERNAL ONLY/调试导出）→ 生产压缩混淆 + 内嵌资源 → macOS 构建（本机先出 unsigned/ad-hoc 内部测试 DMG 验证点开即玩与离线；正式签名公证待凭据）→ Windows 构建在 Windows 实机/CI 完成并实机验收 → 全量回归、断网、源码暴露检查、启动耗时实测 → 交付 3 个文件。

---

## 1. 审计环境实测（只读命令输出摘要）

| 项目 | 实测结果 |
| --- | --- |
| 操作系统 / 架构 | macOS 26.6.2（Build 25G83），arm64 |
| CPU / 内存 / 磁盘 | Apple M5 / 16.0 GB / 根分区可用 211 GB |
| Node / npm | v22.23.4 / 10.9.9（`/Users/apple/.workbuddy-ai/binaries/node/...`） |
| Swift / clang | Swift 6.4（swift-driver 1.168.6）/ Apple clang 21.0.0（CLT 可用，此前已成功编译 WKWebView 测试器） |
| Xcode 完整应用 | **未安装**（`xcodebuild` 报 requires Xcode，仅 `/Library/Developer/CommandLineTools`） |
| Rust / cargo / rustup | **未安装（NOT FOUND）** |
| Tauri CLI | **未安装**（`cargo` 不存在；`npx --no-install tauri` 不可用） |
| 代码签名身份 | `security find-identity -v -p codesigning` → **0 valid identities found** |
| 公证工具 / 凭据 | `notarytool`、`stapler` 存在于 CLT 路径；**无 Apple 账号/Team/专用密码/证书环境变量** |
| Windows 构建工具 | `makensis` NOT FOUND，`wine` NOT FOUND，无 Windows SDK/机器 |
| Homebrew / git | brew NOT FOUND / git 2.54.0 |
| 网络（构建期） | `registry.npmjs.org` 返回 HTTP 200；`crates.io` 经代理返回 HTTP 403（cargo 源可达性需第二阶段实测；运行时离线不依赖网络） |
| 现有发行工程 | 工作区中 `tauri.conf.json` / `Cargo.toml` / `package.json` / `DEVELOPMENT` / `PROTECTED_RELEASE` / `RELEASE_OUTPUT` / `.git` 均 **0 个**（全新起步） |

---

## 2. 当前候选源码与构建链（真实证据）

### 2.1 候选版本

- 当前正式候选 = `39_B67_NEW6专项治理_INTERNAL/nova_strike_NEW6_INTERNAL.html`（r5，2,875,649 bytes，sha256 `a027af46…c4fc32`）。
- 注意：工作区存在两个并行目录 `37_B67_NEW6主菜单易用性/`、`37_B67_主菜单NEW6/`（其它窗口产物），**不是本候选源，不应纳入发行工程**。

### 2.2 构建链（逐层只读验证）

```
32_B67双人修复与AI队友/nova_strike_B67.html   （历史基线，只读）
        │
        ├─ 35_B67_主菜单重制/build_menu.py
        │      BASE = 32/.../nova_strike_B67.html
        │      + 35/src/{menu_core.js, menu_ui.js, menu_overhaul.css, survival_challenge_hosted.js, menu_art.generated.js}
        │      OUT  = 35/nova_strike_B67_menu.html
        │
        ├─ 36_B67_NEW5战斗优化/build_new5.py
        │      BASE = 32/.../nova_strike_B67.html
        │      + 36/src/{new5_core.js, survival_challenge.js}
        │      OUT  = 36/nova_strike_menu_NEW5.html 等
        │
        ├─ 38_B67_NEW6主菜单易用性重制/build_new6.py
        │      DEFAULT_BASE = 36/nova_strike_menu_NEW5.html
        │      + 38/src/{new6.js, new6.css}
        │      OUT  = 38/nova_strike_menu_NEW6.html（sha256 33abeafc…18483，只读基线）
        │
        └─ 39_B67_NEW6专项治理_INTERNAL/build_internal.py
               BASE = 38/nova_strike_menu_NEW6.html（强制校验 sha256 == 33abeafc…）
               + 73 处锚点补丁（每处强制 count==1）
               + 注入 5 个模块：src/{gameplay_core.js, inst_render.js, obstacle_opt.js, env_player_opt.js, shader_warmup.js}
               + 13 个内联 <script> 块逐一 node --check
               OUT = 39/nova_strike_NEW6_INTERNAL.html（r5，sha256 a027af46…）
```

**关键结论**：单 HTML 构建能力存在且确定性可复现（`build_internal.py` 连跑两次断言字节一致），但完整源不是单一目录：**需要 35 + 36 + 38 + 39 四个目录的 `src/` 与构建脚本**；`39` 目录当前 206.7 MB（含测试日志/截图/旧 zip），发行工程不能整目录拷入。

---

## 3. 真实架构图与调用关系

### 3.1 分层图（另见 `架构图.svg`，含精确行号）

```mermaid
flowchart TB
  subgraph SHELL["目标外壳（第二阶段提案，未实施）: Tauri 2 · Rust main"]
    direction LR
    MAC["macOS: WKWebView<br/>Universal Binary / DMG<br/>Developer ID + Notarization"]
    WIN["Windows 10/11 x64: WebView2<br/>NSIS + WebView2 离线安装器"]
    PROT["保护（建议）: include_bytes! 内嵌压缩混淆后的 HTML/JS<br/>自定义协议从内存提供 / 完整性校验 / 关闭 devtools"]
  end

  subgraph UI["① UI / 菜单层（JS 模块）"]
    MC["menu_core.js L21459<br/>MODES 五模式 / NSM API / 偏好与战绩"]
    N6["new6_ui.js L22056<br/>极简主菜单 + 五卡 + 内联配置"]
    ART["menu_art.generated.js L21447<br/>5×data:image/jpeg base64 (945KB)"]
    ENTRY["NSM.startMode(id) / doDeploy() L22799 / openOutpost() L22791"]
  end

  subgraph RT["② 启动与帧调度（script#3 / B66）"]
    INIT["initThree() L13695 → THREE.WebGLRenderer"]
    BOOT["b66Boot() L12359 → B66Loop rAF L11401"]
    FRAME["b66LegacyFrame(now) L19109<br/>dt≤0.05 → STEP 固定步长"]
    UPD["update(dt) L17693-18349 (656 行)"]
    RND["render(t) L18667-18980 (314 行)"]
    B66["B66State / InputManager / Mixer / Resources / FrameStats L11106-12431"]
  end

  subgraph CORE["③ 玩法核心（内联 script#3：868,810 chars / 16,928 行）"]
    RUN["newRun L15004 · nextRoom L15200-15425"]
    COMBAT["update/shoot/spawnEnemy/killEnemy/hurtPlayer<br/>L17693/15994/15850/16172/16273"]
    WPN["WEAPONS L14191 · EVO L14216 · RELICS · B61 Build Synergy L7815-8077"]
    BOSS["B58 敌人 L4876-5687 · B60 预警 L5688-6104<br/>B59 Boss AI L6105-7269（4 Boss）"]
    COOP["B67 Co-op L12435-12685 · B67AI L12711-13912<br/>B54 流场寻路 L15498-17244"]
    DIFF["PROFILES / nsDiffVal / nsEnemyDmgBonus<br/>src/gameplay_core.js (8.5KB)"]
    SURV["survival_challenge_hosted.js L20348-21446<br/>固定场导演 H.queue"]
  end

  subgraph REN["④ 渲染 / 资源 / 注入模块"]
    THREE["Three.js r160 MIT 内联 L2416-2423 (670KB)"]
    MODS["39 专项模块 L19356-20343<br/>inst_render / obstacle_opt / env_player_opt / shader_warmup"]
    B62["B62 音频 L8078-8470 / 特效 L8471-8741 / UI L8742-8925"]
    HDR["B50 HDR 后处理 L18403-19350"]
  end

  subgraph PLAT["⑤ 平台 / 输入 / 存档"]
    INPUT["B66 InputManager v3 L11615-11944 + keydownHandler L19191"]
    SAVE["SV.get/set L2563-2564 → localStorage (ns_* + NEW6 键)"]
    CG["CrazyGames 桥 L2448-2560<br/>唯一外链 sdk.crazygames.com L9（离线移除）"]
  end

  SHELL --> UI
  UI --> ENTRY
  ENTRY --> RUN
  INIT --> BOOT --> FRAME
  FRAME --> UPD --> COMBAT
  FRAME --> RND --> REN
  RUN --> COMBAT
  COMBAT --> WPN
  COMBAT --> BOSS
  COMBAT --> COOP
  COMBAT --> DIFF
  RUN --> SURV
  COMBAT --> SAVE
  SAVE --> CG
  UI --> SAVE
```

### 3.2 真实主循环调用链（逐字代码证据，最终 HTML 行号）

```
index HTML 启动
  └─ initThree()                         L13695  new THREE.WebGLRenderer({canvas:$('c'), antialias, powerPreference:'high-performance'})
  └─ b66Boot()                           L12359  注册 B66Loop、InputManager、Mixer、ResourceRegistry、GameState、B63/B67 模块
       └─ B66Loop.start()                L12389  → requestAnimationFrame → loop(now) L12290
            └─ B66Loop.frame(now, b66LegacyFrame)   L11401/L11444
                 └─ b66LegacyFrame(now)  L19109
                      ├─ cgSyncGameplay() L2454（离线时 cgReady=false 直接 return，try/catch）
                      ├─ dt = min(0.05, (now-last)/1000)  ← 受击顿帧 hitStop 时 dt=0
                      ├─ if (state==='play' && !paused && !loopFault):
                      │     while (acc>=STEP && guard++<3) b66TimedUpdate(STEP) → update(dt)  L17693-18349
                      └─ b66TimedRender(now/1000) → render(t)  L18667-18980
                           ├─ b59Tick / b61Render / b62Render / nsNew5RenderBullets / b62UiTick
                           ├─ 相机跟随、HUD、后处理 POST（B50）
                           └─ 39 模块实例化同步 / shader 预热已在 newRun/nextRoom 转场期完成
```

菜单与启动：
```
menu_core.js L21459 (NSM: MODES / prefs / startMode / getMode)
  └─ new6_ui.js L22056 渲染主菜单/模式页 → doDeploy() L22799（fade 170ms → NSM.startMode(modeId)）
       ├─ campaign: applyCampaignDifficulty() + applyAiAtLaunch(prefs.ai) + newRun(false,false)
       ├─ endless : applyBaselineDifficulty() + newRun(true,false)（不继承战役难度）
       ├─ coop    : 按 prefs.coopTeam ('local'|'std'|'over') 设置 coopMode/B67AI → newRun(false,false)
       ├─ versus  : 本地 1V1，对称 16/16，重置 P2 标签
       └─ survival: window.__NS_SURVIVAL__.hostLaunch(loadout[3], survDiff, survAim) → 固定场托管
Outpost 军械库：openOutpost() L22791 → state='shop'
```

---

## 4. 子系统真实实现位置与规模（FRIEND EDITION 迁移评估基础）

| 子系统 | 真实位置（r5 HTML 行号） | 代码形态 | 说明与耦合 |
| --- | --- | --- | --- |
| 引擎初始化 / WebGL2 | `initThree()` L13695；Three.js r160 L2416-2423 | 内联 JS + 内联库 | WebGLRenderer + ACES + PCF 阴影 + WebGL 上下文丢失守卫 |
| 帧循环 / 固定步长 | `B66Loop` L11401-11516；`b66LegacyFrame` L19109-19127；`b66Boot` L12359-12392 | 内联 JS | rAF → 固定步长 STEP，最多 3 步/帧；故障隔离 |
| **Combat Kernel（模拟核）** | `update(dt)` L17693-18349（656 行）；`b66LegacyFrame` L19109 | 内联 JS | `update` 内部含 `scene.`×9、`burst`×12、`ring`×12、`S.`×6、`player.`×8 → 与渲染/音效/DOM 副作用交织 |
| 渲染主函数 | `render(t)` L18667-18980（314 行）；`b66TimedRender` L12283 | 内联 JS | 调 b59Tick/b61Render/b62Render/B50 后处理等 |
| **Enemy AI** | 敌人行为在 `update(dt)` L17693-18349 敌人循环内（约 L17900-18150）；`think` 等函数；流场寻路 B54 L15498-17244 | 内联 JS | 近战预判 `nsMeleeLeadSteer`、射手/狙击 `nsLOS`、自爆/迫击/冲锋参数由 `nsDiffVal` 注入 |
| **Boss Behaviors** | `b59BossAI` L6873-6879 分发；`b59AI_Warden` L6882-6976、`b59AI_Overseer` L6979-7058、`b59AI_Hivemind` L7061-7120、`b59AI_Omega` L7124-7267（共约 390 行） | 内联 JS | 直接调用 `spawnEnemy/telegraph/aoeWarn/ring/burst/tone/S.*/camShake/say` |
| **Weapon Behaviors** | `WEAPONS` L14191；`shoot(shooter,aimOverride)` L15994-16055；`switchWeapon/cycleWeapon`；NEW5 红弹 `nsNew5RenderBullets`（script#4/新5补丁）；`b65` 射速/武器审计 L10836-10897 | 内联 JS + new5 补丁 | `shoot` 生成 Three Mesh、调粒子/音效/后坐力 |
| **Damage Calculation** | `hurtPlayer(d,v,src)` L16273-16327；`killEnemy(e)` L16172-16272；`nsEnemyDmgBonus`（src/gameplay_core.js） | 内联 JS + 模块 | 受击无敌帧 `nsDiffProfile().baseIv`；子弹伤害固定 1；碰撞加值三档化 |
| **Difficulty System** | `PROFILES`/`nsDiffProfile`/`nsDiffVal`（`src/gameplay_core.js` L?，8.5 KB）；`diffMul`（补丁 P05）；`hurtPlayer` baseIv；`nextRoom` 波次参数 | **独立模块** | 纯逻辑低耦合（`gameplay_core.js` 内 `THREE=0, document=0, renderer=0, scene=0`），最适合作为未来 WASM 试点 |
| **Enemy Spawn / Wave Logic** | `nextRoom` L15200-15425（225 行）；`nsSquadPlan`/`pickRoleWeights`（gameplay_core.js）；`spawnEnemy` L15850-15888；`hosted` 生存 `tick()` 在 script#10 L21062 起 | 内联 JS + 模块 | `nextRoom` 调 Three 掩体生成/传送门/房间主题，含 9 处 `THREE.` |
| **Build Synergies** | B61 Build Synergy Network L7815-8077（263 行）；`RELICS` L14161/14186/16382/16743/16774/17081；`EVO` L14216；升级三选一 L16757 起 | 内联 JS | 与 UI/卡牌/武器状态耦合，且部分依赖 `B61` 装置与 `B62` 特效 |
| **Co-op / AI Mate** | B67 Co-op 目标与 P2 武器 L12435-12685（251 行）；B67AI 模块 L12711-13912（1201 行） | 内联 JS | B67AI 内 `THREE.`×101、`S.`×68，直接操作玩家/射击/粒子 |
| 菜单系统 | `menu_core.js` script#12 L21459-22055；`new6_ui.js` script#13 L22056-22322；`menu_art.generated.js` L21447-21458 | **独立模块源码**（35/src, 38/src） | 与游戏通过 `NSM` API / DOM 交互；无 Three 依赖 |
| Survival 托管 | `survival_challenge_hosted.js` script#10 L20348-21446（55.5 KB） | **独立模块源码**（35/src） | 调 `game.stats.time`、`spawnEnemy`、`countAlive`、DOM HUD |
| 39 专项性能模块 | script#4-8 L19356-20343：`gameplay_core.js`(8.5KB) / `inst_render.js`(13.3KB) / `obstacle_opt.js`(7.3KB) / `env_player_opt.js`(8.4KB) / `shader_warmup.js`(5.8KB) | **独立模块源码**（39/src） | 包装 `spawnEnemy`/`spawnWall`/`buildPlayer`/`render`/`newRun`/`nextRoom`；与 Three 渲染强耦合（inst_render THREE×27、env_player_opt 等） |
| 音频 | `initAudio` L17146；B62 音频 L8078-8470；B65 混音 L10898-11034；B66 Mixer L11945-12140 | 内联 JS | 100% 程序化 WebAudio，无外部音频文件 |
| 输入 | B66 InputManager v3 L11615-11944；keydownHandler L19191；B65 改键 L10321-10554 | 内联 JS | 键鼠 + 触屏（`isTouch`）；无 pointer lock；无全屏 API 调用 |

**耦合度实测（script#3，868,810 chars / 16,928 行）**：`THREE.`×992、`scene.`×114、`player.`×125、`document.`×155、`$()`×183、`burst()`×74、`ring()`×175、`tone()`×86、`S.`×462、`Math.`×2078、`addEventListener`×48。
其中 `update(dt)` 656 行内部：`THREE.`×1、`scene.`×9、`player.`×8、`burst()`×12、`ring()`×12、`tone()`×3、`S.`×6。**这是反对“v1 强行把 Combat Kernel 整体迁 Rust”的直接代码证据**。

---

## 5. 模块化与单 HTML 构建能力

- **已具备**：
  - 确定性单 HTML 构建脚本：`39/build_internal.py`（35 KB，73 处锚点补丁记录在 `build_patch_audit.json`，每处校验 `count==1`，构建后对 13 个 `<script>` 块跑 `node --check`）。
  - 独立模块源：35/src（5 文件）、36/src（2 文件）、38/src（2 文件）、39/src（5 文件）。
- **缺口（影响第二阶段工程组织）**：
  - **核心游戏脚本（script#3，868 KB）没有独立 `.js` 源文件**，只存在于基线 `38` HTML 内联中（其历史来自 32→35→36→38 逐层注入）。如果直接对 r5 HTML 做混淆，必须保留原始 r5 HTML 作为 DEVELOPMENT 冻结源，同时归档 35/36/38/39 的 `src/` 与构建脚本以保证可追溯。
  - `39/` 目录 206.7 MB，其中绝大部分是测试脚本/截图/日志/压缩包，**不可整目录作为发行工程输入**。

---

## 6. 外部资源 / CDN / 字体 / 音效 / 网络请求审计

| 检查项 | 实测结果 | 离线处理建议 |
| --- | --- | --- |
| 外部 `<script src>` | **1 处**：L9 `<script src="https://sdk.crazygames.com/crazygames-sdk-v3.js">` | **移除该标签**；CrazyGames 桥已守卫（`initCrazyGames()` L2540 在 `window.CrazyGames` 缺失时立即 return；`cgSyncGameplay()` L2454 在 `!cgReady||!cgSdk` 时 return；`SV` 始终写 localStorage）。可选：进一步删除 `cgAdCurtain` DOM/CSS 与广告请求死代码（需回归确认无引用）。 |
| 外部 `<link>` / `@import` / `@font-face` | 0 / 0 / 0 | 无外部字体；CSS 使用系统字体栈（`-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif`、`ui-monospace` 等） |
| 其他 http(s) URL | 仅 Three.js 注释中的 `www.w3.org`×4、`threejs.org`×1、`discourse.threejs.org`×2（非请求） | 无需处理 |
| `fetch(` | 3 处，**全部位于 Three.js r160 压缩库内部**（L2422），游戏代码未调用 | 无需处理（离线可用） |
| XHR / WebSocket / EventSource / sendBeacon / WebTransport / RTCPeerConnection / serviceWorker / window.open | 全部 0 | — |
| 音频资源文件 | 0（无 `.mp3/.wav/.ogg`；全部为 WebAudio 振荡器/噪声程序化合成） | 无外部依赖 |
| 图片/字体资源 | 5 张 `data:image/jpeg;base64`（`menu_art.generated.js` L21450-21456，约 945 KB，全部内联）；无外部图片/字体文件 | 无外部依赖 |
| Source Map | `sourceMappingURL` 0 处 | 生产构建仍需确保 Terser/obfuscator 不生成 map |
| 自动更新 / 分析 SDK | 无 | Tauri 不安装 updater 插件 |
| CrazyGames 云存档 | `SV.get/set` 在 `cgReady && cgSdk.data` 时读写云存档 | 离线移除 SDK 后 `cgReady=false`，完全走 localStorage；**不影响存档键与格式** |

**结论**：除 CrazyGames 外链外，游戏已经是完全自包含的离线单文件；断网运行不存在远程依赖。

---

## 7. 存档格式、保存位置与迁移机制

### 7.1 存储格式与键（全部为 `localStorage` JSON 字符串）

核心 `SV` 封装（L2563-2564）：`SV.get(k,d)` / `SV.set(k,v)` 使用前缀 `ns_`，`JSON.stringify` 写入 `localStorage`（旧版兼容 `ns_duel` 等）。

| 键名 | 写入位置/用途 | 内容概要 |
| --- | --- | --- |
| `ns_meta` | `saveMeta()` L2580 | `{coins, points, hpBuys, hpRuns, skin, unlocked:{}, bestRoom, bestScore, runs, ach:{}, up:{hp,dmg,speed,roll,magnet}, endlessBest}`（永久进度/军械库/涂装/成就） |
| `ns_opts` | L2566-2575 | 设置 `{music:0.7, sfx:0.85, amb:0.55, shake:true}` |
| `ns_difficulty` / `ns_extreme` | SV keys | 战役难度 `normal/medium/extreme` 与旧版布尔镜像 |
| `ns_endless` / `ns_pvp` / `ns_duel` | SV keys | 模式开关与旧版别名 |
| `ns_coop` / `ns_aiMate` / `ns_aimMode` | SV keys | 合作、AI 搭档档位（off/std/over）、瞄准方式（auto/manual） |
| `ns_tut` | SV keys | 战役新手引导已完成标记 |
| `ns_keys` | B66 InputManager / B65 改键 | 自定义键位映射 |
| `nsMenu67_v1` | `menu_core.js` KEYS.prefs | NEW6 菜单偏好（模式配置：campaignDiff / ai / aim / coopTeam / surv{diff,aim,loadout}） |
| `nsMenuStats67_v1` | `menu_core.js` KEYS.stats | 战绩（pvp/coop 等） |
| `nsSurvLoadout67_v1` / `nsSurvDiff67_v1` / `nsSurvAim67_v1` | 生存配置独立存档 | 生存 3 武器顺序 / 难度 / 瞄准 |
| `nsSurvBest67_v1` | 生存纪录 | 各难度最佳存活时间、击杀、出战组合 |
| `nsMenu6Onboarded_v1` | new6_ui.js ONBOARD_KEY | 首次引导已跳过/完成标记 |

共 12 个 `ns_*` 键 + 7 个 NEW6 键（`nsMenu67_v1` 等），合计 19 个已知键；无 cookie / sessionStorage / IndexedDB。

### 7.2 跨平台与 Tauri 存档位置分析（需第二阶段实机验证）

- 存档内容均为平台无关 JSON 字符串，键名一致，**跨 macOS/Windows 格式兼容**，无二进制差异。
- 浏览器 `file://` 与 Tauri WebView 的 origin 不同，`localStorage` 不会自动从浏览器迁移（FRIEND EDITION 为新发行版，可接受；如需迁移旧浏览器存档，可在第二阶段提供一次性的导入脚本/引导，但非必须）。
- **风险点（必须实测）**：
  - macOS Tauri 使用 WKWebView，`localStorage` 持久化位于 WebKit 数据目录（随 app 的 identifier/数据容器），不在 `.app` 安装目录内（默认满足“用户数据目录”要求）；若使用自定义 scheme 提供内嵌页面，需确认 WKWebView 对自定义 origin 的 localStorage 持久化行为（Tauri 2 的 `useHttpsScheme` / `http://tauri.localhost` 方案可规避；需在 macOS 实机验证重启后读取、升级后保留）。
  - Windows Tauri 使用 WebView2，数据默认在 `%LOCALAPPDATA%\<identifier>\EBWebView\...`（不在安装目录）；卸载默认保留用户数据目录（需在 NSIS 安装器验证不主动删除 `%LOCALAPPDATA%` 存档）。
  - 安全写入：localStorage 本身为同步单键写入，游戏已用 `try/catch` 包裹 `SV.get/set`；若需要更强“安全写入/备份”，可在 Tauri 壳层增加定期导出 `ns_*` 到 `app_data_dir` 的 JSON 备份（不改变游戏内键与格式），但会涉及 JS↔Rust 接口，需批准后作为可选项。

---

## 8. 五种游戏模式入口与启动函数（真实源码位置）

| 模式 id | 中文名 | 启动路径 |
| --- | --- | --- |
| `campaign` | 战役行动 | `NSM.startMode('campaign')` → `applyCampaignDifficulty()` + `applyAiAtLaunch(prefs.ai)` + `newRun(false,false)` |
| `survival` | 生存挑战 | `NSM.startMode('survival')` → `window.__NS_SURVIVAL__.hostLaunch(loadout[3], survDiff, survAim)` → 固定场托管 `tick()`（script#10 L21062） |
| `endless` | 无尽模式 | `NSM.startMode('endless')` → `applyBaselineDifficulty()` + `newRun(true,false)`（不继承战役难度） |
| `versus` | 本地对战 1V1 | `NSM.startMode('versus')` → 对称 16/16、`pvpMode`、`resetP2Tag()` |
| `coop` | 本地/搭档合作 | `NSM.startMode('coop')` → 按 `prefs.coopTeam`（local/std/over）设 `coopMode`/`B67AI` → `newRun(false,false)` |
| Outpost（军械库） | 永久强化/解锁/涂装 | `openOutpost()` L22791 → `state='shop'`，返回主菜单 `state='menu'` |

所有模式共用 `newRun` / `nextRoom` / `update(dt)` / `render(t)` 核心；无任何远程服务调用。

---

## 9. 第三方库及许可证（实测）

| 组件 | 位置/形态 | 许可证 / 说明 | 发行处理 |
| --- | --- | --- | --- |
| **Three.js r160** | 内联 script#2，L2416-2423，669,884 chars | **MIT**（`Copyright 2010-2023 Three.js Authors`，`SPDX-License-Identifier: MIT`）；版本常量 `const e="160"` | 保留 MIT 许可声明（合规要求）；可继续内联在压缩包内（混淆时保留版权注释或随发行说明附 MIT 文本） |
| **CrazyGames HTML5 SDK v3** | 外部 `https://sdk.crazygames.com/crazygames-sdk-v3.js`（L9） | 平台专有 SDK，不在本仓库 | **离线发行必须移除**（不打包、不引用） |
| 其余代码 | 35/36/38/39 src 与内联 script#3/#4-#13 | NOVA STRIKE 自有代码 | 按发行保护策略压缩/混淆/内嵌 |
| 字体 | 系统字体栈（无字体文件） | 系统许可（不随包分发字体） | 无额外许可义务 |

> 说明：`menu_art.generated.js` 中的 5 张 JPEG 来自项目自有 `art/*.jpg`（`build_art.py` 生成），属项目自有素材。

---

## 10. 技术路线可行性与冲突评估（重点，需所有者决策）

### 10.1 Tauri 2 桌面壳：**可行，推荐**

- Tauri 2 在 macOS 使用 WKWebView、Windows 使用 WebView2（Chromium），与当前游戏的 WebGL2/Three.js r160 渲染方式兼容；此前我们已在 macOS `WKWebView 21624.5.1.11.3` 实跑完整游戏流程（含 WebGL2 实例化自定义 shader、5 模式、存档、离线），证明 **WKWebView 能运行本游戏**；WebView2 为 Chromium 内核，兼容性预期良好（**Windows 未实测**）。
- 窗口/全屏：游戏源码中 `requestFullscreen` 出现 **0 次**，目前无全屏切换 API；可由 Tauri 外壳提供原生窗口模式/全屏（标题栏/菜单/快捷键，调用 Tauri Window API），**无需改游戏逻辑**；窗口默认尺寸建议 1440×900（可自适应屏幕，最小 1024×640）。
- 资源内嵌保护：Tauri `frontendDist` 默认会把 `index.html` 放到 `.app/Contents/Resources` 或安装目录，**源码暴露面大**。建议（Phase 2 实施）：把生产压缩混淆后的 HTML 用 Rust `include_bytes!` 编进二进制（可选简单分片/异或，非强加密），通过 `tauri::Builder::register_uri_scheme_protocol` 从内存返回；`.app`/安装目录不落明文 HTML/JS；开启 `strip`、`lto`、`panic=abort`，release 不启用 devtools。这样普通用户解包 `.app`/安装目录也看不到原始 JS。注意：必须验证 WKWebView/WebView2 下 localStorage 在自定义协议 origin 的持久化（或采用 Tauri 的 `http://tauri.localhost` 方案）。
- 离线：不引入 updater 插件；不引入远程字体/图标；构建产物全本地。

### 10.2 Rust 迁移核心战斗逻辑：**与当前架构冲突，不建议作为 v1 前置条件**

- **冲突证据**（见第 4 节）：`update(dt)`（656 行）及 `shoot`/`killEnemy`/`hurtPlayer`/`nextRoom`/Boss AI/`B67AI` 直接操作 `scene`/`player`/`THREE.*`/粒子/音效/DOM 提示；`script#3` 单脚本 868 KB/16,928 行、`THREE.`×992、`S.`×462、`burst/ring/tone` 合计 335 次调用。游戏没有现成的“纯数据 + 渲染分离”接口。
- **边界调用问题**：Tauri Rust↔WebView IPC 是异步 JSON，不可能逐帧逐对象调用；必须做**批量状态数组同步**（每帧一次大块传输或 Rust→WASM 共享线性内存），这实际上等于把核心模拟重写为 WASM/Rust 引擎，并改变 `update(dt)` 内部与粒子/音效的同步副作用调用顺序 → **玩法行为、数值与性能都有高风险回归**。
- **建议方案（需批准）**：
  - **v1（推荐）**：Tauri 2 + Rust 外壳负责窗口/协议/内嵌资源/完整性校验/单实例；核心逻辑保持现有 JS（生产压缩 + 合理混淆 + 无 Source Map + 无调试出口 + 无明文磁盘文件），保护强度对“普通用户和常见解包工具”已显著提高；不宣称绝对防逆向。
  - **可选 Phase 3（需单独批准）**：Rust→WebAssembly 渐进迁移**纯逻辑低耦合模块**，首选 `src/gameplay_core.js`（`PROFILES`/`nsDiffVal`/`nsEnemyDmgBonus`/`nsDiffProfile`/`nsRoomExtra`/`nsSquadPlan`/`pickRoleWeights`/`nsLOS`/`nsMeleeLeadSteer`/`NSGrid`，8.5 KB，`THREE=0/document=0/renderer=0/scene=0`）；再做数值一致性（N=16 参考 AI 曲线逐项对比）与性能基准（不能比 JS 慢）。Combat Kernel 全量迁移不建议，除非所有者接受“等价重构 + 完整回归 + 可能改变行为”的代价。

### 10.3 签名 / 公证 / Windows 构建：**当前本机阻塞项**

| 要求 | 本机现状 | 结论与需要的外部条件 |
| --- | --- | --- |
| macOS Universal Binary（arm64 + x86_64） | Apple M5；Rust 未安装；x86_64 target 未安装 | 第二阶段安装 Rust 后可 `rustup target add x86_64-apple-darwin` 交叉编译 universal；需实测 x86_64 版本（本机无法真机运行 Intel，只能 `lipo -info` 验证架构与 Rosetta 下测试） |
| macOS DMG 安装包 | `hdiutil` 可用（CLT） | 可制作 DMG；`create-dmg`/Tauri bundler 生成 DMG 需实测 |
| Developer ID 签名 + Hardened Runtime | **0 个签名身份**，无 Xcode 完整应用 | **无法执行**。需所有者提供 `Developer ID Application` 证书（.p12 + 密码）及钥匙串导入；或明确接受内部测试版 ad-hoc/未签名（会被 Gatekeeper 拦截，需右键打开）——**不伪造签名** |
| Apple Notarization + Staple | `notarytool`/`stapler` 存在，无 Apple ID/Team/专用密码或 API Key | **无法执行**。需所有者提供公证凭据后执行 `xcrun notarytool submit --wait` + `xcrun stapler staple`，并保留真实日志 |
| Windows x64 EXE（NSIS + WebView2 离线依赖） | 无 Windows 机器、无 makensis、无 wine；macOS 上 Tauri 官方不支持直接打包 Windows 安装器 | **无法在本机完成**。需提供 Windows 10/11 x64 实机，或允许在 Windows CI（如 GitHub Actions `windows-latest`）构建后由所有者在 Windows 实机安装验收；WebView2 离线安装器（固定版本 `.exe`）需下载并随 NSIS 打包（约 130MB+） |
| Windows 实机测试 | 无 | **全部 Windows 验收项（安装、点开即玩、离线、存档路径、WebView2、启动耗时、5 模式回归、逆向检查）必须标记为未验证**，直到在真机实测 |
| 启动耗时目标（冷启动到主菜单 ≤5s，慢机 ≤10s） | 未实测 Tauri 壳；参考：r5 单文件在 WKWebView 首次 `newRun` 有一次性 shader 编译长任务约 190–234ms（此前测试记录） | 第二阶段在真实 Mac 与 Windows 机器上测量并记录；不虚构 |

### 10.4 源码保护与资源完整性（方案要点）

- 生产构建删除 Source Map、开发注释/调试日志（`console.log/debug`，谨慎处理 `console.warn/error` 中用于故障诊断的必要日志；现有 `console.warn` 92 处、`console.error` 67 处，需逐类评估避免删掉 WebGL 上下文丢失提示等运行时反馈）、移除 `__NS_*` 调试导出与 F3 `showPerfDiag` 调试面板、移除 `INTERNAL ONLY` 徽标/标题/meta 标记、移除 `window.__NS_SURVIVAL__`?（注意：`__NS_SURVIVAL__` 是生存模式托管运行所需，**不能删**，只能保留但不出现在普通 UI）。
- 前端 JS 用 Terser 压缩 + javascript-obfuscator 合理混淆（字符串数组/控制流平坦化适度，避免过度混淆导致性能下降与启动变慢）；保留 Three.js MIT 许可声明。
- 资源完整性：Tauri 启动时校验内嵌资源哈希或对包签名（Rust 内置 SHA-256 常量校验）；不需要远程校验（离线要求）。
- 诚实声明：混淆、加密、Rust 编译都不能绝对防止专业逆向；目标是显著提高普通用户与常见工具提取/阅读难度。

---

## 11. 文件清单（当前可复用输入）

### 11.1 源码与构建脚本（建议冻结进 DEVELOPMENT）

| 目录/文件 | 大小 | 说明 |
| --- | --- | --- |
| `35_B67_主菜单重制/src/menu_core.js` | 28,827 B | NSM 核心（MODES/偏好/战绩） |
| `35_.../src/menu_ui.js` | 67,055 B | 旧菜单 UI（被 NEW6 替换，保留历史） |
| `35_.../src/menu_overhaul.css` | 56,805 B | 菜单样式 |
| `35_.../src/survival_challenge_hosted.js` | 56,886 B | Survival 托管导演 |
| `35_.../src/menu_art.generated.js` | 945,230 B | 5 张 base64 JPEG 插画 |
| `35_.../build_menu.py`、`build_art.py` | 4,565 / 1,037 B | 构建脚本 |
| `36_B67_NEW5战斗优化/src/new5_core.js` | 4,507 B | NEW5 战斗补丁（红弹光晕/炸弹清理/生存防僵直） |
| `36_.../src/survival_challenge.js` | 52,749 B | 生存挑战旧版源码 |
| `36_.../build_new5.py` | 7,516 B | 构建脚本 |
| `38_B67_NEW6主菜单易用性重制/src/new6.js` | 63,338 B | NEW6 菜单组件（即 script#13 new6_ui） |
| `38_.../src/new6.css` | 53,956 B | NEW6 菜单样式 |
| `38_.../build_new6.py` | 5,027 B | 构建脚本 |
| `38_.../nova_strike_menu_NEW6.html` | 约 2.8 MB | **只读基线**（sha256 33abeafc…18483） |
| `39_.../src/gameplay_core.js` | 9,378 B | 空间网格/难度画像/小队配比/近战预判/LOS |
| `39_.../src/inst_render.js` | 14,163 B | 敌人/血条 InstancedMesh 合批 |
| `39_.../src/obstacle_opt.js` | 7,743 B | 掩体合并/材质收敛 |
| `39_.../src/env_player_opt.js` | 8,868 B | 玩家/场地静态合并 |
| `39_.../src/shader_warmup.js` | 6,351 B | Shader 预热 |
| `39_.../src/new6_menu_ref.js` | 63,338 B | 仅参考副本（与 38/src/new6.js 同内容） |
| `39_.../build_internal.py` | 35,075 B | r5 构建脚本（73 处补丁，自动记录 before/after） |
| `39_.../nova_strike_NEW6_INTERNAL.html` | 2,875,649 B | **当前候选 r5**（sha256 a027af46…c4fc32） |
| `39_.../测试脚本/日志/build_patch_audit.json` | — | 73 处补丁逐字 before/after 证据 |

### 11.2 发行包必须排除的内容（当前 39 目录 206.7 MB，绝不可整目录打包）

- `39_.../测试脚本/`（全部测试、截图、日志、历史 zip）
- `39_.../截图/`、`__pycache__`、`.DS_Store`
- `39_.../ChatGPT代码审查报告/`、各种 `*.zip`、`NEW6_专项治理报告_INTERNAL_ONLY.md`
- 所有 `37_*` 并行窗口目录、`33/34` 等历史分支
- 任何 `.git`（当前工作区无 git）、任何凭据/证书/私钥（当前未发现）
- 开发/调试出口：`INTERNAL ONLY` 徽标/标题/meta、`window.__NS_INTERNAL__`、`__NS_INST_STATS__`/`__NS_OB_STATS__`/`__NS_ENV_STATS__`/`__NS_WARM_STATS__`/`__NS_INST_WARM_SAMPLES__`、F3 `showPerfDiag` 调试面板（需评估依赖后移除/禁用）、`console.warn` 中 Three.js 弃用提示与开发诊断等。

---

## 12. 风险清单（按严重度排序）

| 编号 | 风险 | 严重度 | 概率 | 依据/证据 | 缓解方案 |
| --- | --- | --- | --- | --- | --- |
| R01 | **无法在本机完成 macOS 正式签名/公证** | 阻塞（对正式发行） | 已发生 | `security find-identity` = 0；无 Apple 凭据 | 请所有者提供 Developer ID 证书 + 公证凭据；之前先出未签名内部测试 DMG 验证流程；不伪造 |
| R02 | **无法在本机完成 Windows 构建与实机验收** | 阻塞（对正式发行） | 已发生 | macOS 机器、无 Windows SDK/NSIS/wine/Windows 实机 | 需 Windows 实机或 CI（windows-latest）+ 所有者 Windows 实机验收；此前 Windows 项全部标记未验证 |
| R03 | **Rust 核心逻辑迁移可能破坏数值/性能/状态机** | 高 | 高（若强迁） | `update(dt)` 与 THREE/scene/音效/DOM 强耦合（耦合计数见第 4 节）；核心无独立源码模块 | v1 不迁 Combat Kernel；Rust 仅外壳保护；若需迁移，单列 Phase 3 WASM 试点并逐项数值/性能对照 |
| R04 | **Tauri 自定义协议 origin 下 localStorage 持久化不确定** | 高 | 中 | WKWebView 自定义 scheme origin 可能影响 localStorage；需实机验证 | Phase 2 先在 macOS 实测 `useHttpsScheme`/`http://tauri.localhost` 下存档重启持久化；不行则用 Tauri 标准前端协议（同时调整资源内嵌方式） |
| R05 | **构建工具链缺失（Rust/cargo/Tauri CLI/Xcode 完整版）** | 中高 | 已发生 | `rustc`/`cargo` NOT FOUND；`xcodebuild` 报 requires Xcode；`crates.io` 403 | 第二阶段联网安装 rustup/cargo/tauri-cli（构建期一次性），确认 crates 源可达；或使用预装 Rust 的 CI；**运行时仍完全离线** |
| R06 | **Tauri 内嵌资源 + 混淆后启动耗时可能超 5s 目标** | 中 | 中 | 未实测；r5 首次运行有 190–234ms 长任务（此前测试）；单文件 2.87MB + Three.js 670KB | 目标机器实测冷启动；必要时懒加载/预热优化；如实记录慢机数据，不虚构 |
| R07 | **移除 CrazyGames 脚本/广告代码可能影响未知引用** | 中 | 低 | `cgSyncGameplay` 被 L11085/12203/12313/19113/19304 调用；`cgAdCurtain` DOM/CSS 存在 | 最小改动=只删 L9 外链（已有守卫）；额外清理广告代码必须跑全量回归（Chrome 58、WebKit、legacy） |
| R08 | **混淆/压缩破坏内联代码依赖（全局变量名、eval、Function 构造、字符串匹配）** | 中 | 中 | 核心脚本大量顶层 `let/const` 跨 script 共享、模块按全局名查找（如 `typeof b61Tick==='function'`） | 只在**单 HTML 内整体作用域**做安全混淆（避免破坏跨 script 全局名），用 Terser 先压缩并跑 58 项回归 + 数值模拟对照；保留一个 unminified 内部对照版本用于定位 |
| R09 | **移除调试出口时误删必需运行时接口** | 中 | 中 | `window.__NS_SURVIVAL__` 是生存模式 API（7 处引用）；`window.NSM_HOST_SURVIVAL` 被 hosted 读取；`shader_warmup` 依赖 `__NS_INST_WARM_SAMPLES__` | 区分“运行时接口”与“调试统计导出”，逐项 grep 引用后移除；全量回归验证 |
| R10 | **WKWebView / WebView2 与 Chrome 行为差异（性能/输入/存档/全屏）** | 中 | 中 | 此前 WebKit 测试全过（13/13+6/6），但离屏窗口 rAF 节流；Windows 未测 | Phase 2 在 macOS WKWebView 实机窗口验证；Windows 实机验证 WebView2；记录未验证项 |
| R11 | **macOS Universal Binary x86_64 分支无法本机真机验证** | 中 | 中 | 本机 arm64；无 Intel Mac | `lipo -info` 验证架构；必要时 Rosetta 运行 arm64 不能验证 x86_64，需 Intel 机或明确标注未验证 |
| R12 | **打包误包含开发工程/测试脚本/日志（39 目录 206.7MB）** | 中 | 低 | 39 含大量测试/截图/日志/历史 zip | 发行工程独立目录 `PROTECTED_RELEASE/RELEASE_OUTPUT`，白名单复制；交付前做包内容清单审计 |
| R13 | **MIT 许可合规：混淆删除 Three.js 版权声明** | 中 | 低 | Three.js r160 MIT 要求保留版权与许可声明 | 在发行包/关于页/资源中保留 Three.js MIT 许可文本；混淆配置保留 license 注释或用 banner |
| R14 | **存档键在不同 origin/升级间丢失** | 中 | 低-中 | localStorage 按 origin 隔离；file:// 与 tauri:// 不同；升级若改 identifier 会换目录 | 固定 Tauri identifier（如 `com.novastrike.game`）不随意修改；实测覆盖安装/升级后存档保留；卸载默认保留用户数据 |
| R15 | **Node/npm 混淆工具引入供应链/安装失败** | 低-中 | 低 | 需从 npm 安装 terser/javascript-obfuscator（构建期） | 锁定版本 package-lock.json；可审计的本地 devDependencies；构建日志留存 |
| R16 | **时间目标压力导致跳过真实测试（流程风险）** | 高（流程） | 中 | 任务要求质量优先、不得把能启动当验收通过 | 按 Phase 0–7 门禁执行；每阶段产出真实日志；未实测项明确标注 |

---

## 13. 建议实施顺序（待批准后执行）

| 阶段 | 内容 | 产出 / 验收门 |
| --- | --- | --- |
| **Phase 0（现在）** | 所有者审阅本审计报告并批准路线与决策项 | 书面批准；未批准前不写发行代码 |
| Phase 1 | 冻结 DEVELOPMENT：新建 `40_FRIEND_EDITION_发行专项/{DEVELOPMENT,PROTECTED_RELEASE,RELEASE_OUTPUT}`；把 35/36/38/39 的 `src/`、构建脚本、r5 HTML、`build_patch_audit.json` 白名单复制到 DEVELOPMENT 并记录哈希；建立版本号与构建日志 | 源快照可重复构建 r5 字节一致；原始目录零改动 |
| Phase 2 | 工具链准备（联网安装 Rust/rustup/tauri-cli 或确认 CI）；建立独立 Tauri 2 工程 `PROTECTED_RELEASE/`：`tauri.conf.json`（identifier、窗口 1440×900 可全屏、无 updater、devtools 关闭）、Rust main（单实例/窗口/自定义协议或内嵌资源）、前端生产构建（Terser + 混淆 + 去 source map + 去调试导出 + 移除 CrazyGames 外链 + 移除 INTERNAL ONLY） | 本地开发运行 + 离线运行；macOS 初步 DMG（先未签名）可双击打开到主菜单；无外链请求 |
| Phase 3（可选，需单独批准） | 核心逻辑保护增强：优先评估纯函数模块 WASM 化；不做 Combat Kernel 全量重写；如批准则先做数值/性能对照 | 逐项对照报告；性能不退化；玩法一致 |
| Phase 4 | macOS 正式打包：Universal Binary、DMG、Developer ID 签名、Hardened Runtime、Notarization、Staple（凭据到位后）；若凭据未到，仅产出 unsigned 内部测试 DMG 并明确标注未签名未公证 | `codesign -dv --verbose=4`、`spctl -a -vv`、`xcrun stapler validate` 真实日志；冷启动耗时实测 |
| Phase 5 | Windows 构建（Windows 实机/CI）：NSIS + WebView2 离线安装器 + 桌面快捷方式；在 Windows 10/11 实机安装验收 | 安装日志、快捷方式、离线启动、存档路径、5 模式回归、源码暴露检查全部真实记录（本机无法完成，需外部环境） |
| Phase 6 | 全量验收：完全断网测试（安装/首启/5 模式/设置存档/重启）、功能回归（58 项 + legacy + 新增 shell 专项）、性能/内存/长时间运行、源码暴露与逆向检查（安装目录、进程、端口、字符串扫描、符号表、Source Map 残留、开发服务器）、存档兼容/升级测试 | 每项真实日志与截图；未实测项列未验证清单 |
| Phase 7 | 最终交付：仅 `NOVA_STRIKE_Mac.dmg`、`NOVA_STRIKE_Windows_Setup.exe`、`使用说明.txt`（若凭据/Windows 环境未到位，不得宣称正式交付） | 文件哈希清单 + 完整修改/测试/源码暴露/已知问题报告 |

---

## 14. 需要项目所有者批准/提供的决策项（当前等待批准，不自行继续）

1. **是否批准 v1 技术路线**：Tauri 2 外壳 + 生产压缩混淆 + 内嵌资源保护；**Rust 不承载 Combat Kernel**（核心逻辑保留 JS，Rust 只做外壳/窗口/协议/完整性），Rust/WASM 迁移作为单独审批的后续 Phase 3？
2. **Apple 签名与公证凭据**：请提供 Developer ID Application 证书（.p12 + 密码）与公证方式（Apple ID + Team ID + app-specific password，或 App Store Connect API Key），否则本机只能出**未签名/未公证**内部测试 DMG（Gatekeeper 会拦截，需右键打开），且必须如实标注未签名未公证。
3. **Windows 构建与实机测试环境**：请提供 Windows 10/11 x64 实机远程/本地使用方式，或批准使用 Windows CI 构建后由你在 Windows 实机验收；否则 Windows 安装包与实机测试无法完成，只能标记未验证。
4. **是否批准移除 CrazyGames SDK/广告代码**：最小改动只删 L9 外链（已验证可离线）；是否允许进一步清理 `cgAdCurtain` 广告层与相关死代码（需额外回归）？
5. **发行版标识**：请确认 Tauri app identifier（如 `com.novastrike.friendedition`）、应用显示名 `NOVA STRIKE`、版本号（如 `1.0.0-friend`）、是否移除所有 `INTERNAL ONLY` 标记与 `r5` 字样。
6. **是否允许构建期联网安装工具链**：Rust/cargo/Tauri CLI/NSIS/WebView2 离线安装器需在第二阶段下载安装（**仅构建期**，最终用户运行时 100% 离线）；当前 `crates.io` 返回 403，需要确认代理/镜像可用。
7. **存档备份策略**：是否仅使用 localStorage（推荐，保持兼容），还是额外在 Tauri 壳层增加 `app_data_dir` JSON 备份/迁移（会引入 JS↔Rust 接口，需单独设计与测试）。

---

## 附录 A：审计原始数据文件

- `file_inventory.json`：候选文件/基线文件哈希、14 个源文件与 4 个构建脚本的字节数与 sha256 前 16 位、14 个内联脚本块起始行/大小/头部、19 个存档键、核心函数行号表、外部资源列表。
- `架构图.svg`：分层架构图（含所有实测行号与耦合计数）。
- 只读验证依据（均为对 r5 文件的真实文本检索/测量，未修改任何文件）：外部 URL 扫描、脚本块大小、函数起止行（花括号配对）、耦合计数、CrazyGames 守卫代码、存档键正则、工具链命令输出。
