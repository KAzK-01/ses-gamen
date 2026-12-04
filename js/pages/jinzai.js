// 人材DB：検索。#/jinzai/メールID なら詳細
import { searchPage } from "./search.js";
import { detailPage } from "./detail.js";

export async function render(box, { sb }, id) { return id ? detailPage(box, sb, "人材", id) : searchPage(box, sb, "人材"); }
