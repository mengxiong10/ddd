---
name: release
description: 依次发布三国山河到 GitHub Pages 和花生壳，检查部署失败与版本回退。
---

# 三国山河发布

在仓库根目录工作，发布入口与配置见 [README](../../../README.md#发布)。更新会重新启动游戏，提示玩家先手动保存；发布不触发自动保存。

## 发布

- `pnpm release patch` / `minor` / `major`，或 `pnpm release 1.2.3`。版本来自 package.json，稳定 X.Y.Z，必须递增。
- 先检查 git status、当前分支和待发布提交。脚本发布**当前分支 HEAD**；不能自动提交无关改动。
- `pnpm release patch --dry-run` 校验远端并运行检查，不改版本、不提交、不打 tag、不推送；可能 fetch 更新远端跟踪引用。
- 用户要求实际发布时，运行不带 dry-run 的脚本。脚本在当前分支提交版本，创建 `vX.Y.Z`，原子推送 HEAD 到 origin/release 与 tag，不切换分支、不 force。
- 检查与构建由脚本封装。推送成功不等于部署成功：用 `gh run list --workflow pages.yml --branch release` 和 `gh run view <id> --log-failed` 跟踪，并核对站点版本、manifest 路径和离线安装。
- GitHub Pages 部署成功后，在同一发布提交上运行 `npm run deploy:hsk`，本地构建并更新花生壳已有资源；随后核对 https://sanguoshanhe.gicp.fun/ 的页面、资源及版本。命令需要 `hsk-cli`、Python 3 和本机已配置的文件托管 API Key；不要将密钥写入仓库。
- 花生壳更新失败时保留已成功的 Pages 部署，排查后重试 `npm run deploy:hsk`，无需再次递增版本。

## 首次配置

仓库 Settings → Pages → Source 选 GitHub Actions；github-pages environment 允许 release 部署。默认地址 https://mengxiong10.github.io/ddd/。工作流自动使用 Pages base_path，脚本本地检查使用 /ddd/。仓库设置需要所有者进行或授权；不要仅为编写配置启动首次发布。

## 失败与回退

- 脏工作区、远端分叉或检查失败：处理实际原因，不 force 绕过。脚本失败不自动 reset / 删除 tag。
- 提交或 tag 已创建但推送失败：检查 HEAD、tag 与远端引用后，重试原子推送 `git push --atomic origin HEAD:refs/heads/release refs/tags/vX.Y.Z`，不重新递增冒充原版本。
- 部署失败先查 job；重跑原工作流只用于重试同一构建。
- 产品回退通过恢复旧代码后发布**新的递增版本**实现；不移动旧 tag 或重写历史。
- 本地验收：`PAGES_BASE_PATH=/ddd/ pnpm build`，`pnpm preview --host 127.0.0.1`。首次缓存成功后断网重载，检查开局、经营、战斗与未访问的头像；dev 不注册 SW。

## 素材维护

正式素材直接维护在 `public/art/`，不存在单独的压缩副本或原图切换路由。独立头像为 256×256 WebP，修改后显式执行 `pnpm art:portraits`；构建只校验头像图集及场景资源，不临时编码。

发布包只包含运行所需图集、场景及其他运行资源，独立头像和生成记录不进入发布包。构建自动生成内容哈希文件名并更新引用。详见 [头像维护](../../../docs/officer-portraits.md)与[场景素材维护](../../../docs/scene-assets.md)。
