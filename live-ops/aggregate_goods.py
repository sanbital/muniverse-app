"""Summarize a Muniverse paid goods export without saving customer rows."""

from __future__ import annotations

import collections
import json
import re
import sys
from io import BytesIO

import openpyxl


def tally(path: str) -> dict:
    worksheet = openpyxl.load_workbook(path, read_only=True, data_only=True).active
    rows = worksheet.iter_rows(values_only=True)
    header = next(rows)
    required = ("주문번호", "상품명", "옵션명", "수량", "주문상태", "배송지 국가코드")
    columns = {name: header.index(name) for name in required}
    products = collections.defaultdict(
        lambda: {
            "domestic": 0,
            "overseas": 0,
            "unknown": 0,
            "orders": set(),
            "options": collections.defaultdict(lambda: {"domestic": 0, "overseas": 0}),
        }
    )
    completed_rows = 0
    for row in rows:
        if row[columns["주문상태"]] != "결제완료":
            continue
        completed_rows += 1
        name = str(row[columns["상품명"]] or "").strip()
        order_id = str(row[columns["주문번호"]] or "").strip()
        if not name or not order_id:
            raise ValueError("결제완료 행의 상품명 또는 주문번호 누락")
        quantity = int(row[columns["수량"]])
        if quantity <= 0:
            raise ValueError(f"{name}: 수량 오류")
        country = str(row[columns["배송지 국가코드"]] or "").strip().upper()
        region = "domestic" if country == "KR" else "overseas" if country else "unknown"
        item = products[name]
        item[region] += quantity
        item["orders"].add(order_id)
        option_text = str(row[columns["옵션명"]] or "").strip()
        if name.startswith("[빨간나무 리워드 Rewards 1]"):
            parts = [x.strip() for x in option_text.split(" / ")]
            parsed = [re.fullmatch(r"(.+)\((\d+)\)", part) for part in parts]
            if not all(parsed):
                raise ValueError("리워드 1 아티스트 옵션 형식 오류")
            option_units = sum(int(match.group(2)) for match in parsed)
            if option_units != quantity:
                raise ValueError("리워드 1 옵션 수량 불일치")
            if region != "unknown":
                for match in parsed:
                    item["options"][match.group(1).strip()][region] += int(match.group(2))
        elif region != "unknown":
            item["options"][option_text or "기본 옵션"][region] += quantity

    result = {}
    for name, item in products.items():
        options = [
            {"name": label, **values, "total": sum(values.values())}
            for label, values in item["options"].items()
        ]
        options.sort(key=lambda x: (-x["total"], x["name"]))
        result[name] = {
            "domestic": item["domestic"],
            "overseas": item["overseas"],
            "unknown": item["unknown"],
            "total": item["domestic"] + item["overseas"] + item["unknown"],
            "orders": len(item["orders"]),
            "options": options,
        }
        if item["unknown"] == 0 and sum(x["total"] for x in options) != result[name]["total"]:
            raise ValueError(f"{name}: 옵션 합계 불일치")
    return {"completed_rows": completed_rows, "products": result}


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("Usage: aggregate_goods.py GOODS_EXPORT.xlsx")
    source = BytesIO(sys.stdin.buffer.read()) if sys.argv[1] == "-" else sys.argv[1]
    print(json.dumps(tally(source), ensure_ascii=True))

