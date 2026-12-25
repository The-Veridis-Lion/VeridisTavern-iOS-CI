<p align="center">致谢　<a href="https://github.com/SillyTavern/SillyTavern">SillyTavern</a> · <a href="https://github.com/Darkatse/TauriTavern">TauriTavern</a> · <a href="https://github.com/tauri-apps/tauri">Tauri</a></p>

![VeridisTavern](guide/banner.png)

<p align="center"><b>把酒馆装进 iPhone，接着聊上次的故事。</b></p>
<p align="center"><a href="https://github.com/The-Veridis-Lion/VeridisTavern-iOS-CI/actions/runs/51829628862/artifacts/17867041174"><b>下载 IPA · 1.0.0</b></a> · <a href="#第一次使用">安装</a> · <a href="guide/TESTS.md">优化与实测</a></p>

## 从打开聊天到收到回复

![原版 SillyTavern 与 VeridisTavern 的 iOS 模拟器实测。长回复单次刷新 16.34 → 4.54 毫秒，普通首屏 12 条 71 → 49 毫秒，富文本首屏 12 条 83 → 89 毫秒，上翻 24 条文字 137 → 117 毫秒，切换普通聊天 313 → 86 毫秒，切换千楼聊天 1909 → 309 毫秒，千楼完整保存 1107 → 388 毫秒。](guide/performance.png)

两边都没装第三方插件。切换计到末条消息就绪，首屏只计渲染。长回复单次刷新用时少了 72%，整段回放用时少了 10%。

[查看首版全部优化和实测明细 →](guide/TESTS.md)

## 还有哪些变化？

- **接着聊**　切换前先保存编辑。刷新角色列表后，仍留在原来的对话。
- **翻旧楼**　按需读取历史状态，已保存的数值会跟着原消息。
- **换设备**　导入电脑备份，连接自定义模型，从 6 款图标里选一个。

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
