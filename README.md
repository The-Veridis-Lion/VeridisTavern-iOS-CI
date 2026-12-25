<p align="center">致谢　<a href="https://github.com/SillyTavern/SillyTavern">SillyTavern</a> · <a href="https://github.com/Darkatse/TauriTavern">TauriTavern</a> · <a href="https://github.com/tauri-apps/tauri">Tauri</a></p>

![VeridisTavern](guide/banner.png)

<p align="center"><b>把酒馆装进 iPhone，接着聊上次的故事。</b></p>
<p align="center"><a href="https://github.com/The-Veridis-Lion/VeridisTavern-iOS-CI/actions/runs/51829628862"><b>下载 IPA · 1.0.0</b></a> · <a href="#第一次使用">安装</a> · <a href="guide/TESTS.md">优化与实测</a></p>

## 千楼聊天实测

![原版酒馆与 VeridisTavern 的对照。读取状态 74.5 → 67 毫秒，准备保存 39 → 15.5 毫秒。首次展开 1001 → 12 楼状态，只保存聊天设置时附带的正文 1001 → 0 楼。](guide/history.png)

无第三方插件。仅测前端数据处理，取电脑 WebKit 12 轮的中位数。[测试方法](guide/TESTS.md)

## 第一次使用

建议 **iOS 16.4 及以上**。需要自己的模型服务，日常聊天不用一直开着电脑。

1. **安装**　登录 GitHub 下载，解压一次，把 IPA 存到手机「文件」。打开 **AltStore Classic → My Apps → ＋**，选中 IPA 签名安装。
2. **连接**　打开酒馆，选好语言和昵称。在「API 连接」中选服务、填密钥，再点「连接」。
3. **开聊**　在「角色管理」里导入角色卡，选中角色，发出第一条消息。

<details>
<summary>还没有 AltStore？</summary>

用电脑安装 AltStore Classic，按系统选择 [Windows 教程](https://faq.altstore.io/altstore-classic/how-to-install-altstore-windows) 或 [Mac 教程](https://faq.altstore.io/altstore-classic/how-to-install-altstore-macos)。[续签说明](https://faq.altstore.io/altstore-classic/your-altstore)

</details>

<details>
<summary>怎么把电脑上的聊天搬过来？</summary>

电脑酒馆「用户设置 → 帐户 → 下载备份」。把 ZIP 原样传到手机，在「扩展 → 数据迁移 → 导入数据归档包」选中它。

手机里已有聊天请先导出备份，同名文件会被覆盖。导入后可能需要重新填写密钥。

</details>
