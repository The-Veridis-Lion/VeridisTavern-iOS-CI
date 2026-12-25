<p align="center">致谢　<a href="https://github.com/SillyTavern/SillyTavern">SillyTavern</a> · <a href="https://github.com/Darkatse/TauriTavern">TauriTavern</a> · <a href="https://github.com/tauri-apps/tauri">Tauri</a></p>

![VeridisTavern](guide/banner.png)

<p align="center"><b>把酒馆装进 iPhone，接着聊上次的故事。</b></p>
<p align="center"><a href="https://github.com/The-Veridis-Lion/VeridisTavern-iOS-CI/actions/runs/51829628862/artifacts/17867041174"><b>下载 IPA · 1.0.0</b></a> · <a href="#第一次使用">安装</a> · <a href="guide/TESTS.md">优化与实测</a></p>

## 聊天时，哪些地方变了？

![原版 SillyTavern 与 VT。每楼 160 件物品的千楼聊天，前端解析从 149.5 降到 109.5 毫秒，准备保存从 42 降到 21.5 毫秒。普通聊天解析从 3.5 增至 5.5 毫秒，准备保存均为 1 毫秒。另在电脑上模拟，首次展开的状态从 1001 楼降至 12 楼，只改设置时附带的正文从 1001 楼降至 0 楼。模拟旧版 iOS 排版时，纯文字查找 HTML 块标签从 68 次降到 0 次，80 处行内标签从逐处替换改成一次拼合。](guide/history.png)

无第三方插件。图中用时是单步中位数（12 轮）。普通聊天解析多用 2 毫秒，准备保存持平。

- **接着聊**　切换前先存好编辑，刷新角色列表后仍留在原来的对话。
- **看回复**　逐字显示回复时，减少对屏幕外长段落的重绘。
- **用面板**　优先加载附近的状态栏，切换角色时及时清理旧面板。
- **换设备**　可导入电脑备份，接入自定义模型，从 6 款图标中选一个。

[查看首版全部优化与测试方法 →](guide/TESTS.md)

## 第一次使用

建议 **iOS 16.4 及以上**。需要自己的模型服务，日常聊天不用一直开着电脑。

1. **安装**　登录 GitHub 下载，解压一次，把 IPA 存到手机「文件」。打开 **AltStore Classic → My Apps → ＋**，选中 IPA 签名安装。
2. **连接**　打开酒馆，选好语言和昵称。在「API 连接」中选服务、填密钥，再点「连接」。
3. **开聊**　在「角色管理」里导入角色卡，选中角色，发出第一条消息。

<details>
<summary>怎么下载和安装？</summary>

[下载页](https://github.com/The-Veridis-Lion/VeridisTavern-iOS-CI/actions/runs/51829628862)中选 **VeridisTavern-1.0.0-iPhone**。本次 GitHub 测试包保留至 2027 年 1 月 8 日。

用电脑安装 AltStore Classic，按系统选择 [Windows 教程](https://faq.altstore.io/altstore-classic/how-to-install-altstore-windows) 或 [Mac 教程](https://faq.altstore.io/altstore-classic/how-to-install-altstore-macos)。[续签说明](https://faq.altstore.io/altstore-classic/your-altstore)

</details>

<details>
<summary>怎么把电脑里的聊天搬过来？</summary>

电脑酒馆「用户设置 → 帐户 → 下载备份」。把 ZIP 原样传到手机，在「扩展 → 数据迁移 → 导入数据归档包」选中它。

手机里已有聊天请先导出备份，同名文件会被覆盖。导入后可能需要重新填写密钥。

</details>
