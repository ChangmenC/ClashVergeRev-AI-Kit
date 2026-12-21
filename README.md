# Clash Verge Rev · AI 开发分流定制包（纯净项目 `ClashVergeRev-AI-Kit`）

这是一份**开箱即用、零个人隐私**的 Clash Verge Rev `v2.6.0` 定制分流方案包（**纯净项目**，与本地带个人订阅/日志的「自用项目」完全隔离），专为同时使用以下工具的开发者准备：

- **AI 开发工具**：Antigravity（反重力）、Claude Code、Codex / OpenAI、VS Code 及其 AI 插件、海外 MCP 服务
- **海外流媒体**：YouTube / Netflix / Disney+ / Spotify 等（独立走流媒体节点，不污染 AI IP）
- **国内办公与开发**：阿里云、腾讯云、SSH 22 端口、国内镜像源、B 站、抖音、小红书（全部直连）

## 核心优势速览（相比官方原版 `v2.6.0`）

- **纯手动固定节点（零自动切换）+ 严格排除高危地区**：彻底去除 `url-test` 乱跳 IP 导致的 AI 封号/降智风险。
- **原生「透 视」分流面板**：15 类预设分组卡片（活跃/代理/直连/风险）、筛选记忆、一键加规则、13 个开发进程独立开关（默认全关）。
- **防漏网 + 防偷跑**：`find-process-mode: always` 全量进程识别、`🎯 漏网之鱼` 默认跟 `🤖 AI 专用`、后台 `≥30s 且 >50MB` 长连接大流量提醒。
- **DNS/Sniffer 双重加固**：双组 `dns.fallback` + `geosite:cn` 与 45 条国内 CDN `fake-ip-filter`（严禁 `*.cn`），解决抖音卡死与 AI 断连。
- **日志录制 + 企业 VPN 静默采集**：内置每日 JSONL 自动录制 + 便携分析脚本 + 不与 Cisco AnyConnect 冲突的静默记录器。

> **想看完整 12 维差异与优势分析？** 请直接阅读 **[`VS_OFFICIAL.md`](./VS_OFFICIAL.md)**。

---

## 目录结构

| 路径 | 用途 |
| :--- | :--- |
| `README.md` | 你正在看的说明：快速上手 + 推荐机场 + 复制即用 AI 提示词 |
| `VS_OFFICIAL.md` | **纯净项目 vs 官方原版 `v2.6.0` 的完整差异与优势说明** |
| `AI_GUIDE.md` | **给 AI 读的完整运维手册**：安装步骤、规则维护、排障、重新编译 |
| `CHANGELOG_AND_NOTES.md` | 相对官方 `v2.6.0` 的全部更新内容、防风控设计与注意事项 |
| `bin/Clash.Verge_2.6.0_x64-setup.exe` | 官方原版 `v2.6.0` 安装包（GitHub 请从 **Releases** 下载） |
| `bin/clash-verge.exe` | 已编译好的定制版主程序（GitHub 请从 **Releases** 下载） |
| `config/Script.js` | 最终加固版全局扩展脚本（**351 条规则**、纯 `select` 策略组、DNS/Sniffer 加固） |
| `config/config-log-level-tip.txt` | 修改 `log-level: info` 的说明（不含任何个人隐私配置） |
| `source-patch/` | 全部 15 个修改/新增源码文件 + `modified-files.patch` + `PATCH_SUMMARY.md` |
| `tools/analyze-traffic-logs.mjs` | 便携版 Clash 内置日志分析脚本（零依赖，自动查找日志目录） |
| `tools/silent-net-recorder/` | 便携版静默网络记录器（不接管代理/TUN，双击 `.cmd` 即可） |
| `.gitignore` | Git 忽略规则（防止 `.exe`、个人 `.yaml` 和运行日志被误提交） |

> **🔒 隐私声明**：本纯净项目仓库**不包含**任何个人订阅链接、节点域名/IP、UUID、密码、个人日志、`profiles.yaml` 或个人 `config.yaml`。`bin/*.exe` 在 GitHub 上通过 **Releases** 分发，本地离线压缩包中直接包含在 `bin/` 目录里。

---

## 节点建议与推荐机场（可选）

本项目**完全兼容任意标准 Clash 订阅**，不强制绑定任何服务商。如果你还没有合适订阅，或想找实测体验不错的美国家宽节点搭配 AI 工具使用，可以参考作者正在使用的 **红魔馆网络**（脚本也已适配常见家宽/倍率命名清洗）：

- **注册链接**：<https://hmgweb.cn/#/register?code=vloivzKw>
- **邀请码**：`vloivzKw`

> 建议：导入订阅后在 `🤖 AI 专用` 中优先选择实测连通稳定、非港/澳/俄/乌/印/中的住宅节点（例如 `US01-ATT`），并尽量固定使用不频繁切换。

---

## 懒人快速上手（推荐直接交给你的 AI）

你什么都不用自己手动折腾，把本文件夹放到固定位置（例如 `D:\Tools\ClashVergeRev-AI-Kit`），然后打开你的 AI 编程助手，**直接复制以下提示词发给它**：

### 1. 首次安装与配置（复制即用）

> 请先完整阅读 `<你存放本文件夹的路径>\AI_GUIDE.md`、`VS_OFFICIAL.md` 和 `CHANGELOG_AND_NOTES.md`。
> 帮我按照 `AI_GUIDE.md` 的「首次部署 SOP」把这套定制版 Clash Verge Rev 部署到我的电脑上（安装官方包前先询问我想装到哪个盘，替换主程序前务必把原版备份成 `clash-verge.exe.orig`），部署好 `Script.js` 和 `log-level: info`，并做一次 `verge-mihomo.exe -t` 校验。
> **不要**把任何订阅链接写进文档或打印出来，订阅链接我会自己粘进客户端里。

### 2. 日常每天优化规则（发现漏网之鱼或误分流时）

> 请阅读 `<本文件夹路径>\AI_GUIDE.md` 中的「每日日志分析与规则完善 SOP」。
> 帮我运行 `node "<本文件夹路径>\tools\analyze-traffic-logs.mjs"` 分析今天（或最新）的网络审计日志，重点检查：
> 1. 是否有 `ai_risk`（AI 风险告警）
> 2. 是否有 `>50MB` 长连接误走 AI 高价节点
> 3. `漏网之鱼 (MATCH)` 里有哪些应该归类到 AI / 流媒体 / 下载 / 直连 的域名
> 给我列清楚建议后，按规则优先级帮我补充到当前正在使用的 `Script.js` 中，**必须保留**我原有的 `TRAFFIC_LENS_RULES` 和 `TRAFFIC_LENS_PROCESS_SWITCHES`，改完后用 `verge-mihomo.exe -t` 验证。

### 3. 遇到打不开网页 / 某应用异常 / 节点挂了

> 请先读 `<本文件夹路径>\AI_GUIDE.md` 的「故障排查手册」，帮我检查当前 Clash 日志、`Script.js`、网卡/VPN 冲突、节点连通性和 DNS 解析，先定位根因再修复，不要盲目改规则。

---

## 日常使用 5 条铁律（人只需记住这 5 点）

1. **运行模式**：日常固定使用 **规则模式（Rule）+ 服务模式（Service Mode）+ TUN 模式**，不要长期切到全局（Global）或直连（Direct）。
2. **手动选节点，不自动切**：所有策略组均为 `select`（纯手动），不会自动测速乱跳 IP：
   - `🤖 AI 专用`：选一个**非港/澳/俄/乌/印/中**的干净住宅/原生节点（例如美国家宽 `US01-ATT`），**平时别频繁换**！
   - `🎬 流媒体`：选免广/解锁节点，刷 YouTube/Netflix 用，避免消耗 AI 节点信誉。
   - `🌐 通用代理` / `📥 海外下载`：下载建议选低倍率节点（如 0.1x~0.5x）。
   - `🎯 漏网之鱼`：默认指向 `🤖 AI 专用`，确保未知 AI 相关域名与主请求保持同一网络环境。
3. **不要点客户端自动更新**：在线更新会覆盖定制版 `clash-verge.exe`，导致「透 视」面板消失。
4. **不要和企业全局 VPN 同时开着**：例如 Cisco AnyConnect 等全隧道 VPN 与 Clash TUN 同时开启会导致 DNS 超时与节点全挂；想记录企业 VPN 下的流量，请用 `tools/silent-net-recorder/` 静默记录器。
5. **想回滚很简单**：关闭软件，把安装目录下的 `clash-verge.exe.orig` 改回 `clash-verge.exe` 即可恢复官方原版。
