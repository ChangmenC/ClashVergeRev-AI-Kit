# 更新记录与重要注意点（CHANGELOG_AND_NOTES）

> **项目定位**：本文件夹为 **纯净项目**（脱敏公开标准包，与本地带个人订阅/日志的「自用项目」隔离）。与官方原版的完整 12 维差异与优势对比见 [`VS_OFFICIAL.md`](./VS_OFFICIAL.md)。

## 一、相对官方 Clash Verge Rev `v2.6.0` 的全部更新

### A. 定制客户端（`bin/clash-verge.exe`）

基线：Clash Verge Rev `v2.6.0`（commit `a5f58a7f5a95eb59cba5e6b7bbe3bb858185c8fd`），共修改 8 个既有文件、新增 7 个文件（详见 [`source-patch/PATCH_SUMMARY.md`](./source-patch/PATCH_SUMMARY.md)）。

1. **新增原生侧栏页面「透 视」（`/traffic-lens`）**
   - 内置 **15 个预设流量分类**：反重力 Antigravity、Claude Code、Codex / OpenAI、VS Code & 插件、MCP 服务、🎬 流媒体、💬 海外社交、🎮 游戏平台、阿里云 / 腾讯云 / SSH、浏览器·B站、浏览器·抖音、浏览器·小红书、下载 / Git / 包管理、浏览器·其他网页、其他应用。
   - 顶部汇总卡片同时显示 **`活跃` / `代理` / `直连` / `风险`**。
   - 筛选条件持久化记忆（`localStorage`），关闭重开软件不丢失。
   - 快捷过滤标签：`漏网之鱼 (N)`、`AI 风险 (N)`、`大流量>50MB (N)`。
   - 已关闭连接倒序显示（最新在最前），节点下拉列表自动去重。
   - 行内一键加规则按钮：`直连` / `AI` / `流媒体` / `通用` / `下载` / `进程开关` / `自定义`。
   - **单进程代理锁定开关面板**：内置 13 个常用开发进程（含新版反重力后端 `language_server.exe` 与旧版 `language_server_windows_x64.exe`、`claude.exe`、`codex.exe`、`Code.exe`、`chrome.exe`、`ssh.exe`、`git.exe`、`node.exe`、`python.exe` 等），在 `Script.js` 中默认开启 4 个核心 AI 进程锁，其余 9 个保持关闭，可随时在面板内按需增减。
2. **精准归属与风险判定引擎（`src/utils/traffic-lens.ts`）**
   - 共享认证与遥测域名（如 `auth0.com`、`statsig*`、`featureassets.org`、`sentry.io`、`datadoghq.{com,eu}`）优先按进程/路径归属，避免把 Claude/Codex 登录流量错算到其他分组。
   - 短域名全部使用 `(?:^|\.)...$` 边界锚定（修复曾出现的 `t.co` 误命中 `api.githubcopilot.com` 问题）。
   - VS Code AI 端点（`githubcopilot.com`、`copilot-*`、`vscode-auth.github.com`、`cursor.*`、`windsurf.com`、`codeium.com`）纳入 `isAiRisk` 监测；扩展包/下载源排除在 AI 风险之外。
   - 通过 `🎯 漏网之鱼` 落入 `🤖 AI 专用` 的未知域名标记为 `⚠️ 漏网` 而非误报红色 `🚨 AI风险`。
3. **后台长连接大流量监控（`src/hooks/use-long-traffic-monitor.ts`）**
   - 全局常驻，切换页面不影响。
   - 仅告警**持续 ≥ 30s 且流量 > 50MB** 的**非 `DIRECT` 活跃连接**（忽略短暂/小流量/直连/已关闭连接）。
   - 同一目标 5 分钟冷却防打扰；横幅提供 `立即查看` / `已知晓`；表格行内显示 `🔥 >50MB` 与活跃时长 `⏱`。
4. **内置每日网络审计日志录制（`src/hooks/use-traffic-audit-recorder.ts` + `src/utils/traffic-audit-log.ts`）**
   - 授权 `fs:allow-mkdir` 自动建目录，记录 `vpn_state`、`alert`、`conn` 三类事件为 `traffic-YYYY-MM-DD.jsonl`（跳过纯 loopback 连接，除非触发 `isAiRisk`）。
   - 每 5 秒 / 满 50 行 / 页面卸载（`beforeunload`）自动刷盘保存。
   - 页面右上角提供 `● 日志录制中 (N)` 切换开关与 `日志路径` 快捷查看按钮。
5. **单元测试与构建验证**
   - `vitest`：2 个测试文件、15/15 通过（含桌面壳内非 AI 网站防误报与真 AI 风险保留回归测试）。
   - `pnpm.cmd run web:build` 与 `tauri build --no-bundle -- --profile fast-release` 均编译通过（exit 0）。
6. **2026-12-22 误报消除优化（不放松任何真实 AI 风险检测）**：
   - `yt3.googleusercontent.com` 与 `pv-cdn.net` 归入 `🎬 流媒体`，`gemini-api-docs-mcp.dev` 归入 `mcp`，`nel.cloudflare.com` 纳入共享遥测检测。
   - `ChatGPT.exe` / `Antigravity.exe` 等内置浏览器桌面壳访问**明确规则命中且不含 AI/Google/认证遥测关键词**的普通网站（如 QQ 音乐、微信登录、Figma）自动归入 `浏览器 · 其他网页`，不再误拉红色 `🚨 AI风险`；而 AI 域名直连、空规则 `mode=direct` 及纯 CLI/后端进程（`claude.exe` / `codex.exe` / `language_server*.exe`）直连依然 100% 飙红告警。
   - 顶部红色 AI 风险横幅新增 **`清空历史`** 快捷按钮。

### B. 加固版分流脚本（`config/Script.js`，677 条规则）

1. **零自动切换防风控**：5 个策略组全部为纯 `select`（`🤖 AI 专用`、`🎬 流媒体`、`🌐 通用代理`、`📥 海外下载`、`🎯 漏网之鱼`），彻底去除 `url-test` / `fallback` 自动测速乱跳 IP。
2. **节点清洗**：直接从 `config.proxies` 剔除假服务器（`1.1.1.1` 等）与公告/到期信息节点；`🤖 AI 专用` 严格排除港/澳/俄/乌/印/中/白俄/朝/伊/古/叙/委与 `DIRECT`，修复正则边界碰撞问题，并将 `US*-ATT` / `US*-HOME` 等美国家宽节点置顶。
3. **进程解析常开**：`config["find-process-mode"] = "always"`，即使关闭所有进程开关也能完整识别并记录每个连接的所属进程。
4. **DNS 与 Sniffer 加固**：
   - 双组 `dns.fallback`（`#🤖 AI 专用` + `#🌐 通用代理`），杜绝单节点挂掉拖死全局海外解析。
   - 显式 `nameserver-policy`（`geosite:cn` 走国内 UDP DNS；`+.google.cn` / `+.googleapis.cn` / `+.gstatic.cn` 走海外 DoH）。
   - `fake-ip-filter-mode: "rule"`：15 条 AI/Google 关键词前置强制 `fake-ip`，紧接着放行 `DOMAIN-SUFFIX,cn,real-ip`、`geosite:cn` 与国内/游戏下载 CDN 为真实大陆 IP，末尾 `MATCH,fake-ip`。
   - 显式开启 `config.sniffer`。
5. **关键规则优化**：
   - 流媒体规则置于 `GEOSITE,google` 之前（YouTube 走 `🎬 流媒体`）。
   - `huggingface.co` / `hf.co` 置于 `GEOSITE,category-ai-!cn` 之前（大模型下载走低倍率 `📥 海外下载`）。
   - 覆盖 Antigravity / Google / Claude / OpenAI / Codex / VS Code AI / 海外 MCP 及 8 个 Google 核心 IP CIDR 兜底。
   - `🎯 漏网之鱼` 默认指向 `🤖 AI 专用`，确保未知 AI 域名与主请求环境一致。
6. **2026-12-22 实战日志增量加固（351 → 374 条，仅同步通用无隐私项）**：
   - 新增反重力官方 MCP 文档域名 `gemini-api-docs-mcp.dev`（`🤖 AI 专用`）。
   - 新增 Amazon Prime Video DASH `pv-cdn.net`（`🎬 流媒体`）。
   - 新增 `deepl.com`、`crisp.chat`、`steamstatic.com`、`login.live.com`、`catalog.gamepass.com`、`privacy.xboxlive.com`（`🌐 通用代理`）。
   - 升级 `watson.events.data.microsoft.com` 为 `events.data.microsoft.com`，并补充 Windows 系统推送/遥测与常见证书 OCSP/CRL 校验域名直连（`client.wns.windows.com`、`activity.windows.com`、`settings-win.data.microsoft.com`、`cs.dds.microsoft.com`、`pti.store.microsoft.com`、`ts-ocsp.ws.symantec.com`、`digicert`、`quovadisglobal`、`comodoca`、`sectigo`、`intel`、`c.lencr.org`）。
7. **Fail-Closed 双道防撞直连铁闸（374 → 392 条）**：
   - 新增 **14 条高区分度 `DOMAIN-KEYWORD` 提前截胡**（`anthropic`、`claude`、`openai`、`chatgpt`、`oaiusercontent`、`oaistatic`、`antigravity`、`gemini`、`deepmind`、`googleapis`、`gstatic`、`githubcopilot`、`statsig`、`arkoselabs`），在 `.cn` 直连规则之前强制导流至 `🤖 AI 专用`，并同步在 `dns.nameserver-policy` 中补充 `+.openai.cn`、`+.anthropic.cn`、`+.claude.cn`、`+.gemini.cn`。
   - **默认启用 4 个核心 AI 进程锁**：`claude.exe` / `codex.exe` 无条件锁死 `🤖 AI 专用`（`bypassCN: false`）；`language_server.exe` / `language_server_windows_x64.exe` 开启 `bypassCN: true` 锁定海外流量走 `🤖 AI 专用`（`USER_DIRECT` 特例移至进程开关之前，保证显式直连优先级）。
   - **`🎯 漏网之鱼` 移除 `DIRECT` 选项**（仅保留 `[🤖 AI 专用, 🌐 通用代理]`，默认 `🤖 AI 专用`），宁可断连绝不误放行大陆 IP；未收录新域名仍打上 `⚠️ 漏网` 标记供 AI 每日分析归类。
8. **2026-12-23 实战日志降噪与家宽保纯优化（392 → 408 条）**：
   - 升级 `privacy.xboxlive.com` 为 `xboxlive.com`（覆盖全部 Xbox 认证域名），并将 `figma.com`、`supabase.co`、`odc.officeapps.live.com` 归入 `🌐 通用代理`，不再蹭 `🤖 AI 专用` 家宽流量。
   - 新增 NTP 校时、Edge/SmartScreen、Windows 更新分发、NVIDIA 更新/遥测、PotPlayer 统计域名直连（`pool.ntp.org`、`time.windows.com`、`edge-consumer-static.azureedge.net`、`go.microsoft.com`、`smartscreen.microsoft.com`、`prod.do.dsp.mp.microsoft.com`、`config.edge.skype.com`、`ngx.download.nvidia.com`、`ops-gx.nvidia.com`、`t1.kakaocdn.net`、`stat.tiara.kakao.com`）。
   - 新增 `PROCESS-NAME,QQ.exe,DIRECT` 与 `PROCESS-NAME,Weixin.exe,DIRECT`，避免 QQ/微信海外腾讯 IP 蹭用 AI 住宅节点。
9. **2026-12-23 Steam 商店/市场与下载精准分离（408 → 449 条）**：
   - 移除原本笼统的 `DOMAIN-SUFFIX,steamstatic.com,🌐 通用代理`。
   - **仅商店 / 市场 / 社区与前端静态资源走 `🌐 通用代理`**（`steamcommunity.com`、`store`/`checkout`/`help`/`login.steampowered.com` 及 `store`/`community`/`shared`/`avatars`/`clan`/`video` 的 `steamstatic.com` 子域）。
   - **游戏下载 / 客户端更新 / CM 调度 / 大陆 CDN 全部 `DIRECT` 直连**（`steamcontent.com`、`steamserver.net`、`steam-chat.com`、`steamconnecttest.com`、`steamstatic.com` / `steampowered.com` 兜底、`steampipe*.akamaized.net`、`dl.steam.clngaa.com`、`pphimalayanrt.com`、`queniuqe.com`、`GEOSITE,steam@cn,DIRECT`），并在 `dns.nameserver-policy` 与 `fake-ip-filter` 同步放行，确保拿到最近的大陆满速下载节点；同时将 `disabled.invalid` 设为 `REJECT`。
10. **2026-12-23 全平台游戏商店/下载精准分离（449 → 502 条）**：
    - 提前直连 **Epic Games、Xbox / Microsoft Store / Windows Update、EA / Origin、Ubisoft Connect、Battle.net / Blizzard、Riot Games、Rockstar、PlayStation、Nintendo、GOG** 的 46 个下载 CDN 域名，并同步加入 `dns.nameserver-policy` 与 `fake-ip-filter`。
    - 补充 `GEOSITE,category-games@cn,DIRECT` 与 `GEOSITE,microsoft@cn,DIRECT`（含国内 DNS 策略）。
    - 上述下载规则生效后，将 `GEOSITE,epicgames/ea/ubisoft/blizzard/riot` 的商店、登录与社区统一归入 `🌐 通用代理`，不再蹭 `🤖 AI 专用` 家宽流量。
11. **2026-12-23 生产力工具、设计协作、IDE 与国内办公/驱动全量分流（502 → 617 条）**：
    - **`📥 海外下载`（低倍率组）**：JetBrains / Adobe / Blender / Unity 大体积安装包与插件、`brew`/`k8s`/`quay`/`anaconda`/`astral`/Ubuntu/Debian/Flathub/SourceForge/Chocolatey/Winget/`nodejs.org`/`python.org`/`go.dev`/MEGA、`GEOSITE,onedrive`、`GEOSITE,dropbox`。
    - **`🌐 通用代理`（不蹭 AI 家宽）**：`GEOSITE,notion/figma/slack/zoom/jetbrains/adobe`（位于安装包下载规则之后），以及 Obsidian、Linear、Atlassian/Jira/Trello、Miro、Airtable、Coda、ClickUp、Asana、Monday、Loom、Canva、Dribbble、Behance、Framer、Webflow、Sketch、Spline、Postman/Insomnia、Vercel/Netlify/Railway/Render/Fly/Heroku、Cloudflare Dash/Docs、StackOverflow/Medium/Dev.to/HN、Mozilla/W3Schools、Grammarly/Raycast/1Password/Bitwarden/Tailscale/ngrok/`ifconfig.me`/`ipinfo.io`。
    - **`DIRECT` 直连（含国内 DNS 与 `fake-ip-filter`）**：NVIDIA 驱动下载（`ota-downloads.nvidia.com`、`download.nvidia.com`、`nvidia.cn`）、`GEOSITE,apple-cn`、Windows/Edge/OCSP 杂项（`msedge.api.cdp.microsoft.com`、`displaycatalog.mp.microsoft.com`、`oneocsp.microsoft.com`、`ocsp.rootca1.amazontrust.com`），以及 WPS/金山文档、飞书、语雀、蓝湖/即时设计/MasterGo、Apifox、阿里云盘/百度网盘/夸克网盘。
12. **可选「非 AI 自动容灾」开关 + 自适应日志目录**：
    - `Script.js` 新增 `TRAFFIC_LENS_FAILOVER` 标记块（`nonAiAutoFailover` **默认 `false` 全手动**），「透 视」页提供一键开关：开启后仅 `🌐 通用代理` / `🎬 流媒体` / `📥 海外下载` 转为 `fallback`（断连自动切备，`lazy: true`、`interval: 180`、不含 `DIRECT`），`🤖 AI 专用` 与 `🎯 漏网之鱼` **始终 100% 手动锁死**。
    - 内置审计日志告别硬编码 `D:` 盘：按 `用户手动选择 -> 已存在的旧版 D:\AIhuancun\Gemini\temp\traffic-logs -> %USERPROFILE%\clash-traffic-logs -> %APPDATA%\...\traffic-logs` 顺序自动适配，失败自动兜底 AppData；「透 视」页右上角新增 **`换目录`**（与 **`默认目录`** 还原）按钮。`tools/analyze-traffic-logs.mjs` 同步扫描全部候选目录并自动挑最新日志。
13. **2026-12-24 规则模式 Fake-IP 升级 + 坦克世界国服修复 + 家宽去噪（617 → 677 条）**：
    - **升级 `dns.fake-ip-filter-mode: "rule"` + `nameserver-policy["+.cn"]`**：15 条 AI/Google 关键词前置强制 `fake-ip`，其余全部 `*.cn`（`DOMAIN-SUFFIX,cn,real-ip`）与 `geosite:cn` / 游戏及国内 CDN 直接返回真实大陆 IP。无需把数千条大陆 IP 塞进 Windows 路由表，即可彻底修复未收录进 `geosite:cn` 的国服游戏（如坦克世界 `login.wotcnq*.wotgame.cn` UDP 20013 Fake-IP 进不去）。
    - **国服游戏与后台直连**：新增 `wotgame.cn`、`wggames.cn`、`cat-cn.wargaming.net`、`ouj.com`、`gfe.nvidia.com`、`telemetry.visualstudio.microsoft.com`、`windows.policies.live.net`、`storecatalogrevocation.storequality.microsoft.com`、`ocsp-certum.com` 与 `PROCESS-NAME,HipsDaemon.exe,DIRECT`（火绒安全）。
    - **防止大流量创作站与海外广告污染 AI 住宅 IP**：新增 `nightly.link` → `📥 海外下载`；新增 `GEOSITE,pixiv`、Pixiv / Booth / VRoid / Patreon / DeviantArt / SchemaStore / Heroku / Zendesk / OneSignal / AWS WAF / `cat.wargaming.net` 及 29 个常见海外广告/RTB 域名 → `🌐 通用代理`。
    - **TUN 硬件直通排除网段**：在 `config.tun["route-exclude-address"]` 中添加坦克世界国服登录/战斗服网段 `8.133.124.0/22` 与 360 WGC 网段 `47.123.96.0/20`，彻底绕过虚拟 TUN 网卡（解决 BigWorld UDP 20013 在 `gvisor` 栈下握手卡死）。

### C. 便携版辅助工具（`tools/`）

1. `tools/analyze-traffic-logs.mjs`：无第三方依赖、自动剥离 UTF-8 BOM、自动搜索多个候选日志目录，零硬编码用户名。
2. `tools/silent-net-recorder/`：独立的零干扰被动网络记录器（不接管代理/TUN，适合在使用企业全局 VPN 期间采集流量画像）：
   - 已修复旧版 `stderr` 未消费阻塞与 WMI 卡死问题（改用 `Get-Process` + 20s 看门狗自动重启）。
   - 日志与 PID 自包含于 `tools/silent-net-recorder/logs/`，`.cmd` 启动器全部使用 `%~dp0` 相对路径，拷贝到任意盘符和电脑均可双击运行。
   - `analyze-passive-logs.mjs` 自动通过 `%APPDATA%` 查找当前生效的 `Script.js`（回退至包内 `config/Script.js`）做规则模拟比对。

---

## 二、重要注意点（必读）

1. **禁止开启自动更新**：客户端若在线升级，会用官方原版覆盖 `clash-verge.exe`，导致定制功能丢失。
2. **禁止与企业全隧道 VPN 并行开启 TUN**：例如 Cisco AnyConnect 与 Clash TUN 同时开启会出现路由/DNS 抢占，导致节点大面积 `dns resolve failed`。需要用企业 VPN 时请先关闭 Clash TUN（若需抓流量请改用 `tools/silent-net-recorder/`）。
3. **不要频繁切节点或切到 `direct` / `global` 模式**：AI 平台（Claude / OpenAI / Antigravity）对出口 IP 变动与地区不一致非常敏感；日常请固定 `规则模式 + TUN` 与一个稳定的非高危地区住宅/原生节点。
4. **注意 `Script.js` 中的用户标记块**：以后每次用 AI 补充规则时，提醒保留 `TRAFFIC_LENS_RULES`、`TRAFFIC_LENS_PROCESS_SWITCHES` 与 `TRAFFIC_LENS_FAILOVER` 三个标记块，不要整段覆盖掉自己在 UI 上点过的自定义规则或开关。
5. **保护隐私**：切勿把你自己的 `config.yaml`、`profiles.yaml`、订阅链接或原始 `.jsonl` 日志文件发给他人或提交到公开仓库。
6. **日志目录自动适配**：内置审计日志已支持无 `D:` 盘电脑开箱即用（自动落到 `%USERPROFILE%\clash-traffic-logs` 或 `%APPDATA%\...\traffic-logs`；若本机已有旧版 `D:\AIhuancun\Gemini\temp\traffic-logs` 则自动沿用），也可随时在「透 视」页右上角点 **`换目录`** 切换。
7. **随时可回滚**：保留的 `clash-verge.exe.orig` 改回 `clash-verge.exe` 即可 100% 回到官方原版。
8. **规则需要持续小步迭代**：软件版本升级（如反重力/Claude/Codex 新域名）可能带来少量漏网域名，建议每隔几天或遇到异常时让 AI 跑一次 `analyze-traffic-logs.mjs` 做增量补充。
