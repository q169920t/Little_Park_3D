# art：美術素材的產生腳本

這裡放「產生遊戲素材的程式」，不放成品。成品放在 `assets/`。

## clay_textures.py：黏土質感貼圖包（2026-12-13）

產生 `assets/clay/` 的 4 張灰階高度貼圖（1024×1024，可無縫重複；128＝平，越白越凸、越黑越凹）：

| 檔案 | 內容 | 建議用在 |
|---|---|---|
| `clay_print.webp` | 指紋：零星幾枚一圈圈的細紋 | 植物、建築、恐龍以外的小物件 |
| `clay_smear.webp` | 拇指抹痕、手捏起伏 | 葉子、地面、建築牆面 |
| `clay_scrape.webp` | 刮刀痕：一片片平行細溝（約三分之一的片是光滑的） | 岩塊、崖壁、樹幹、屋頂 |
| `clay_clod.webp` | 土塊紋：大小土粒＋細砂 | 地面、小路、土塊 |

重做的方法（兩種結果一樣，都用固定亂數種子 20261213）：

```
blender -b -P art/clay_textures.py -- assets/clay
python art/clay_textures.py assets/clay
```

想改圖案，改腳本裡對應的 `tex_print`／`tex_smear`／`tex_scrape`／`tex_clod` 的數字再重跑，不要手動修圖。

在 Blender 裡的試貼效果：`clay_preview.blend`（在使用者電腦 `文件\LittlePark_clay`，不進倉庫）。用法是物件座標三面投影（Box），貼圖接到凹凸（Bump）節點；遊戲端的做法見 `specs/20261213小園長_黏土模型風第1步開發指示.md` 第 7 節。
