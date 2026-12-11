# 角色模型

《凝語之城》的二次元角色都是 **VRoid Studio 的範例模型**，由 VRoid（pixiv）以 **CC0** 釋出：可以自由修改、散布、商用，不用標示作者。

| 檔案 | 原始模型 | 遊戲裡的角色 |
| --- | --- | --- |
| `wanqing.vrm` | AvatarSample_D（千駄ヶ谷渋） | 晚晴 |
| `xiaozhuan.vrm` | AvatarSample_F（ヴィータ） | 小篆 |
| `hero.vrm` | Sakurada Fumiriya（桜田史利矢） | 你（主角） |
| `phone.vrm` | AvatarSample_E（ビビ） | 對著手機吵架的女生 |

- 來源：OpenGameArt「VRoid Studio CC0 models」（https://opengameart.org/content/vroid-studio-cc0-models ），授權標示為 CC0。
- 授權依據：VRoid 官方說明「VRoid Studio 的範例模型有使用條件嗎？」（https://vroid.pixiv.help/hc/en-us/articles/4402614652569 ）。AvatarSample_A、B、C 的條件不同，這裡沒有使用。
- 每個 `.vrm` 檔內的授權欄位也寫著：任何人可用、可修改、可再散布、可商用、不需標示。
- 原始檔每個約 15–20 MB。用 `vrmopt.py` 縮成 3–6 MB：
  - 貼圖縮到最長 1024 px（`phone.vrm` 是 512 px）。
  - 拿掉法線貼圖。
  - 只留遊戲會用到的表情：眨眼、笑、生氣、母音。

```
python3 vrmopt.py 原始.vrm 輸出.vrm 1024
```
