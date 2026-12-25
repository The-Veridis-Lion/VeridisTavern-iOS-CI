<p align="center">
  <img src="guide/rose.png" width="82" height="82" alt="VeridisTavern 玫瑰星途">
</p>
<h1 align="center">VeridisTavern</h1>
<p align="center">把酒馆装进 iPhone，接着聊上次的故事。</p>
<p align="center"><a href="https://github.com/The-Veridis-Lion/VeridisTavern-iOS-CI/actions/workflows/ios-build.yml?query=branch%3Arelease%2Fvt-ios-1.0.0"><b>获取 iPhone 安装包</b></a>　·　<a href="https://faq.altstore.io/altstore-classic/installation-guide">安装 AltStore</a>　·　<a href="guide/TESTS.md">查看实测</a></p>

## 第一次打开

你需要一台 **iOS 15 或更新版本**的 iPhone，以及自己的模型服务。聊天保存在手机上，平时不用开着电脑。

1. **装好酒馆**　登录 GitHub，在上方下载页打开成功的构建，滑到底部下载 **VeridisTavern-1.0.0-iPhone**。解压一次，把 `.ipa` 存到手机「文件」。打开 [AltStore Classic](https://faq.altstore.io/altstore-classic/your-altstore)，点 **My Apps → ＋**，选中它来签名安装。
2. **接上模型**　首次打开选好语言和昵称，点「保存」。在「API 连接」里选择模型服务，按提示填写密钥，点「连接」。
3. **开始聊天**　在「角色管理」里导入角色卡，选中角色，发出第一条消息。

<details>
<summary><b>电脑里已经有聊天，怎么搬过来？</b></summary>

在电脑酒馆的「用户设置 → 帐户」下载备份，把 ZIP 原样传到手机。在手机上点「扩展 → 数据迁移 → 导入数据归档包」，选择这个 ZIP。手机上已有聊天时，请先导出备份，同名文件可能被覆盖。导入后可能需要重新填写模型密钥。

</details>

## 聊到一千楼，会等多久？

历史里有很多人物状态、背包物品时，酒馆会先展开最近需要的部分。往前翻时，再取出那一楼保存的状态。

![合成的 1001 楼聊天，原版 SillyTavern 前端解析并读取最近 12 楼变量用时 52.5 毫秒，VeridisTavern 用时 45 毫秒。普通样本均为 2 毫秒。](guide/history.png)

*同一台电脑的 WebKit 测试，取 12 轮中位数。这里计时的是前端处理聊天数据这一步，不含传输、画面显示或模型回复。[测试方法与原始记录](guide/TESTS.md)*

---

感谢 [SillyTavern](https://github.com/SillyTavern/SillyTavern) 和 [TauriTavern](https://github.com/Darkatse/TauriTavern) 社区。VeridisTavern 是独立维护的 iPhone 版本。
