# 罗盘内置的 translate.js

当前版本：`4.1.62.20261126`，取自 [xnx3/translate 的固定提交](https://github.com/xnx3/translate/tree/4e5a7b571b8a5b2536ebc020071d9c6caf46ec8d)。本目录的 `translate.js` 是上游 `translate.js/translate.js` 的原始字节。上游 [MIT 许可证](../../public/licenses/xnx3-translate.txt) 随应用分发。

Vite 在开发和发布构建开始时调用 [构建脚本](../../scripts/build-translate-sdk.mjs)，用 SHA-256 校验源码与许可证，然后为 Worker 生成模块。它保留文本翻译接口，跳过网页自启动代码和用来翻译 JavaScript 表达式的模块。Vite 把这个入口与罗盘的 Worker 一起编译、压缩；不使用上游的 `translate.min.js` 或 npm 发布包。只需重新生成本地模块时，可运行 `bun run build:translate`。

升级时，先从官方 Git 仓库取回并审查要使用的提交。在构建脚本中更新提交号、源码内的版本和两个 Git blob 原始字节的 SHA-256。然后在**罗盘项目目录**运行以下命令，直接从本地上游仓库导入固定提交的文件（不受 Git 换行设置影响）：

```powershell
git clone https://github.com/xnx3/translate.git ../translate-upstream
node scripts/build-translate-sdk.mjs --sync-from ../translate-upstream
bun run test
bun run build
```

已有上游仓库时可用 `git -C ../translate-upstream fetch origin` 取回更新，再运行后面三步。请将原始源码、许可证和构建脚本一起提交；`src/generated/translate-sdk.mjs` 是可重建的中间文件，不需提交。
