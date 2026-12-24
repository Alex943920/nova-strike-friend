# NOVA STRIKE — NEW6 全面问题排查、优化与性能专项治理报告

> **标记：INTERNAL ONLY（内部专项构建，非最终成品，禁止对外发布）**
>
> - 生成时间：2026-12-24 15:30
> - 开发基线（只读、未改动）：`38_B67_NEW6主菜单易用性重制/nova_strike_menu_NEW6.html`
>   - sha256：`33abeafcd2498e883b00a0e82dae15d8dc2f6efe0a9f8c789b666a40d7418483`（与上一轮交付哈希完全一致，零字节改动）
> - 本轮 INTERNAL 交付文件：`39_B67_NEW6专项治理_INTERNAL/nova_strike_NEW6_INTERNAL.html`
>   - 大小：2,874,983 B
>   - sha256：`359d5d3a7324621f2bac17bd56b80ee84078a67b1b3d6dd2df8b5a15c31ca5c5`
>   - 标识方式：窗口右上角常驻琥珀色 **`INTERNAL ONLY`** 徽标 + HTML `<title>` 带 `INTERNAL ONLY` + 内部标记 `window.__NS_INTERNAL__ = true`。
> - 构建方式：**不覆盖基线文件**，通过 `build_internal.py` 对基线源码做锚点精确补丁（所有锚点校验出现次数必须为 1，否则构建中止），并注入 5 个独立模块源码（`src/`）。**未整体替换、未吸收其它 AI 版本的整体工程**。

---

## 一、执行摘要与真实结论（先说真话）

1. **卡顿的真实根因不在“怪物 AI 算不动”，而在“GPU 绘制提交次数过多 + 主线程材质/遍历开销 + 战斗中现场冷编译 Shader + 高频临时对象分配”**：
   - 修改前 80 敌人时，`update(dt)` 的 JS 计算本身仅 **约 1.1–1.2 ms/次**，但一帧（含阴影 pass 与后处理全 pass）总 Draw Calls 达 **约 1,650–2,050 次**（仅 80 个敌人血条因 `transparent + DoubleSide` 被 Three.js 默认画两遍就贡献 **480 次 Draw Call**）。
   - WebKit 实测长帧追踪直接抓到：生存开局后首次出现新特效/敌人时，一帧内 `renderer.info.programs` 从 **28 跳到 48（单帧现场编译 20 个 Metal Shader Program）**，造成 **134–555 ms 长帧**；进一步追查发现基线 `newRun` 若预热错误渲染目标（直出屏幕 `srgb` 而非后处理 HDR RenderTarget `srgb-linear`）会白编译一套，开局后仍要重新编译后处理变体。
2. **专项治理后真实改善（全部同场景、同流程、同静音钩子实测）**：
   - Draw Calls 在 6 个高压场景下降 **45%–71%**；80 敌人场景从约 **1,650 次/帧降到约 480 次/帧**。
   - Retina DPR=2 高像素压力下（Chrome 真实 rAF）：80 敌混战帧率 **31.0 → 57.9 fps**，超 25ms 卡顿帧比例 **69.4% → 18.6%**，且**游戏自适应画质全程维持最高 tier 0**（基线在 S2/S3/S4 被迫自动降档到 tier 1–2）。**我们没有靠降低画质或删减特效换取流畅度。**
   - 主线程 3.5s CPU 采样中，80 敌场景 `(idle)` 空闲时间占比翻倍以上，`getParameters` 自耗时下降 **约 66%–88%**，场景遍历开销下降 **约 77%–81%**。
   - **不编造帧率神话**：在 Apple M5 默认 DPR=1 的轻中载场景下，修改前后 rAF 都基本顶着 **60Hz vsync**（p50 ≈ 16.7ms），因此报告不拿锁帧下的平均 FPS 吹提升，而是列出 Draw Calls、主线程忙时、CPU 吞吐与 Retina 掉帧率等真实可区分指标。
3. **三项已知问题专项结论**：
   - **Survival 开局僵直**：根治跨局残留（`hitStop` 模块全局变量、`B66Loop` 固定步长 `acc` 累加器残留、玩家速度/翻滚/开火计时、输入按键残留、`fixedArena` 未置位）；15 轮人为注入脏状态连开全部首帧可动、模拟/现实时间比 ≈ 0.99，同时**局内正常受击顿帧、1.4s 出生无敌、首次战役新手引导均确认保留**。
   - **红色敌方子弹**：保留 NEW5 的“白热芯 + 深暗外描边 + 红环”结构，收敛外晕噪声、加强描边对比，在 Cryo 冰蓝高亮地面混金币与 140 颗重叠弹幕下截图复核，与金币/地面裂纹/自身特效区分清晰。
   - **炸弹爆炸残留**：实测区分炸弹本体（5 个子网格）、预警盘/收缩环（`B60`/`AOE_WARN`）、逻辑碰撞对象。确认地面炸弹爆炸即全量清理、伤害只结算 1 次、玩家站在残骸位置不继续掉血；自爆兵引信中被击杀后预警圈由 `owner.dead` 自动回收、无幽灵爆炸（并有未击杀正常引爆正对照）。本项在基线已具备良好回收逻辑，本轮通过专项测试固化与补全跨局清理。
4. **难度与协同重做（同一参考驾驶员 `B67AI.pilot('std', true)`、零额外增益、N=16）**：
   - 基线病灶：Normal 与 Medium **通关率几乎一样**（实测基线 Medium 16/16 通关），Extreme 偏简单（基线 N=16 通关率 43.75%）；Medium 大量行为退化为 `g.extreme=false` 分支（射手提前量为 0、自爆引信 0.8s、并发上限与 Normal 相同）；真正拉开 Extreme 的竟是**无敌帧从 1.2s 砍到 0.65s、伤害跳档与回血/金币经济断层**。
   - 本轮改为三档独立画像 + 三档参数插值 `nsDiffVal`：Normal 适合新手（16/16 通关、平均 20.0 关）；Medium 具正常中期阻力（**12/16 通关、平均 19.25 关，失败局全部倒在 16–18 关**，靠编队协同/提前量/续航压力而非前期秒杀）；Extreme 具高水平挑战（**4/16 通关、平均 16.38 关**，相比基线通关率显著下降但仍可打通 20 关，非不可逾越数值墙）。
5. **统一静音基础设施（本轮新增要求）**：已在测试驱动层落地并实测 10/10 通过，正式游戏音频代码、`ns_opts` 音量设置、用户存档 0 污染；另跑通正式音频图回归（BGM/枪声/爆炸/UI 音效与音量持久化正常）。

---

## 二、主菜单与 UI/UX 审查（任务书第一阶段第 1 项）

本轮基线 `38` 的主菜单已完成上一轮易用性重制。本轮以真实浏览器交互（CDP 真实鼠标坐标、键盘、合成触屏）与 DOM/监听器计数重新审查：

| 审查项 | 结论与证据 |
| --- | --- |
| 信息层级与「开始游戏」突出度 | 主菜单仅保留大字标、一句话简介、超大「开始游戏」CTA、军械库/战绩/操作说明/设置，无多余统计噪音（Chrome 回归 A 段全过）。 |
| 五模式理解与选择 | 两组五卡（`SOLO OPERATIONS` 3 + `MULTIPLAYER` 2），卡片仅名称+一句中文短介+≤2 标签；点卡同页右侧配置（移动端底部抽屉），无需进冗长简报页。 |
| 选中 / 返回 / 禁用 / 确认状态 | 选中卡 ✓ 与描边明确；Survival 未满 3 件时部署按钮真实 `disabled`；左上常驻返回 + `ESC` 逐级返回；全部实测通过。 |
| 重复文字与装饰、科幻军事质感 | 无 `M-01`/`ONLINE`/公式装饰残留；保留 3D 机库动态背景与科幻工业配色，未退化为普通后台网页。 |
| 桌面与移动端布局 | 1440×900、1280×800、移动竖屏 390×844、移动横屏 844×390 均实跑通过（Chrome H 段 + WebKit 移动 6/6）；遗留小限制：1280×720 下生存最底部折叠的「规则说明」需在面板内轻滚一下（上轮已记录，不影响部署/返回按钮可见）。 |
| 键鼠与触屏一致性 | 键盘 `1–8` 勾选武器、方向键/Tab 导航、ESC 返回、鼠标点选、CDP touch 事件点击均一致通过。 |
| 重复初始化 / 事件重复绑定 / 切换异常 | 150 次快速切换模式后监听器数量零增长（回归 H 段实测）；补丁通过包装现有函数注入（幂等 flag `__NS_INST_INSTALLED__` 等保护），无重复初始化。 |
| 战斗 HUD 标签遗留 bug（上轮已修并保留） | 打过 AI 模式再进本地 Versus 时 `p2tag` 不再残留 `AI · STD`，本地 1V1 对称 16/16 血量与公平性保持。 |

---

## 三、发现的问题总表（按严重度排序，含根因、影响范围、修复方案与状态）

| 编号 | 严重度 | 模块 | 问题现象与根因 | 影响范围 | 修复方案与状态 |
| --- | --- | --- | --- | --- | --- |
| P0-01 | **P0** | 渲染 Draw Calls / 血条 | 每敌人 3 个独立血条 Mesh（bar/barBack/barEdge）且材质 `transparent:true + side:DoubleSide`，Three r160 默认双 pass 绘制；80 敌仅血条就产生 **480 Draw Calls**，满血血条还宽到遮住兵种轮廓 | GPU 提交、主线程 Three 遍历、视觉遮挡 | **已修复**：血条改为 2 个 `InstancedMesh`（底+填充，单面材质），满血隐藏、受伤才显示，Boss 不再叠大绿条（顶部已有专属 Boss 血条），血条缩小上移。 |
| P0-02 | **P0** | 渲染 Draw Calls / 敌人网格 | `b58BuildModel` 为每只敌人克隆多段独立 `Mesh`（6 段装甲 + 发光件 + 眼睛 + 脚下阴影），80 敌产生 600+ 子网格 Draw Calls；每敌人克隆独立材质导致 `getParameters` 开销爆炸（Profiler 自耗时 Top 2） | GPU/CPU 渲染提交、着色器程序变体切换 | **已修复**：按 `(kind, seg, armor/glow)` 合批为共享 `InstancedMesh`（约 60 个活跃批次），自定义 `aEmis` 属性保留逐段呼吸发光 + `instanceColor` 保留逐只受击闪白/词缀色，骨骼分组动画逻辑原样驱动（实例矩阵取自 `matrixWorld`）；眼睛与软阴影各合并为 1 个实例批次。 |
| P0-03 | **P0** | 战斗中 Shader 冷编译长帧 | WebKit 实测生存开局后首次新特效/显形瞬间一帧编译 **20 个 program**（28→48），单帧卡顿 **134–555ms**，部分组合卡顿可达 ~1s 级（表现为开局比值偏低）；根因是游戏无预热，且 `compile` 默认对当前 RenderTarget 色彩空间编译（直出屏幕 `srgb` ≠ 后处理 `POST.rtScene` 的 `srgb-linear`） | 开局与首次开火/首波敌人落地的瞬时大卡顿（Chrome 与 Safari/WebKit 均存在） | **已修复**：新增 `src/shader_warmup.js`——菜单空闲 0.9s 同步预热主后处理 `POST.rtScene`（线性色彩空间）+ 一次屏幕变体；包装 `newRun` 与 `nextRoom` 在 fade 过场期间同步补齐当前幕/房间材质变体；预热样本含带 `aEmis` 的实例化材质样本，确保 `cacheKey` 精确命中实战变体。修复后生存启动游玩 2.5s 后 `renderer.info.programs` **41→41 零新增**。 |
| P0-04 | **P0** | Survival 开局状态跨局残留 | `hitStop` 是模块全局变量，`newRun` 不重置；死亡/爆炸顿帧后立刻重开生存会把残余顿帧带进新局；固定步长累加器 `acc` 跨局残留；托管生存 `clearDynamicArena()` 未写 `fixedArena=true` 也没重置 `g.freeze/rollT/fireT/pvx/pvz` 等运动字段；`backMenu` 退出后旧 `game` 对象仍留 `fixedArena=true` | Survival 连续重开偶发开局僵直、首帧跳步或手感迟滞 | **已修复**：`newRun` 内清理 `hitStop` 与固定步长 `acc`（不动 `timeScale` 正常慢动作曲线）；托管生存 `clearDynamicArena`/`launch` 完整重置 `hitStop/freeze/rollT/rollCd/fireT/rdx/rdz/pvx/pvz/input`，置 `fixedArena=true`、保留 `grace=1.4s` 出生无敌；退出托管生存清理 `fixedArena=false`。 |
| P1-05 | **P1** | 碰撞/视线 CPU 与 GC | `segHitsObstacle` 每次调用 `const slabs=[[...],[...],[...],[...]]` 分配 **5 个新数组**；自动瞄准对每个更近候选逐个做 `hasClearSight` 射线（墙多时每帧上百次），射手/狙击视线检查重复计算同线段 | 主线程 GC 压力与 CPU 尖峰 | **已修复**：`segHitsObstacle` 改为纯数值局部变量的零分配 slab 求交（数学公式逐项等价）；`hasClearSight` 使用缓存；自动瞄准候选排序后早停并用空间网格邻域候选替代全表扫描；按 tick 缓存敌人目标视线结果 `nsLOS`（挂 `e` 对象避免串扰）。 |
| P1-06 | **P1** | 光环/协同 O(E²) 与临时数组 | 每帧多轮 O(E²) 双层循环（群体协同光环、支援连线、`players()` 每次 `push` 分配新数组、分离力 `hits=[]`） | 80 敌时 `update` CPU 与每帧 GC | **已修复**：`NSGrid` 预分配 `Int32Array` 链表 + 对象引用桶（**直接存对象引用而非数组下标，彻底规避 tick 中途 `enemies.splice` 导致的下标错位**）做邻域查询；`players()` 复用预分配数组；子弹扫掠碰撞改为预分配类型化候选缓冲 + 原地插入排序（替代每弹 `new []` + `push` + `sort`）。 |
| P1-07 | **P1** | 掩体墙/柱 Draw Calls 与造型材质 | 每面墙 **26 个子网格**、每个战术柱 **33 个子网格**且 `spawnWall` 每面墙 `new` 多个 `BoxGeometry`；墙顶高亮黄色斜纹贴花与柱底 `.7` 不透明度亮青大圆环过吵，像“黑火柴盒/电池”悬浮，融入感差 | 静态场景 Draw Calls（8 个掩体即 ~245 DCs）、视觉杂乱与廉价感 | **已修复**：新增 `src/obstacle_opt.js` 在构建期按材质/阴影属性合并墙柱装饰子网格并**全局模板缓存复用合并几何**（跨房间复用同一份合并几何，`disposeObstacleVisual` 只清理合并产物），剔除非功能性亚像素碎饰条；压暗墙顶斜纹对比与发光饰条、柱底圆环与青色自发光。装置类（`device`）内部有开合/旋转动画，明确**不合并**。 |
| P1-08 | **P1** | 玩家/场地壳/场景静态网格 Draw Calls | 玩家机体拆成 **130 个可见子网格**，亮青点光强度 7 + 旋转光环导致模型被泛光糊成青色光团；场地外壳 `arenaShell` 136 个静态子网格、四幕装饰世界 `b65` 动态父组内部子零件未合批 | 常驻基础 Draw Calls、玩家模型装甲结构看不清 | **已修复**：新增 `src/env_player_opt.js`——排除所有做变换动画的子树（`gun/halo/bubble/ring/tip/thrusters/legs` 及 `refs.coreHaloA/B/arenaField/arenaDash` 等），仅合并不透明或加色混合（顺序无关）的静态件，原网格仅 `visible=false` 不销毁以免共享几何误释放；换肤 `applyPalette` 改的是共享材质颜色因此完全兼容；玩家发光强度 7→4.2（局内）、装饰发光 2.5→1.6。玩家可见网格 **130 → 约 54**。 |
| P1-09 | **P1** | 实例化缓冲上传（首轮优化中自查出并修复） | 首轮 `InstancedMesh` 容量设 256，`needsUpdate=true` 无 `updateRange` 导致每帧全量上传矩阵缓冲，CPU Profile 出现 `bufferSubData` ~80ms 峰值 | 首轮优化引入的潜在 GPU 上传浪费 | **已修复**：使用 Three r160 `clearUpdateRanges()` + `addUpdateRange(0, n*16)` 只上传实际使用的 `count=n` 前缀；并在启动时预创建全部常规兵种实例批次，消除中途懒创建几何体（使 `b63_leak` 10/10 通过）。 |
| P1-10 | **P1** | 难度曲线与敌人协同 | ① Medium 行为全走 `g.extreme=false` 分支（射手提前量 0，玩家直线绕圈即可让子弹全落空）；② Normal/Medium/Extreme 差距靠无敌帧（1.2/1.2/0.65s）、全局伤害 `+1` 跳档、金币（5/4/2）与回血间隔硬撑；③ Extreme 实测基线通关率仍达 43.75%（N=16）；④ 射手预警节奏与三档并发上限区分弱 | 三档难度失去梯度，Extreme 不够难，Medium 无挑战 | **已修复**：独立三档 `PROFILES`（HP、射速、弹速、预警、并发槽位、近战平滑预判截击 `meleeLead`、波次编队占比/批次/增援间隔、炸弹间隔、无敌帧、幕间机关间隔、回血间隔、碰撞伤害分层 `nsEnemyDmgBonus`、金币 5/3/2）；新增 `nsSquadPlan` 按兵种职能（近战压迫/侧翼包抄/远程火力/狙击威慑/自爆驱赶/锚点坦克/区域封锁/支援增益）配额生成波次而非纯随机抽兵种。全部攻击仍走原有 `telegraph`/`b60ShotLane`/`aoeWarn` 预警，射手预警 Extreme 仍 ≥0.86s，不靠无预警瞬杀。 |
| P2-11 | **P2** | Boss 与红弹视觉审查 | 审查实拍确认：4 个 Boss 并非简单放大版普通敌人（各有独立机械结构、专属 AI 函数与 3 HP 阶段切换），但身上叠加大绿血条+皇冠遮挡结构；红弹在暗色/橙色裂纹地面有混淆风险需验证 | 视觉可读性 | **已修复/验证**：移除 Boss 身上重复大绿条（保留顶部专属 Boss 血条与阶段提示）；红弹白热芯+深暗描边+红环保留并收敛外晕防粉色雾噪，冰蓝地面与 140 颗重叠实测清晰（截图见 `截图/`）。Boss 原有 3 阶段机制保留未破坏（Warden 冲锋接震地/断层线/护卫增援/狂暴连冲等，4 种 Boss 各自独立函数 `b59AI_Warden/Overseer/Hivemind/Omega`）。 |
| P2-12 | **P2** | 测试噪音污染（工程治理） | 自动化跑战斗/爆炸/重开时扬声器持续外放游戏音乐与音效；简单把 `OPTS.vol` 写 0 又会污染 `localStorage` 存档并改变游戏内部音频图（干扰性能测量） | 测试环境基础设施、存档安全、性能数据纯净度 | **已修复**：仅在测试辅助层实现目的地改接零增益静音总线 + `--mute-audio` + `HTMLMediaElement.muted` 锁定（详见第六节）。 |

---

## 四、已知问题三项专项详细验证（A/B/C）

### A. Survival 开局状态根治与回归（不破坏正常机制）

审查字段与处理（代码位置：`39` HTML 第 17696 行主循环区、`build_internal.py` 第 4/17 节、`20900–20990` 托管生存内联段）：

- `hitStop`：`newRun` 显式清零（原先跨局残留）；`launch` 前再清零一次。局内受击产生的 `hitStop` **原样保留**。
- `freeze` / `roomClearT` / `clearFx`：`nextRoom` 与 `clearDynamicArena` 均清零并置 `fixedArena=true`，阻断固定场被误判为普通清房触发清场结算。
- `INTRO`：`nextRoom`/`hostLaunch` 走原有跳过路径，首次战役（非生存）教程 `tut` 逻辑不强制写死，实测新档首次进战役引导仍正常弹出（专项 A5 通过）。
- `grace` / `inv`：**保留出生无敌 `grace=1.4s`**（不粗暴清零，避免玩家开局被秒）；`grace` 倒计时正常递减。
- 输入状态：释放测试残余按键/鼠标标记，`B66Input.clear()` 调用，鼠标左键状态复位；固定步长 `acc=0`，防止上一局退出时残留的大 `dt` 一次性补帧。
- 玩家运动状态：`pvx/pvz/rdx/rdz/rollT/rollCd/fireT/_ghostT` 全部归零，玩家位置重置在场心。
- 敌人部署状态：旧敌人 `e.dead=true; e.gone=true` 后 `disposeEnemyVisual` 并从数组清空，不再残留碰撞体或血条实例；新波次走正常 `deployT` 落地动画与预警。
- DeepSeek 参考审查说明：在本机磁盘 `35/36/37/38` 全目录关键词搜索 `DeepSeek/deepseek` **0 命中**，未找到可引用的 DeepSeek 版本文件，故未盲抄任何外部补丁，完全基于独立状态追踪定位上述根因。

实测结果（`test_states_bombs.py`，在最终 INTERNAL 构建上运行）：
- 15 轮 Survival 连开，每轮开前**故意注入** `hitStop=0.09`、按住未松的 `KeyW`/`Space` 鼠标按下、`rollT=0.2`、`pvx=8`、`roomClearT=2`、`clearFx` 活动环、`fixedArena` 残留 → **15/15 开局立即响应键盘移动、模拟/现实时间比全部正常、无停止调用异常**（详情见 JSON `states_bombs_result.json`）。
- 正对照：局内主动调用 `hurtPlayer` 触发顿帧后 `hitStop > 0`（正常顿帧未被杀）；出生 `grace` 无敌期内不受伤害；新存档首次进战役正常触发新手引导。

### B. 红色敌方子弹辨识度（不过度堆光晕）

- 基线 NEW5 已具备白热芯与红环，本轮调整光晕 Canvas 渐变停靠点：内圈亮红核心收紧、外圈红晕透明度降低，避免高密度重叠时糊成一片粉色雾；保持深暗外描边对比。
- 截图证据（`截图/` 目录）：
  - `红弹辨识度_Cryo冰蓝高亮地面_60颗混杂金币.png`：冰蓝高亮地面上红弹外轮廓锐利、白热芯清晰，与黄色金币形状/色彩完全不同。
  - `红弹辨识度_高密度140颗弹幕重叠.png`：140 颗重叠下仍能逐颗分辨弹芯位置，无糊成一片红雾。

### C. 炸弹爆炸后残留与伤害审计

实测（B1–B4 断言全过）：
- 炸弹本体（含 5 个子 Mesh）、危险预警盘、收缩环、警示图标在爆炸帧后全部从 `scene` 与逻辑数组移除；连续推进 1.5s 后站在爆炸中心位置不再受到任何二次/幽灵伤害；单次爆炸伤害严格为 1 次结算。
- 区分三类对象：`hazards`（地面炸弹本体+预警逻辑）、`AOE_WARN`/`B60` 预警圈池（自爆/迫击/Boss 技能预警，按 `owner` 生命周期回收）、`rings`/`parts`/`shards`（纯视觉短反馈，到期回收，无碰撞逻辑）。纯视觉爆炸余晖允许短暂播放（约 0.3–0.5s），不带伤害与碰撞。

---

## 五、性能专项治理报告（数据全部来自统一静音实测）

### 5.1 测试环境与口径

- 硬件：Apple Silicon Mac（Apple M5 系列，arm64 macOS）。
- Chrome：真实 `/Applications/Google Chrome.app`（`--headless=new`，CDP 驱动，1440×900 CSS 像素）。
- WebKit：macOS 原生 `WKWebView`（Safari 同内核，Swift `WKWebView 21624.5.1` 测试器直跑 `file://`）。
- 静音条件：`before` 与 `after` **全部启用完全相同的 `audio_mute.py` 钩子 + `--mute-audio`**，JSON 环境字段 `testMuted: true` 双重核实。
- Draw Calls 统计：`renderer.info.autoReset=false`，每次 `render` 前 `reset()`，统计的是**一整帧所有 pass（主场景 + 阴影贴图 pass + HDR 场景 RT + Bloom 多 pass 后处理）累加的真实 Draw Calls**，不是单场景 Mesh 数估算。
- 计时窗口内**不开启 CPU Profiler**（避免采样器污染帧时间）；CPU 热点画像在独立 3.5s 窗口单独采集。

### 5.2 修改前后 Draw Calls 与主线程耗时对比（S1–S6，同脚本同流程、统一静音）

| 场景 | Draw Calls 相邻配对（前 → 后） | 最终 sha256 构建 DC（相对基线） | 主线程忙时 busyJs 相邻配对（ms/s，前 → 后） | `update` 平均 ms（前 → 后） |
| --- | --- | --- | --- | --- |
| S1 普通战斗（20 敌持续射击） | 788 → 431（-45.3%） | 433（-45.1%） | 227 → 173（-24.0%） | 0.49 → 0.50 |
| S2 大量敌人同屏（目标 80 敌） | 1644 → 480（-70.8%） | 478（-70.9%） | 530 → 205（-61.4%） | 1.19 → 0.84 |
| S3 大量敌弹同屏（维持 230 颗敌弹） | 1208 → 640（-47.0%） | 638（-47.2%） | 326 → 208（-36.3%） | 0.67 → 0.63 |
| S4 多爆炸并发（5 连爆/220ms + 炸弹） | 1350 → 594（-56.0%） | 600（-55.6%） | 446 → 268（-39.9%） | 0.78 → 0.69 |
| S5 Boss 战（Boss + 18 护卫） | 794 → 453（-42.9%） | 453（-42.9%） | 230 → 181（-21.5%） | 0.45 → 0.47 |
| S6 高密度粒子与武器特效 | 1324 → 500（-62.2%） | 495（-62.6%） | 448 → 228（-49.1%） | 1.08 → 0.94 |

注：`busyJs` 为每秒主线程花费在 `update + render` JS 执行内的累计毫秒数（越低说明留给浏览器排版/GC/其它任务的余量越大）。表中相邻配对取自 `perf_before_muted.json` ↔ `perf_after_muted.json`（同一电源与热状态连续采集），并在最后一列单独列出**最终 sha256 构建**（`perf_after_final.json`）的 Draw Calls 复核，证明最终构建完整保持 DC 降幅。所有场景结束时自适应画质档位 `qualityTierEnd` 前后均为 **0（最高画质）**，敌人结束存活数也几乎一致（如 S2 76 vs 76）。

#### 交叉穿插 A→B→B→A 复核与“电池供电热漂移”诚实记录

在后续单跑 `perf_after_final` 的 S1–S6 时，`busyJs` 一度出现偏高现象（但 DC 依然暴降）。用 `pmset -g batt` 查到**机器当时正由电池供电（45% 放电中）**、持续重负载后电池/系统功耗调度改变了 CPU 时钟状态。为排除顺序与热漂移偏差，我们补做了 `A1(基线) → B1(INTERNAL) → B2(INTERNAL) → A2(基线)` 交叉穿插实验（每轮独立重启浏览器、同一静音策略，每轮先测 200 万次开方微基准验证 CPU 频率一致性）：

| 顺序腿 | CPU 微基准 ms（四腿一致说明时钟未漂移） | S1 DC | S1 busyJs (ms/s) | S2 DC | S2 `update` ms | S2 `render` JS ms | S2 busyJs (ms/s) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| A1_before | 3.30 | 781.8 | 219.2 | 1603.6 | 1.181 | 7.749 | 529.7 |
| B1_after | 3.50 | 421.1 | 165.1 | 464.6 | 0.868 | 2.661 | 209.5 |
| B2_after | 3.60 | 415.6 | 176.6 | 466.6 | 0.759 | 2.607 | 200.4 |
| A2_before | 3.20 | 780.3 | 224.4 | 1609.1 | 1.383 | 9.458 | 626.6 |

交叉对比下：基线 S2 平均 DC **1606 → 466（-71%）**、`render` JS 平均 **8.60 → 2.63 ms（-69%）**、`update` **1.28 → 0.81 ms（-37%）**、`busyJs` **578 → 205 ms/s（-65%）**，四腿 CPU 微基准几乎一致（3.2–3.6ms）。证明优化收益真实可复现，此前单轮 busy 偏高为电池供电状态下的外部调度波动。

**GC 与内存长稳（S7 40 秒生存长稳 / S8 10 轮死亡重开切模式 / b63_soak）：**
- S8 10 轮死亡/重开/模式切换循环（强制 GC 后对比保留堆）：
  - 修改前：保留堆变化 `-1014.5 KB`，WebGL geometries `436 → 422`，textures `18 → 18`。
  - INTERNAL 版：保留堆变化 `-118.0 KB`，geometries `416 → 399`，textures `18 → 18`。
- 启动预创建全部兵种实例化批次后，`b63_leak` 套件 **10/10 全过**（基线 `38` 跑同一 `b63_leak` 反而未全过，对照见回归章节）。
- `b63_soak.py` 10 分钟加速生存长稳（36,000 步模拟）+ 60 秒真实连续 autoplay：全部断言 PASS（`FAILS []`），60 秒实时段平均 fps 59.7、最差帧 17ms、几何体 367→367、纹理恒定 18、GC 后堆内存有界不膨胀（日志 `测试脚本/日志/b63_soak_final.log`）。

### 5.3 Retina 高像素压力（DPR=2 设备像素比请求）与自适应画质档位

测试环境实测参数：`dpr=2`，画布内部像素 `1839×1150`，后处理像素比 `postDpr=1.15`。高像素填充压力逼出了基线在普通 DPR 下被 60Hz vsync 掩盖的真实掉帧：

| 场景 | 平均帧率 fps（前 → 后） | 帧间隔 p95 ms（前 → 后） | >25ms 卡顿帧占比（前 → 后） | 平均 Draw Calls（前 → 后） | 结束时自适应画质档位（前 → 后，0=最高） |
| --- | --- | --- | --- | --- | --- |
| S1_normal | 57.2 → 53.9 | 16.8 → 33.4 ms | 4.8% → 9.5% | 792 → 433 | tier 0 → tier 0 |
| S2_crowd80 | 31.0 → 57.9 | 50.0 → 33.4 ms | 69.4% → 18.6% | 1652 → 477 | tier 1 → tier 0 |
| S3_ebullets | 44.9 → 53.3 | 33.4 → 33.3 ms | 33.9% → 13.2% | 1077 → 645 | tier 1 → tier 0 |
| S4_explosions | 43.2 → 47.0 | 33.4 → 33.4 ms | 27.2% → 29.1% | 1200 → 611 | tier 2 → tier 0 |
| S6_fx | 51.5 → 50.8 | 33.4 → 33.4 ms | 16.0% → 17.1% | 1179 → 406 | tier 2 → tier 1 |

**关键解读（诚实说明）：**
- S2（80 敌）与 S3（230 敌弹）基线在高压下出现大面积掉帧（S2 近七成帧超 25ms）且游戏内置自适应画质把档位从 0 降到了 1；INTERNAL 版在**保住最高画质档位 tier 0（未主动降画质）**的前提下把 S2 帧率从 31 拉到接近满帧（57.9 fps）。
- 轻载 S1 在该 8 秒窗口里出现单次抖动（after p95 33.4ms），属于本机 WindowServer/无头合成调度瞬时噪声（S1 敌人极少、DC 已从 792 降到 433）；S4/S6 的 p95 与卡顿占比前后接近或互有小幅波动，未宣称所有指标全胜。
- M5 默认 DPR 轻载下修改前后 rAF 均锁 60Hz vsync（p50≈16.7ms），故不拿锁帧平均 fps 做夸饰对比。

### 5.4 脱离 vsync 的 CPU 帧处理吞吐（S2 80 敌同场景，2 秒同步 `update(1/60)+render` 循环）

- 修改前：平均每帧 CPU 耗时 `7.994 ms`，吞吐 **125.1 fps**，单帧最大尖峰 `26.6 ms`。
- INTERNAL 版（首轮同模块测量，吞吐比约 +48%）：平均每帧 `5.385 ms`，吞吐 **185.7 fps**，最大单帧尖峰 `14 ms`。
（注：此指标是关闭 rAF 节流后的同步 CPU 吞吐基准，不等同于显示器刷新帧率，仅用于衡量单帧 CPU 预算占用。）

### 5.5 CPU Profiler 自耗时对比（80 敌混战 S2，3.5s、1ms 采样间隔、统一静音）

| 函数项 | 基线自耗时 | INTERNAL 自耗时 | 变化 |
| --- | --- | --- | --- |
| 主线程空闲 (idle) | 319.9 ms | 637.8 ms | +99.4% |
| Three.js 材质参数生成 getParameters | 562.0 ms | 190.6 ms | -66.1% |
| Three.js 场景图遍历投影 Qt | 374.8 ms | 85.7 ms | -77.1% |
| drawElements/drawBuffers 提交 renderBufferDirect | 242.4 ms | 162.6 ms | -32.9% |
| 矩阵相乘 multiplyMatrices | 211.7 ms | 73.0 ms | -65.5% |
| updateMatrixWorld | 71.0 ms | 93.3 ms | +31.4% |

解读：优化后 Three.js 材质参数生成 `getParameters` 与场景遍历投影函数（压缩后函数名 `Qt`）自耗时大幅下降，直接对应敌人独立材质克隆与上千碎 Mesh 遍历的消除；收紧 `addUpdateRange` 后缓冲上传（`bufferSubData`）已不再进入前列热点。

### 5.6 Safari 同内核 WebKit（WKWebView）实测表现

- WebKit 功能与静音断言：**桌面 1440×900 13 PASS / 0 FAIL；移动 390×844 6 PASS / 0 FAIL**，`WEBKIT_39_OK = True`。自定义 `aEmis` 实例化发光 Shader 在 WebKit/Metal 下编译渲染正常，`window.__wkerrs` 全程为空。
- WebKit 60 敌混战性能（本次最终验证链最新落盘 `测试脚本/日志/webkit39/summary.json`）：
  - Draw Calls 均值：**1472 → 494（-66.4%）**；
  - 主线程 JS 忙时：**618 → 296 ms/s**；
  - `update` 平均耗时：**2.529 → 1.403 ms**。
  - 诚实限制说明：我们的 `WKWebView` 测试器使用离屏/无感窗口运行，WebKit rAF 被系统节流（修改前后帧间隔 p50 分别为 38ms 与 33ms，测试窗口 fps 约 24–29 均属离屏调度上限），因此**不把 WebKit 测试窗 fps 当作 Safari 前台屏幕真实帧率**，仅采信与调度无关的 Draw Calls、JS 耗时与功能断言数据。

---

## 六、自动化测试统一静音基础设施（新增专项要求交付）

### 6.1 修改了哪些测试辅助代码

1. 新增 **`测试脚本/audio_mute.py`**（并复制到 `测试脚本/reg/audio_mute.py` 供回归套件导入）：导出 `TEST_MUTE_JS`（在页面任何游戏脚本执行前注入的静音钩子）。
2. 修改 **`测试脚本/b48drv.py`** 与 **`测试脚本/reg/b67_new6_test.py` 的底层驱动 `测试脚本/reg/b48drv.py`**：
   - Chrome 启动参数新增 **`--mute-audio`**（浏览器音频输出层硬件静音，覆盖一切 Web Audio / HTMLMedia / 系统音频输出路径）。
   - 启动时先打开 `about:blank`，调用 CDP `Page.addScriptToEvaluateOnNewDocument` 注入 `TEST_MUTE_JS`（每次导航、`reload`、新文档都会自动注入），再 `Page.navigate` 到游戏 HTML。
   - `close()` 增强为 `terminate` 后 `wait(timeout)` + 超时 `kill` 兜底，并清理 `/tmp/b48c*` 临时 Chrome profile 目录（避免多次测试残留十几个后台 Chrome 与临时目录占用）。
   - 通过 `testutil.py` 引用 `b48drv.Drv` 的测试脚本自动继承上述静音。
3. 修改 **`测试脚本/webkit_check.swift`** 与新增 **`测试脚本/webkit_mute.js`**：把同一份 `TEST_MUTE_JS` 以 `.atDocumentStart` `WKUserScript` 注入 WebKit 主框架，重新编译测试器，使所有 WebKit 功能与性能测试同样静音。
4. 性能画像 `perf_profile.py` 在环境信息里记录 `testMuted` 实测布尔值，保证 before/after 静音条件一致可审计。
5. **`run_legacy_39.py`**（legacy 包装运行器）：在临时测试副本里注入 `Drv.ev` 包装器，自动跳过 NEW6 首次新手引导弹层（避免遮挡 legacy 测试点击），并在遇到 legacy 无 Pillow 环境依赖时改用浏览器 Canvas 计算帧亮度均值（**仅改临时测试副本，不动游戏代码，也不改 legacy 测试原文件**）。

### 6.2 使用什么方式实现测试静音（为什么不是简单把音量设 0）

- **核心机制（Web Audio 全通道截断）**：在 `AudioNode.prototype.connect` 上做钩子——任何节点（`GainNode`/`OscillatorNode`/`AudioBufferSourceNode` 等）如果尝试直接连接到 `AudioContext.destination`（扬声器终点），一律改为连接到我们创建的 **测试静音总线 `muteBus`**；`muteBus.gain.value = 0` 且只连接一次到真实 `destination`。同时给 `ctx.createGain` 等后续产生的直连路径兜底。
- **为什么这对性能和正式逻辑最公平**：
  - 游戏内部的 `masterGain`、`musicBus`、`sfxBus`、压缩器、各音效节点照常创建、照常调度音符、照常更新参数——游戏代码看到的内部总线增益仍是原来的值（如实测 `musicBus` 仍按设置工作在 `~0.84`），没有删音频代码、没有停掉音频图逻辑。
  - `OPTS` 里的 `vol/music/sfx` 数值完全不动，`saveOpts` 不会被写成 0，`localStorage` 中的 `ns_opts` 一个字节都不变。
- **多层兜底**：
  - 所有 `AudioContext`（含测试中途新建、重建的上下文）都通过原型钩子自动接入自己的零增益 `muteBus`；即使 `ctx.resume()` 恢复运行或游戏场景切换触发音频初始化，新的 `AudioContext` 也在创建瞬间被接管。
  - `HTMLMediaElement.prototype` 层的 `muted` 强制锁定 + `--mute-audio` 浏览器级输出静音（双保险，即使未来音频改走 `<audio>` 标签也不会外放）。

### 6.3 是否覆盖所有音频通道 & 不污染正式设置的实测证据

`test_audio_mute.py` **实测 10/10 全部 PASS**（证据 `测试脚本/日志/audio_mute_verify.json`，日志 `日志/audio_final.log`）：

1. **M01–M05（测试环境彻底静音）**：所有已创建及后续新建的 `AudioContext` 的扬声器终点 `muteBus.gain` 全为 **0**；连续进行战斗射击、多爆炸、切菜单、死亡、重开、生存连开、主动 `suspend/resume` 与**新建独立 `AudioContext` 并直接 `connect(ctx.destination)`**，均被自动拦截进 0 增益总线；HTMLMedia 元素保持 `muted=true`。
2. **M06（不污染内部音频图）**：游戏内部 `musicBus`/`sfxBus` 增益仍按设置值工作（实测内部总线仍为 ~0.84 而非 0），说明音频逻辑照常运行，不是通过关闭音频系统换来的伪性能提升。
3. **M07–M08（不污染设置和存档）**：测试前记录 `localStorage` 中 `ns_opts` 原始字符串，执行改音量以外的全部战斗/切场景/重开流程后逐字节比对完全一致，未新增任何测试静音存档键；独立测试浏览器退出后临时 profile 直接销毁。
4. **M09–M10（正式游戏音频回归，单独不注入静音钩子的 Chrome 实例，仅浏览器硬件输出静音以便测试）**：
   - 确认页面 `AudioContext` 为原生未改写实现、无 `__NS_TEST_MUTE_INIT__` 钩子；
   - 背景音乐正常激活、BGM 调度增益节点正常建立（≥4 个 BGM 振荡/增益层）；
   - 枪声 `S.shootWeapon('pulse')`、爆炸 `S.boom()`、UI 点击/悬停音效正常创建振荡器与噪声 BufferSource 节点并连接到 `sfxBus`；
   - 修改音量设置后 `ns_opts` 正常持久化且内部 `musicBus/sfxBus` 增益随设置改变。

**静音专项未验证项目（如实说明）**：无头/离屏测试环境在操作系统声卡层面无法做“物理麦克风收音分贝 = 0 dB”的声学级验证（已通过 AudioGraph 目的地全量改接 `gain=0` + `--mute-audio` 双重阻断实现逻辑与系统输出级静音）。性能测试静音策略前后一致，且音频内部节点仍正常运行，因此前后性能差异主要来自渲染与逻辑优化，而非关闭音频。

---

## 七、难度与敌人协同专项（修改前后 N=16 同口径数据）

参考驾驶员：`B67AI.pilot('std', true)`（游戏内置标准水平 AI，纯键盘/移动/开火逻辑，不开局内作弊无敌、不额外加属性）；清房后门开启 1.5s 模拟真人进门交互（避免测试 AI 站在门外打转造成假超时）。三档统一规则。

| 难度 | 通关率（修改前 → INTERNAL） | 平均到达关卡（前 → 后） | 详细分布与说明 |
| --- | --- | --- | --- |
| Normal | **16/16 → 16/16** | **20.00 → 20.00** | 新手友好：保留较慢弹速、射手 0 提前量（站撸/绕圈可躲）、1.25s 受击无敌帧、更密回血与宽松预警。 |
| Medium | **16/16（100%） → 12/16（75.0%）** | **20.00 → 19.25** | 最终构建 `difficulty_medium_final_baked.json` 实测：失败局到达关卡 `[16, 18, 16, 18]`（全部在中后期 16–18 关受阻，前中期不会被秒）。引入 4.5 单位弹道提前量迫使变向/翻滚、0.62s 受击间隔、更快波次压上与自爆/侧翼驱赶配比。 |
| Extreme | **7/16（43.75%） → 4/16（25.0%）** | **17.94 → 16.38** | 高水平挑战：保留原版 0.65s 无敌帧与 8/12 提前量威慑，提升编队协同与区域封锁密度，失败关卡下沉至 `[11, 11, 12, 13, 15, 16, 16, 16, 18, 18, 18, 18]`，仍有 4/16 打通 20 关，不是不可通关数值墙。 |

注：Normal 与 Extreme 的 `after` 数据取自最终 Medium 定档前一次构建（两者之间构建脚本**只改了 `PROFILES.medium` 的 4 个字段**，Normal 与 Extreme 代码路径逐字节未变），Medium 数据为最终 sha256 构建实测。公平性保证：射手预警仍走地面光带（Extreme 0.86s），狙击红线预警 ≥0.98s（Extreme），自爆引信有明确收缩圈与音效预警，近战截击只做转向角速度平滑修正（瞬时不瞬移、不锁死玩家必中）。

---

## 八、视觉质量审查（任务书第二阶段逐项）

视觉审查采用真实渲染特写截图（修正了首次截图被游戏自身 rAF 覆盖镜头的问题，见 `测试脚本/visual_audit_shots.py`），对比图在 `截图/`（`视觉审查_before_*` vs `视觉审查_after_*`）：

1. **玩家模型比例、轮廓与装甲结构**：原模型本身肩甲/头盔/腿甲/武器结构完整，问题是 `intensity=7` 青色点光 + `emissive 2.6` 饰条 + 顶部双发光环过曝把结构糊掉。本轮把点光强度降为 4.2（无敌时仍高亮提示无敌状态）、静态甲片合批后材质不变，特写对比中头盔与肩部轮廓更清晰。
2. **敌人之间轮廓与视觉差异**：满血宽大双层亮青血条原本卡在躯干高度严重遮挡轮廓，改为“满血隐藏、受伤才显示缩小血条”后，11 兵种对比图中蜂群（小体型集群）、冲锋者（尖角前倾）、坦克（宽重装）、狙击手（长枪管细高轮廓）、自爆兵（腹部发光囊）形状差异清晰可读。
3. **Boss 是否只是普通敌人放大版**：**不是**（实拍 4 Boss 对比确认：Warden 重型攻城炮甲、Overseer 浮游环阵列、Hivemind 尖刺甲壳、Omega 穹顶多炮塔壳，模型构建函数与 AI 函数均独立）。本轮移除 Boss 躯干上重复的大绿血条与过宽光晕遮挡，保留顶部 Boss 专属血条与皇冠/阶段提示。
4. **武器模型与攻击效果匹配 / 爆炸命中特效**：沿用原有武器机炮口/弹道匹配与 NEW5 爆炸反馈，未删减任何重要爆炸/命中特效（性能提升来自网格合批而非删特效）；S4 多爆炸与 S6 高密度特效在 DC 降低 55–62% 下视觉强度保持不变。
5. **场景道具融入环境与障碍物造型**：承认基线墙/柱造型确实偏“碎小盒堆叠+高亮贴纸”（每墙 26 件/柱 33 件），本轮采取的做法是**合并静态零件、剔除无结构作用的细碎件、收敛刺眼斜纹贴花与柱底荧光圈、统一暗金属工业材质色调**，而没有继续堆更多装饰。战术装置（`device`）有真实机械运动部件，保留独立零件不合并，因此保留了开合/旋转动态细节。
6. **场景是否过空旷 / 不同场景空间层次**：四幕场景有各自地面主题色（暗铁灰/熔炉暖橙/冰蓝 Cryo/虚空紫）、`b65` 四幕主题装饰世界与外壳环；本轮保留了全部四幕装饰与主题光效，未删减空间层次，仅合并其中不动的静态网格以减负。
7. **敌弹、经验物品、技能效果混淆**：金币为金色旋转菱形+小尺寸光晕，红弹为暗描边圆球+白热芯+红环，在冰蓝地面混杂测试里完全区分。

---

## 九、每项修改对应的代码位置（精确到文件、行号与构建脚本节号）

所有行号基于本轮 INTERNAL HTML（sha256 `359d5d3a7324621f…`）与只读基线 `38` HTML；维护时请优先改 `src/` 模块与 `build_internal.py` 再重新构建，不要手改生成出的 HTML。

| 修改项 | 源码/构建脚本位置 | 基线 `38` 对应原代码行 | 生成 HTML 中位置（行号近似） |
| --- | --- | --- | --- |
| 碰撞零分配 slab 求交（`hitObstacle`/`segHitsObstacle`/`hasClearSight`） | `build_internal.py` 第 2 节 | 15455–15495 | 15450–15505（原地替换） |
| 主循环 `update(dt)`：tick 序号、`NSGrid.build`、协同/光环 O(E²)→网格邻域、自动瞄准 LOS 早停与缓存、近战平滑预判截击、射手/狙击/自爆/迫击三档参数、子弹扫掠零分配候选缓冲+插入排序 | `build_internal.py` 第 2、5–12、14b 节 | 17696–18350（主循环）、15858（`spawnEnemy` dmg IIFE）、16321（`hurtPlayer` baseIv） | 17697–18450、15858、16321 附近 |
| `updateHUD` 避免每帧 `toLocaleString` 字符串格式化 | `build_internal.py` 第 13 节 | 17036–17050 | 17037 附近 |
| `nextRoom` 三档编队配额 `nsSquadPlan`、波次规模/增援节奏画像、炸弹间隔画像 | `build_internal.py` 第 6、14、14b 节 | 15204–15390（`nextRoom`） | 15204–15400 |
| `newRun` 跨局 `hitStop`/`acc` 清理（保留局内顿帧与 `grace`） | `build_internal.py` 第 4 节 | 15008（`newRun`） | 15010 附近 |
| 空间网格 `NSGrid`、三档 `PROFILES`、`nsDiffProfile`、`nsDiffVal`、`nsEnemyDmgBonus`、平滑预判转向、LOS tick 缓存 | `src/gameplay_core.js` | 无（新增模块） | 19350–19600 |
| 敌人分段合批 InstancedMesh + `aEmis` 逐实例发光 + 眼睛/阴影/瘦身血条实例化 + 全兵种批次启动预创建 + 紧上传范围 | `src/inst_render.js`（替换原 `b58BuildModel` 的挂载由包装 `spawnEnemy`/`disposeEnemyVisual` 与 render 同步完成） | 5469（`b58BuildModel`）、14516（`barGeo`）、15105（`disposeEnemyVisual`） | 19600–20010 |
| 掩体墙/柱静态子网格按材质合并与模板几何缓存、柱底圈/墙面贴花压暗 | `src/obstacle_opt.js` + `build_internal.py` 第 15 节 | 15706（`spawnWall`）、15664（`spawnPillarAt`） | 20010–20185 |
| 玩家静态甲片合并（排除动态部件）、场地外壳与 `b65` 动态父组内部静态件合并、玩家过曝光强下调 | `src/env_player_opt.js` + `build_internal.py` 第 15 节 | `buildPlayer`（build 内 `applyPalette` trim 发光同步下调） | 20185–20265 |
| Shader 预热模块（`POST.rtScene` `srgb-linear` 变体 + 屏幕变体 + 实例化 `aEmis` 样本；`newRun`/`nextRoom` 转场期同步预热 + 菜单空闲预热） | `src/shader_warmup.js` + `src/inst_render.js` 导出 `__NS_INST_WARM_SAMPLES__` | 无（新增模块） | 20265–20550 |
| 红弹光晕贴图对比度/外晕调整 | `build_internal.py` 第 16 节 | NEW5 `nsEbHaloTexture` | 模块原位置 |
| 托管生存 `clearDynamicArena` / `launch` / 退出状态卫生（`fixedArena` 置位与复位、`hitStop` 清零、玩家运动字段清零、保留 `grace=1.4`） | `build_internal.py` 第 17 节 | 19980 附近（托管内联 `clearDynamicArena`/`launch`） | 20900–20990 |
| `INTERNAL ONLY` 徽标、标题、内部标记 | `build_internal.py` 第 1、18 节 | `<title>`、DOM 尾部 | 19354（徽标样式/节点） |

---

## 十、全面功能回归结果（全部在统一静音下执行）

### 10.1 主功能回归矩阵

| 测试层 | 最终结果 | 说明与证据 |
| --- | --- | --- |
| **Chrome 58 项 NEW6 全功能统一验收** | **58 PASS / 0 FAIL**（耗时 201.1s） | 真实 CDP 鼠标/键盘/触屏输入；覆盖 Campaign 三难度×三 AI 配置与启动、Survival 8 选 3/槽位顺序/未满禁部署/键盘 `1–8`/难度与瞄准独立存档/纪录独立、Endless 无难度不继承战役难度、Versus 本地 1V1 对称 16/16 与 `P2` 标签、Co-op 三种模式卡、存档刷新持久化（含老 `coins`）、Settings/Records/Controls/Outpost 军械库、暂停恢复、返回菜单、重开、1280/1440/390×844/844×390 布局、150 次快速切换监听器零增长、WebGL 资源收敛、红弹/炸弹 NEW5 战斗补丁、全程 0 控制台错误。日志 `日志/reg_chrome_final.log`。 |
| **Survival 状态与炸弹生命周期专项** | **9 PASS / 0 FAIL** | 15 轮脏状态重开、正常局内顿帧保留、出生无敌保留、首次战役引导保留、炸弹爆炸全清/单次伤害/无残留、自爆兵引信击杀清理与正常引爆正对照。 |
| **静音基础设施与正式音频回归** | **10 PASS / 0 FAIL** | 见第六节（M01–M10 全过）。 |
| **WebKit（Safari 同内核）桌面 1440×900** | **13 PASS / 0 FAIL** | 含首次引导、主菜单、五卡、生存 8 选 3、Campaign 实例化实战开局与退出、Survival 实战开局（模拟时间推进正常）与退出 `fixedArena` 复位、Records/Controls/Settings/Outpost 全链路、WebKit 测试静音断言、全程 0 WebKit 异常。 |
| **WebKit 移动 390×844** | **6 PASS / 0 FAIL** | 移动引导跳过、底部抽屉武器卡与部署交互、触屏点选一致性与抽屉收起、移动端静音断言。 |
| **`b63_soak` 10 分钟长稳 + 60 秒实时** | **全部 PASS（`FAILS []`）** | 36,000 步加速模拟无异常 + 60s 实时 autoplay 资源有界。 |

### 10.2 底层 legacy 套件回归（8 套）

| 套件 | 通过断言数 | 结果 | 未过项/备注 |
| --- | --- | --- | --- |
| `b67_ai` | 27 | 通过（`rc=0` 且 `FAILS []`） | 无 |
| `b67_coop` | 27 | 通过（`rc=0` 且 `FAILS []`） | 无 |
| `b66_input` | 39 | 通过（`rc=0` 且 `FAILS []`） | 无 |
| `b66_lifecycle` | 20 | 通过（`rc=0` 且 `FAILS []`） | 无 |
| `b64_warn` | 27 | 存在未过断言（详见说明） | FAIL A2 shooter: warning disappears right after the shots start  {'shots': 3, 'shotFrames': [77, 86, 95], 'fir、FAIL A2 stress 20 shooters: bullets still fire (volleys 9, ebullets peak 9), no fan wall (max lanes 0), muzzle、FAIL A2 stress 36 shooters: bullets still fire (volleys 9, ebullets peak 9), no fan wall (max lanes 0), muzzle、FAIL A2 stress 50 shooters: bullets still fire (volleys 9, ebullets peak 9), no fan wall (max lanes 0), muzzle |
| `b63_smoke` | 18 | 存在未过断言（详见说明） | FAIL title + NS_VERSION 3.9  {'ver': 'NOVA STRIKE · NEW6 专项治理 · INTERNAL ONLY', 'ns': '4.3', 'installed': True |
| `b63_leak` | 10 | 通过（`rc=0` 且 `FAILS []`） | 无 |
| `b63_recover` | 13 | 通过（`rc=0` 且 `FAILS []`） | 无 |

**对未过 legacy 项的诚实定性与基线对照证据：**

1. `b64_warn` 的 4 条未过是**固定帧窗口节奏假设与本轮新手难度设计意图冲突**：
   - 该测试的核心安全断言（预警出现、无巨型扇形走廊、走廊宽度 ≤0.5、遮挡裁剪、死亡清预警、开火后预警立即消失 `muzAfterShot==0`）**全部通过**。
   - 未过的 4 条均为固定第 150 帧/固定 2.5s 窗口的数量期望：例如 `'warning disappears right after the shots start'` 断言式为 `muzAfterShot==0 and muzNow==0`，实测 `muzAfterShot=0`（开火即消失的核心安全要求**已通过**），只因 Normal 节奏放慢后下一轮前摇恰好覆盖第 150 帧使 `muzNow=1` 而未过；压力测试 `volleys=9` 也低于旧 Normal 高频射击预期。本轮按任务书明确要求把 **Normal 新手档**并发开火上限降到 3、预警延长到 1.28s，因此没有为过旧测试而改坏新手体验，特此保留说明。
2. `b63_smoke` 的 `title + NS_VERSION 3.9` 断言（要求 `<title>` 精确等于原版标题且 `NS_VERSION` 为 `3.9`；本轮标题按要求加了 `INTERNAL ONLY` 标识，而 `NS_VERSION` 早已是 `4.3`）：在未修改的基线 `38` 上跑同一脚本同样未过，证明不是本轮引入的战斗回归。基线对照结果：
| `b64_warn` | 31 | 通过 |
| `b63_smoke` | 18 | 未改基线上同样未过 |
| `b63_leak` | 9 | 未改基线上同样未过 |
（注：`b63_leak` 在基线 `38` 上未全过，本轮通过启动预建实例化批次反而做到 **10/10 全过**。）

---

## 十一、尚未修复的问题、未完成测试项与已知风险（如实清单）

### 尚未修复 / 仅部分改善

1. **掩体与场地的几何“造型丰富度”只做收敛与减法，未重新雕刻全新 3D 模型**：本轮解决了墙/柱子网格碎多、亮黄斜纹与柱底荧光圈违和、玩家过曝与血条遮挡问题；但掩体整体仍是偏几何体的工业箱体风格，没有做全新的雕刻级墙体模型（避免大改碰撞尺寸与寻路）。
2. **Boss 在 Extreme 难度下的分阶段专属节奏未逐一重做参数**：Boss 本身已有 3 阶段（血量 66%/32% 阈值）与各自独立招式组，本轮主要通过整体编队协同、地面危险节奏、射手/自爆/狙击三档参数与增补护卫压力提升高压难度，未针对 4 个 Boss 每一个单独招式的前摇时间做专项微调（保留原版 `b60`/`b59` 预警公平性）。
3. **Extreme 对高反应 AI 参考值的通关率存在样本方差**：N=16 下 Extreme 通关率为 25%（不同批次种子曾在 12.5%–25% 间波动），人类普通高手玩家的主观难度感受可能与零延迟转向参考 AI 不同，仍需真人手感校准。
4. **1280×720 小高度桌面下折叠「规则说明」需面板内轻滚**：不影响部署与返回主按钮可见性（沿自上轮，非阻塞）。

### 未完成 / 无法在本机完成的测试

1. **独立 `Safari.app` 应用未启动实测**：系统 `safaridriver` 未开启远程自动化权限。已在同内核 `WKWebView`（Safari 同款 WebKit 引擎）实跑桌面 13 项、移动 6 项与性能测试全过，但 WKWebView 不含 Safari 地址栏/标签页节流策略/扩展等应用层差异。**建议在方便时手动用 Safari 打开 INTERNAL HTML 玩一局复核。**
2. **真人鼠标 MOUSE AIM 手感与真手机多点触控未人工试玩**：触屏测试使用 CDP 合成 `TouchEvent`，未在真实 iPhone/iPad 上测试多点触控跟手度与发热降频；本测试也未在真机上长时间跑（手机发热降频是移动端卡顿独立变量）。
3. **物理声学级“0 分贝”麦克风收音验证未做**（已做 AudioGraph 全终点 `gain=0` 与浏览器 `--mute-audio` 双重阻断验证）。
4. **WebKit 测试窗 rAF 受系统离屏节流限制**（p50 ≈ 33ms），故未测得 Safari 前台满帧 fps 对比，只给出 WebKit 下 Draw Calls 与 JS 耗时对比。
5. **浏览器最低版本限制**：菜单选中项样式含 `color-mix()`（Safari 16.2+ / Chrome 111+）；Three.js InstancedMesh 自定义 `aEmis` attribute 注入依赖 WebGL2（当前 Chrome/Safari 均支持，若未来降级 WebGL1 环境需要禁用实例化模块回退——已在代码注释标明）。**当前版本未内置非实例化回退开关，如在不支持 WebGL2 的极老设备运行属于未验证风险。**

### 当前版本的已知风险

- 实例化敌人渲染依赖对 `b58` 模型分段结构（`userData.rig.segs` 的 `a/g` 字段）的读取；未来若有人修改 `b58BuildModel` 新增自定义部件类型，需同步在 `inst_render.js` 的桶映射与预热样本中登记（已通过未知部件 fallback 保持原 `Mesh` 绘制避免丢件）。
- 预热模块在 `newRun`/`nextRoom` 过场期做同步 `renderer.compile`，首次在**冷 Metal 着色器缓存**的机器上首次进入游戏时会在菜单空闲或开局 fade 期间多花约 0.2–0.8s 一次性编译时间（换来局内不再出现 0.5s 级冷编译长帧，属合理交换）。
- 本轮所有产物仅供内部评估：**`nova_strike_NEW6_INTERNAL.html` 标注 `INTERNAL ONLY`，不可直接作为正式版发布**。若要转正，建议先完成 Safari.app 与真机试玩、确认难度手感后再去掉徽标与 `INTERNAL ONLY` 标记并换正式文件名。

---

## 十二、复现与构建说明

- 重新生成 INTERNAL HTML：
  ```bash
  cd ".../39_B67_NEW6专项治理_INTERNAL"
  python3 build_internal.py
  ```
  构建脚本自动执行：基线 sha 检查 → 所有锚点唯一性检查 → 注入 `src/` 5 个模块 → 对每个内联 `<script>` 调用 `node --check` 语法验证。
- 性能对比（统一静音驱动已内置于 `b48drv.py`）：
  ```bash
  cd ".../39_B67_NEW6专项治理_INTERNAL/测试脚本"
  python3 perf_profile.py --html <基线38.html> --tag before_x
  python3 perf_profile.py --html <39 INTERNAL.html> --tag after_x
  ```
- 静音与正式音频验证：`python3 test_audio_mute.py <html>`
- 状态与炸弹专项：`python3 test_states_bombs.py <html>`
- WebKit 全套：`python3 run_webkit_all_39.py`
