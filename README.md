# 食材管家 2.0｜Supabase 雲端資料庫版

手機優先的買菜記帳、庫存與食譜規劃網頁。資料會先保存在瀏覽器；設定 Supabase 並登入後，採買、庫存、預算、飲食偏好及食譜結果都會同步至雲端資料庫。

## 部署

將本資料夾內所有檔案上傳至 GitHub Repository 根目錄，Vercel 使用 `Other`、Root Directory 使用 `./`，直接 Deploy。

## Supabase 設定

1. 至 Supabase 建立免費 Project。
2. 開啟 SQL Editor，貼上並執行 `supabase-schema.sql`。
3. 在 Project Settings > API 複製 Project URL 與 anon public key。
4. 開啟網站，點右上角雲朵按鈕，貼上 URL 與 anon key。
5. 建立帳號並登入。若有開啟 Email confirmation，須先到信箱確認。

## 資料安全

資料表已啟用 Row Level Security。政策限制每位登入使用者只能讀寫自己的 `user_id` 資料。anon key 可以放在前端；請勿把 service role key 放入網頁。


## 自訂食譜匯入

- 可從手機相簿／相機選擇食譜截圖。
- 在匯入視窗中可直接貼上剪貼簿圖片。
- 圖片會在瀏覽器壓縮後，連同菜名、材料、步驟及標籤保存。
- 自訂食譜會加入菜單推薦候選，並隨 app_state 同步至 Supabase。
- 為避免中文 OCR 誤判，目前採用「截圖保存＋人工確認欄位」流程。
