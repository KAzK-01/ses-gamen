// 案件DB：検索。#/anken/メールID なら詳細
import { searchPage } from "./search.js";
import { detailPage } from "./detail.js";

export async function render(box, { sb }, id) { return id ? detailPage(box, sb, "案件", id) : searchPage(box, sb, "案件"); }
