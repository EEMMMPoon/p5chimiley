# 句子小工房：GitHub → Vercel 版本

這個版本可以直接上傳GitHub，再由Vercel顯示網站。它保留原有48題重組句子、錯題本和本機學習紀錄，亦有「每日閱讀」及「每日7題」。每日閱讀約500字，篇後只有4條思考問題，不用填答案。每日7題固定基本2題、進階3題、挑戰2題；新內容會經過格式驗證與歷日語序去重，不是舊題洗牌。

**先部署網站，就能試用包內的2026-12-07真實內容；完成第三節設定後，才會每天生成新內容。這份包本身不代表已在你的GitHub或Vercel帳戶上線。** 未生成某天的內容時，網站會如實顯示尚未準備，並可查看過往日期。

## 一、把原始碼放到GitHub

1. 解壓縮ZIP。開啟GitHub並建立新的repository，例如`juzip5`；建議選Private，先不要建立README或.gitignore。
2. 將解壓後資料夾**裡面的檔案**放到repository根目錄。根目錄應直接看到`package.json`、`vercel.json`、`client`與`.github`，不要在外面再套一層`juzip5-vercel`資料夾。
3. 使用GitHub Desktop或Git上傳最完整，因為`.github`是隱藏資料夾。若用GitHub網頁的「Add file → Upload files」，先確認檔案總覽有`.github/workflows/daily-content.yml`和`pnpm-lock.yaml`；如果沒有，再補上這些檔案。ZIP不能當成程式檔案直接上傳後期待自動解壓。
4. 提交到預設分支，通常是`main`。不要上傳`node_modules`、`dist`或填妥的`.env`；包內已排除這些檔案。

網站不需要MySQL、不需要Manus帳戶登入，也不需要在Vercel設定AI金鑰。小朋友的答題紀錄只留在她使用的瀏覽器，不會提交回GitHub。

## 二、讓Vercel顯示網站

在Vercel選「Add New → Project」，連接GitHub後匯入剛建立的repository。若找不到Private repository，先給Vercel讀取該repository的權限。[1]

Root Directory選repository根目錄，**不是`client`**。Framework Preset選Vite；Install Command是`pnpm install --frozen-lockfile`，Build Command是`pnpm build`，Output Directory是`dist`，Node.js版本選22.x。包內`vercel.json`已寫好這些設定和六個頁面的直達路由。[1]

按Deploy。等Vercel的正式部署顯示Ready後，再開它提供的網址。應能使用首頁48題。到「每日閱讀」或「每日7題」選2026-12-07，便能查看包內內容。如果當天尚未有資料，頁面不會把舊文章當成今天。

`.daily-state`只有生成呼叫的帳本，不在網站公開資料夾裡。Vercel略過建置腳本會避免只更新帳本時作不必要重建；若無法可靠判斷上一部署，則保守照常建置。[4]

## 三、設定每天自動更新

你需要自己的OpenAI API帳戶及API金鑰。ChatGPT與API是分開計費的系統；部分合資格訂閱可能提供API優惠額度，但仍須在你的API帳戶確認可用模型、額度與用量限制。[6] 這個包不含或沿用任何Manus平台私人金鑰。

### 1. 在GitHub保存你的AI設定

到repository的「Settings → Secrets and variables → Actions」。在**Secrets**新增`OPENAI_API_KEY`，值是你自己產生的API金鑰。不要貼到原始碼、Issue、README或任何`VITE_`環境變數。

在**Variables**新增`AI_MODEL`，值必須是你自己API帳戶可用、支援Chat Completions及JSON Schema的文字模型完整ID。程式不會假定Manus的模型ID能在外部帳戶使用；生成前會先向你的`/models`目錄核對，模型不存在就停止，不會偷偷替換模型。[5]

`DAILY_END_DATE`可以不填，預設是香港日期2028-12-07；可設另一個`YYYY-MM-DD`日期。到期後不再呼叫AI及觸發部署，但GitHub工作流程本身仍需你手動Disable才能完全停止執行。

進階設定可以先不填：`AI_BASE_URL`預設`https://api.openai.com/v1`，`AI_TOKEN_PARAM`預設`max_completion_tokens`，`AI_REASONING_EFFORT`預設不傳。只有你的模型文件確定支援時才填推理強度；不同供應商參數並不通用。這個版本主要為直接OpenAI API設計，不能把任意模型ID或代理網址填入就假定兼容。

### 2. 建立Vercel Deploy Hook

到Vercel專案的「Settings → Git → Deploy Hooks」，建立例如`Daily Content`的Hook，綁定GitHub的預設分支。複製其完整HTTPS URL。[2]

回GitHub「Settings → Secrets and variables → Actions」，在**Secrets**新增`VERCEL_DEPLOY_HOOK`，值填剛才的URL。這個URL本身有觸發部署的權力，應當作密碼，不可寫進程式或公開分享。程式只接受Vercel官方`api.vercel.com`的Deploy Hook URL。[2]

### 3. 允許內容提交並試跑

在GitHub「Settings → Actions → General」允許本repository執行Actions及允許的Node/pnpm工作流程。在「Workflow permissions」允許Read and write permissions；如果組織政策禁止寫入，工作流程無法保存內容，必須先由管理員調整。請勿建立可繞過保護分支的個人token來代替；若預設分支要求所有變更必須PR，應為此學習App使用適合自動內容提交的獨立repository。

到「Actions → Daily content → Run workflow」，選預設分支並執行。2026-12-07的內容已經是ready，所以在同一天試跑不會再次付費生成；可確認工作流程讀取、設定及建置，但不能把這次跳過生成視為已驗證你的AI金鑰。第一個尚未準備內容的日期執行後，應有新內容檔案和呼叫帳本提交；若格式失敗，會顯示失敗狀態，不會發布假內容。

請查看GitHub該次執行的結果，再到Vercel確認最新部署Ready。Hook被接受只代表已排入部署工作，**不等於網站已成功更新**。如果Hook設定有誤，修正後再次Run workflow；已ready的內容和已記錄的AI次數不會清零或重做。

### 更新時間與呼叫上限

工作流程每天UTC01:35，即香港09:35開始，預留生成及部署時間，目標香港10:00可用。GitHub排程可能延遲，極端高負載可能不執行，Vercel建置亦可能排隊，不能保證每天準時10:00。只會在預設分支執行；公開repository連續60天沒有活動可能被GitHub停用排程，因此建議Private並定期留意Actions。[3]

正常每天兩次AI生成：一篇文章及一組7題。每項每天最多兩次，格式修復也計算在內，所以兩項合計最多四次。供應商錯誤不會無限重試；中斷後重新執行亦保留呼叫次數。每次付費請求前，GitHub runner會先提交呼叫預約，提交失敗便不呼叫AI。已ready的內容不會被新執行覆寫。

如果當天一項成功、另一項失敗，成功內容和真實失敗狀態都會保存及嘗試部署，該次Actions仍會明確標示失敗，方便你發現問題。別刪除`.daily-state`帳本來反覆重試，否則會破壞每日呼叫上限。請定期檢查供應商帳單與預算提醒。

AI API費用依你選擇的模型及實際tokens計算，與Manus的費率不同。GitHub Actions及Vercel亦依你的帳戶方案及用量計費；本指南不承諾免費、固定月費或兩年零維護。模型停用、API欠費、repository權限變動或服務中斷，都可能讓某天沒有新內容。

## 四、學習紀錄與網址變更

網站毋須登入，仍使用原App相同的本機儲存格式。**原Manus網址的紀錄不會自動搬到Vercel新網址**，因為瀏覽器把不同網域的localStorage分開。這個匯出版未新增進度搬移工具；需要查舊紀錄時請保留原網站網址，新網站會從自己的紀錄開始。不同瀏覽器、裝置或清除網站資料也不會自動同步。

公開網站內容是文章和題目，不是小朋友的答題紀錄。不要把她的本機紀錄加入`client/public/data`，也不要把AI金鑰寫進前端。

## 五、本機開發與維護

安裝Node.js 22後，在repository根目錄執行：

```sh
corepack enable
corepack prepare pnpm@10.18.0 --activate
pnpm install --frozen-lockfile
pnpm dev
```

`pnpm check`檢查型別，`pnpm test`執行純函數、靜態資料讀取與模擬生成測試，`pnpm build`產生`dist`。這些命令不需要AI金鑰，不會付費生成內容。

如要在自己的電腦查模型目錄或手動生成，將`.env.example`複製為`.env`並只填你自己的API設定，再使用Node.js的環境檔載入方式：

```sh
node --env-file=.env --import tsx scripts/check-model.ts
node --env-file=.env --import tsx scripts/generate-daily.ts
```

模型目錄查詢不會生成文字，預設只列模型ID；加上`--check`會核對已填的`AI_MODEL`。直接OpenAI請求的completion上限為閱讀4800 tokens、練習6200 tokens，包含推理與可見輸出；實際費用依你的模型定價與用量。手動生成會使用你的API額度，並保存本機呼叫帳本；之後仍需提交內容到GitHub才會出現在Vercel。不要同時在本機及GitHub執行同一天的生成，否則不同工作副本的帳本不會自行同步。GitHub自動工作流程已設串行執行，避免同repository的排程與手動執行互相覆蓋。

若要停用自動更新，在GitHub「Actions → Daily content」選Disable workflow。要撤銷部署Hook，從Vercel刪除它，並刪除GitHub的`VERCEL_DEPLOY_HOOK`secret。取消AI自動更新不會刪除網站或歷日文章。

## References

[1]: https://vercel.com/docs/frameworks/frontend/vite "Vite on Vercel"
[2]: https://vercel.com/docs/deploy-hooks "Vercel Deploy Hooks"
[3]: https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows "GitHub Actions events and schedule"
[4]: https://vercel.com/kb/guide/how-do-i-use-the-ignored-build-step-field-on-vercel "Vercel Ignored Build Step"
[5]: https://platform.openai.com/docs/api-reference/models/list "OpenAI models list"
[6]: https://help.openai.com/en/articles/9039756-managing-billing-for-chatgpt-and-the-api-platform "Separate ChatGPT and API billing"
