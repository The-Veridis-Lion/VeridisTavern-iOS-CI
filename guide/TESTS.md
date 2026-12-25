# 怎样看这张图

两组都是程序生成的 1001 楼聊天，不装第三方插件。普通样本约 0.66 MB，另一组每楼多 160 条物品记录，约 19.85 MB。两边从同一份记录生成各自常用的输入，比较处理数据的这一步。文件读取、网络、服务端转换、绘制和生成回复均在计时范围外。

- [原版 SillyTavern 1.19.1](https://github.com/SillyTavern/SillyTavern/blob/82b64a45c34facbc98ff4b9f33c067d3ccab6a17/public/script.js#L7634-L7669) 的聊天接口返回 JSON 数组。测试复现其前端的 `response.json()` 读法，不运行 Node 服务器。
- VeridisTavern 1.0.0 调用应用自带的分块 JSONL 读取和按需解析代码，输入块最大 4 MiB。两边都从已在内存里的字节开始，到读完最近 12 楼的变量为止。
- 每组预热 2 对，交替先后测 12 对。核对楼层数量、末楼附近的变量总和及更早楼层的记录。大样本中，989 楼的变量可稍后展开。访问所有历史变量的脚本仍会支付这部分解析成本。
- [测试代码](../bench-m2/ci-ios/first-chat/compare.mjs) · [Windows WebKit 27.2 逐轮数据](windows.json)

## 构建来源

[固定的开源基础版本](https://github.com/Darkatse/TauriTavern/tree/039a278448df37ac18f23d7015c06213bc6fcb36) 依次应用 [基础改动](../patches/After.patch)、[图标](../patches/VTIcons.patch)、[1.0.0](../patches/VT-1.0.0.patch)。[检查文件](../patches/VT-1.0.0.sha256) 与[打包流程](../.github/workflows/ios-build.yml)可以复核这次构建。iPhone 包需要自行签名，模拟器使用同一提交单独编译。
