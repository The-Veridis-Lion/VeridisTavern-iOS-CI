# 长聊天优化与实测

[返回首页](../README.md) · [测试代码](../bench-m2/ci-ios/first-chat/read-save.mjs) · [逐轮数据](ios.json) · [楼层与保存核对](checks.json)

两边使用同样的 1001 楼合成聊天，不装鸡尾酒或其他第三方插件。普通样本 0.66 MB，另一组每楼多 160 条物品记录，共 19.85 MB。

## 读写用时

iPhone 17 模拟器 · iOS 26.5。先预热 2 轮，再交替顺序测 12 轮，取中位数。

| 前端步骤 | 原版 SillyTavern 1.19.1 | VeridisTavern 1.0.0 |
| --- | ---: | ---: |
| 普通聊天 · 解析 | 3.5 ms | 5.5 ms |
| 普通聊天 · 准备保存 | 1 ms | 1 ms |
| 大量状态 · 解析 | 149.5 ms | 109.5 ms |
| 大量状态 · 准备保存 | 42 ms | 21.5 ms |

- **解析**从内存中的字节开始，到读完最近 12 楼的状态。按[原版读法](https://github.com/SillyTavern/SillyTavern/blob/82b64a45c34facbc98ff4b9f33c067d3ccab6a17/public/script.js#L7634-L7669)解析 JSON 数组，VT 使用内置的分块 JSONL 解析器。
- **准备保存**先修改最后一楼的分数，再按[原版写法](https://github.com/SillyTavern/SillyTavern/blob/82b64a45c34facbc98ff4b9f33c067d3ccab6a17/public/script.js#L7435-L7448)生成完整 JSON 或由 VT 生成完整 JSONL。逐字核对每轮输出。
- **范围**在同一个引擎内复现原版这两步。计时不含网络、压缩、磁盘、画面绘制和模型回复，不能代表打开整段聊天或真机的速度。

大量状态的样本中，解析有 12/12 轮用时更短，准备保存有 11/12 轮用时更短。普通样本解析多用 2 毫秒，保存持平。[另附电脑上的 WebKit 对照](windows.json)。

## 其他改动

| 操作 | 变化 |
| --- | --- |
| 首次读取 | 最近 12 楼先展开，其他 989 楼的密集变量按需读取。访问所有历史的插件仍会触发展开 |
| 只改聊天设置 | 提交设置时附带的正文从 1001 楼降至 0 楼，完整保存仍保留正文 |
| 大文件加载 | 解析当前数据时最多预读下一块 |
| 切换聊天 | 空闲时跳过保存等待，待存编辑先写回原聊天，未变化的空提示词索引不重复写入 |
| 角色和候选回复 | 减少表单重复填写、按钮刷新与面板动画 |
| 滚动面板 | 优先启动附近的面板，及时移除旧面板。离屏页面重新加载后，未保存的临时状态可能重置 |

楼层数另在 Windows WebKit 核对。原版使用官方文件和独立 Node 服务，VT 使用 iOS 配置的测试宿主。两边都验证了修改历史变量后保存重开。这里只比较请求中附带的正文条数，不据此推算磁盘写入量。

## 安装包核验

在同一提交编译的模拟器应用里，打开 1001 楼、改设置、把第 1 楼的 500 加到 501、保存重开、删除末楼再重开均通过。另一个候选仍为 73。保留 1000 楼，新末楼状态为 1499。没有连接模型或测试真机签名。

iPhone 安装包为未签名的 arm64 版本。13 个改动脚本与源码一致。IPA 的 SHA-256 为 `1daa80bb8f6dcc970880639aaf1ec8049555b35f55a495edde8cf4ec3481b661`。

[模拟器复测](https://github.com/The-Veridis-Lion/VeridisTavern-iOS-CI/actions/runs/51831634337) · [iPhone 构建](https://github.com/The-Veridis-Lion/VeridisTavern-iOS-CI/actions/runs/51829628862) · [基础源码](https://github.com/Darkatse/TauriTavern/tree/039a278448df37ac18f23d7015c06213bc6fcb36) · [补丁顺序与校验值](../patches/VT-1.0.0.sha256) · [构建脚本](../.github/workflows/ios-build.yml)
