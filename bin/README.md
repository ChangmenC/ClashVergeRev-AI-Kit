# `bin/` 二进制文件说明

为保持 Git 仓库轻量清爽，本目录下的两个大体积 Windows 可执行文件**不提交进 Git 历史**，而是通过 GitHub **Releases** 分发：

1. `Clash.Verge_2.6.0_x64-setup.exe`（约 57.75 MB）—— 官方原版 Clash Verge Rev `v2.6.0` 安装包，请先安装它。
2. `clash-verge.exe`（约 87.75 MB）—— 本项目基于 `v2.6.0` 编译的定制版主程序（含「透 视」分流面板、大流量长连接监控、每日审计日志录制）。

## 使用方式

- **如果你是从 GitHub 下载的仓库**：请前往本仓库的 **Releases** 页面下载上述两个 `.exe` 文件并放到本 `bin/` 目录中，然后按根目录 [`README.md`](../README.md) / [`AI_GUIDE.md`](../AI_GUIDE.md) 部署。
- **如果你拿到的是本地离线压缩包**：`bin/` 目录里已经直接包含这两个文件，可直接使用。
- **如果你想自己从源码编译**：请查看 [`../source-patch/PATCH_SUMMARY.md`](../source-patch/PATCH_SUMMARY.md)。
