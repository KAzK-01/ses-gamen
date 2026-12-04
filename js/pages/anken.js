// 案件DB：一覧（コックピットの案件タブと同じ）。#/anken/メールID なら詳細
import { listPage } from "./dblist.js";
import { detailPage } from "./detail.js";

export async function render(box, { sb }, id) { return id ? detailPage(box, sb, "案件", id) : listPage(box, sb, "案件"); }
