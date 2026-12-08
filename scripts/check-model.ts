import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkModel, listModelIds } from "../server/reading/generate";

async function main() {
  try {
    const args = process.argv.slice(2);
    if (args.length > 1 || (args.length === 1 && !["--list", "--check"].includes(args[0]))) {
      console.error("用法：pnpm models:list 只列ID；pnpm models:list --check 驗證已選AI_MODEL。");
      process.exitCode = 1;
      return;
    }
    if (args[0] === "--check") {
      await checkModel();
      console.log("AI_MODEL 已列於自己的API模型目錄；未呼叫付費生成，未驗證生成參數相容性。");
    } else {
      const ids = await listModelIds();
      for (const id of ids) console.log(id);
      console.log("以上僅為自己的API目錄ID，並非token/reasoning/JSON相容性或付費生成測試。");
    }
  } catch {
    console.error("模型目錄檢查未完成。請檢查 AI_KEY_SOURCE=user、自有金鑰、模型及API設定；未輸出原始回覆或金鑰。");
    process.exitCode = 1;
  }
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) void main();
