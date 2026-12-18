# 《繪本小鎮尋寶》語音清單（第一版：晨光麵包街）

依 AGENTS.md 規範，本遊戲使用高品質台灣華語擬真語音（Azure Neural TTS `zh-TW-HsiaoChenNeural` 曉臻・自然原音版本 A），全部 36 句皆已剪除前後空白、統一音量並轉為 `m4a`（AAC 44.1kHz 立體聲 128kbps）放入 `audio/picture_town/voice/` 並登錄於 `manifest.json`。

程式會自動串接播放：「開頭句」＋（停 0.2 秒）＋「物件名稱」；聽聲音題型會在語音結束後自動接著播放目標物件的真實音效。
日後如果想將部分或全部語音替換為家人錄音，直接以相同檔名覆蓋即可。

---

## 一、開頭句與互動回饋（9 句）

| 檔名 | 要唸的句子 |
| --- | --- |
| `intro_find.m4a` | 幫我找找看 |
| `intro_help_goose.m4a` | 白鵝麵包師弄丟了 |
| `intro_help_sheep.m4a` | 老綿羊郵差正在找 |
| `intro_help_owl.m4a` | 貓頭鷹老闆想找 |
| `intro_color.m4a` | 幫我找一個這個顏色的東西 |
| `intro_sound.m4a` | 聽聽看，這是誰發出的聲音？ |
| `intro_open.m4a` | 好像躲在裡面，點開找找看 |
| `praise_found.m4a` | 太棒了，你找到了！ |
| `praise_mole.m4a` | 哇！你發現戴葉子帽的小鼴鼠了！ |

---

## 二、顏色詞（找顏色題型用，9 句）

| 檔名 | 要唸的句子 |
| --- | --- |
| `color_red.m4a` | 紅色的東西 |
| `color_orange.m4a` | 橘色的東西 |
| `color_yellow.m4a` | 黃色的東西 |
| `color_blue.m4a` | 藍色的東西 |
| `color_green.m4a` | 綠色的東西 |
| `color_purple.m4a` | 紫色的東西 |
| `color_pink.m4a` | 粉紅色的東西 |
| `color_brown.m4a` | 咖啡色的東西 |
| `color_white.m4a` | 白色的東西 |

---

## 三、20 個題庫物件名稱（串接於開頭句後）

| 編號 | 檔名 | 要唸的句子 |
| --- | --- | --- |
| 01 | `name_yellow_cat.m4a` | 橘黃小貓 |
| 02 | `name_croissant.m4a` | 金黃可頌 |
| 03 | `name_blue_umbrella.m4a` | 晴空藍傘 |
| 04 | `name_violet_jam.m4a` | 紫梅果醬 |
| 05 | `name_red_kettle.m4a` | 紅色茶壺 |
| 06 | `name_alarm_clock.m4a` | 雙鈴小鬧鐘 |
| 07 | `name_bike_bell.m4a` | 銅色小車鈴 |
| 08 | `name_blue_bird.m4a` | 藍羽小鳥 |
| 09 | `name_red_apple.m4a` | 紅皮大蘋果 |
| 10 | `name_green_watering_can.m4a` | 綠色澆花壺 |
| 11 | `name_straw_hat.m4a` | 緞帶草帽 |
| 12 | `name_brown_teddy.m4a` | 小棕熊布偶 |
| 13 | `name_strawberry_cake.m4a` | 草莓鮮奶油蛋糕 |
| 14 | `name_purple_balloon.m4a` | 紫色小氣球 |
| 15 | `name_envelope_letter.m4a` | 紅蠟印信封 |
| 16 | `name_brass_key.m4a` | 金黃老鑰匙 |
| 17 | `name_pink_teacup.m4a` | 粉紅小茶杯 |
| 18 | `name_paper_boat.m4a` | 藍色小紙船 |
| 19 | `name_orange_pumpkin.m4a` | 圓滾滾小南瓜 |
| 20 | `name_green_frog.m4a` | 圍巾小青蛙 |

---

## 四、轉檔參考指令（收到錄音後由 ffmpeg 統一處理）

```bash
ffmpeg -i input.m4a -af "silenceremove=start_periods=1:start_threshold=-40dB:stop_periods=-1:stop_threshold=-40dB,loudnorm=I=-16:TP=-1.5:LRA=11" -ar 44100 -ac 2 -c:a aac -b:a 128k output.m4a
```
