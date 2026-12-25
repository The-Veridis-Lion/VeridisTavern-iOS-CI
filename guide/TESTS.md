# 长聊天优化与实测

[返回首页](../README.md) · [测试代码](../bench-m2/ci-ios/first-chat/read-save.mjs) · [逐轮数据](windows.json) · [楼层与保存核对](checks.json)

两边使用同样的 1001 楼合成聊天，不装鸡尾酒或其他第三方插件。普通样本 0.66 MB，另一组每楼多 160 条物品记录，共 19.85 MB。

## 读写用时

Windows · WebKit 27.2。先预热 2 轮，再交替顺序测 12 轮，取中位数。

| 前端步骤 | 原版 SillyTavern 1.19.1 | VeridisTavern 1.0.0 |
| --- | ---: | ---: |
| 普通聊天 · 解析 | 2 ms | 2 ms |
| 普通聊天 · 准备保存 | 1 ms | 1 ms |
| 大量状态 · 解析 | 74.5 ms | 67 ms |
| 大量状态 · 准备保存 | 39 ms | 15.5 ms |

- **解析**从内存中的字节开始，到读完最近 12 楼的状态。按[原版读法](https://github.com/SillyTavern/SillyTavern/blob/82b64a45c34facbc98ff4b9f33c067d3ccab6a17/public/script.js#L7634-L7669)解析 JSON 数组，VT 使用内置的分块 JSONL 解析器。
- **准备保存**先修改最后一楼的分数，再按[原版写法](https://github.com/SillyTavern/SillyTavern/blob/82b64a45c34facbc98ff4b9f33c067d3ccab6a17/public/script.js#L7435-L7448)生成完整 JSON 或由 VT 生成完整 JSONL。每轮核对全文。
- **范围**在同一个引擎内复现原版这两步。计时不含网络、压缩、磁盘、画面绘制和模型回复，不能代表打开整段聊天或真机的速度。

## 其他改动

| 操作 | 变化 |
| --- | --- |
| 首次读取 | 最近 12 楼先展开，其他 989 楼的密集变量按需读取。访问所有历史的插件仍会触发展开 |
| 只改聊天设置 | 提交设置时附带的正文从 1001 楼降至 0 楼，完整保存仍保留正文 |
| 大文件加载 | 解析当前数据时最多预读下一块 |
| 切换聊天 | 空闲时跳过保存等待，待存编辑先写回原聊天，未变化的空提示词索引不重复写入 |
| 角色和候选回复 | 减少表单重复填写、按钮刷新与面板动画 |
| 滚动面板 | 优先启动附近的面板，及时移除旧面板。离屏页面重新加载后，未保存的临时状态可能重置 |

楼层数另在 Windows WebKit 核对。原版使用官方文件和独立 Node 服务，VT 使用 iOS 配置的测试宿主。两边都验证了修改历史变量后保存重开。只比较提交时附带的正文条数，磁盘写入量另计。

[iPhone 构建](https://github.com/The-Veridis-Lion/VeridisTavern-iOS-CI/actions/runs/51829628862) · [基础源码](https://github.com/Darkatse/TauriTavern/tree/039a278448df37ac18f23d7015c06213bc6fcb36) · [补丁顺序与校验值](../patches/VT-1.0.0.sha256) · [构建脚本](../.github/workflows/ios-build.yml)
