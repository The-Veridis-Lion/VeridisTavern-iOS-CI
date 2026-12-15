# VeridisTavern for iOS

This fork packages iOS Simulator builds of [TauriTavern at commit `039a2784`](https://github.com/Darkatse/TauriTavern/tree/039a278448df37ac18f23d7015c06213bc6fcb36). The source for each build is that public commit plus the corresponding patch below. The upstream [GNU AGPL v3 license](LICENSE) applies.

| Variant | Changes | Patch SHA-256 |
| --- | --- | --- |
| [M1](patches/M1.patch) | Chat targeting, settings persistence, and request handling | `7b4b882dd47e5441b7171e82cee051f573e86d3b4d917db3c95d997dadd605a9` |
| [M2](patches/M2.patch) | M1 plus native persistence of the selected character chat | `b86beb0840dbb77561ae38309942daf55d303f8634beab380f09ea8e01e35af0` |
| [After](patches/After.patch) | iOS comparison build plus measured offscreen paragraph sizing on long user turns during normal streams with explicit indicator shadow colors. Only prime System speech when the provider is active and TTS is enabled. Let Prompt Manager wait for generation to finish before starting a preview. Retire outgoing character script frames before switching cards. Hint opacity for the active iOS reply until a card, dialog or editor appears. Also hints the message editor while streaming on iOS. Ignores late event registrations from retired iOS card windows. Flattens script control selectors for the iOS 16.4 composer. Simulator-only comparison at the release Rust optimization level with Pilot. | `5d18c1172fd38e2d03e412b66badae59fcbd0e51e8b6cf3f613458f30d1f649c` |

In GitHub Actions, run **iOS Simulator build** and choose a variant. **M2** is the default. **After** is the iOS comparison build and retains M2's streaming and Markdown behavior. The workflow uses GitHub's standard `xcode-27` arm64 runner with Xcode 27.2. The artifact `<variant>-iOS-Simulator` contains an unsigned arm64 Simulator application with the frontend bundled. It can be installed on an iOS Simulator on Apple silicon.

**iOS public Markdown benchmark** compares two builds using generated text. For that historical experiment, use the [archived Showdown patch](https://github.com/The-Veridis-Lion/VeridisTavern-iOS-CI/blob/610569a50d7343b292ba4544f29da65648712f48/patches/After.patch) from revision `610569a`. The separate replay workflows load private regression inputs into a temporary simulator and return encrypted measurement reports.
