# 網址轉 QR Code

貼上網址，按下「轉換」，立即產生可以用手機掃描的 QR Code。

**線上使用：** https://yenizel.github.io/url-to-qrcode/

## 功能

- 輸入網址後按「轉換」或 Enter 產生 QR Code；沒有輸入 `https://` 會自動補上
- 「重新轉換」一鍵清空，馬上輸入下一個網址
- 下載 PNG（512 / 1024 / 2048 px）或 SVG（向量，適合印刷）
- 支援的瀏覽器可直接「複製圖片」或「分享」
- 可調整容錯等級（低 / 中 / 較高 / 高）
- 網址參數：`?url=https://example.com` 開啟頁面時直接產生
- 全部在瀏覽器裡完成，網址不會上傳到任何伺服器

## 檔案結構

```
index.html          頁面
css/style.css       樣式
js/app.js           轉換、驗證、下載邏輯
js/vendor/qrcode.js QR Code 產生函式庫
favicon.svg         網站圖示
```

## 本機執行

純靜態網站，不需要安裝套件：

```bash
python3 -m http.server 8000
# 開啟 http://localhost:8000
```

## 部署

使用 GitHub Pages，從 `main` 分支根目錄發布。推送到 `main` 後約 1 分鐘自動更新。

## 授權與致謝

- QR Code 產生使用 [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator)（Kazuhiko Arase，MIT License）
- 字型：[粉圓 Huninn](https://github.com/justfont/Huninn)（justfont）、Noto Sans TC，經由 Google Fonts 載入
- QR Code 是 DENSO WAVE INCORPORATED 的註冊商標
