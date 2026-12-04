// 人材DB：一覧（コックピットの人材タブ＋自社PP と同じ）。#/jinzai/メールID なら詳細
import { listPage } from "./dblist.js";
import { detailPage } from "./detail.js";

export async function render(box, { sb }, id) { return id ? detailPage(box, sb, "人材", id) : listPage(box, sb, "人材"); }
