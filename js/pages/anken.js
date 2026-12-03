// 案件DB（段階①：検索。一覧・詳細・マッチ相手は段階②）
import { searchPage } from "./search.js";

export async function render(box, { sb }) { searchPage(box, sb, "案件"); }
