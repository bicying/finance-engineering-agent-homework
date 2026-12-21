window.FINANCE_CASE_RESULT = {
  "id": "s1",
  "case": {
    "title": "场景2-澄明银行资产负债管理",
    "industry": "银行资产负债管理",
    "period": "D0–D360"
  },
  "module": {
    "tabLabel": "资产负债与目标梳理",
    "summary": "资产负债与目标梳理",
    "features": [
      "NII / EVE / 当日现金",
      "五个情景参数",
      "逐期现金流"
    ]
  },
  "sections": [
    {
      "id": "alm",
      "title": "资产负债与目标梳理",
      "description": "按题设与预设假设进行情景演示，金额单位为十亿美元。",
      "blocks": [
        {
          "type": "alm",
          "intro": "三口径不可互换：一年 NII（利息收入−利息支出）、EVE（资产与负债含工具价值折现后的净值）、当天可用现金。参数可拖动，图表随之重算。",
          "components": [
            {
              "type": "table",
              "id": "s1_targets",
              "title": "1｜检验目标与阈值（口径先行）",
              "bind": "common",
              "wide": true,
              "columns": [
                {
                  "key": "indicator",
                  "name": "检验目标"
                },
                {
                  "key": "definition",
                  "name": "口径定义"
                },
                {
                  "key": "threshold",
                  "name": "阈值"
                },
                {
                  "key": "base_status",
                  "name": "基准状态"
                },
                {
                  "key": "live",
                  "name": "当前测算（随参数）"
                },
                {
                  "key": "source",
                  "name": "来源"
                }
              ],
              "rowKey": "indicator",
              "rowsField": "targets",
              "interactions": [
                "highlight",
                "drill"
              ]
            },
            {
              "type": "table",
              "id": "s1_conventions",
              "title": "2｜共同测算约定",
              "bind": "common",
              "wide": true,
              "columns": [
                {
                  "key": "conv",
                  "name": "约定项"
                },
                {
                  "key": "text",
                  "name": "输入口径"
                },
                {
                  "key": "impact",
                  "name": "对本次梳理的影响"
                }
              ],
              "rowKey": "conv",
              "rowsField": "conventions",
              "interactions": [
                "highlight"
              ]
            },
            {
              "type": "controls",
              "id": "s1_controls",
              "title": "3｜情景参数（拖动即重算下方图表、现金流表与测算列）",
              "wide": true,
              "note": "当前：可用资源 {{available_b}} − D0 提款 {{d0_withdrawal_b}} ＝ 当日缺口 {{gap_b}}\n{{rate_shock_bp}} bp：资产利息变动 {{nii_asset_b}}　负债利息变动 {{nii_liab_b}}　一阶 NII 影响 {{nii_first_order_b}}（负号＝NII 下降）\n提款后存款 {{deposit_total_after_b}} ＝ 有息 96 ＋ 无息 {{deposit_noninterest_after_b}}\n季初浮动利率 L ＝ {{l_float_pct}}%：Aᵢ {{a_q}}　Bᵢ {{b_m}}／月　Cᵢ {{c_q}}",
              "items": [
                {
                  "key": "d0_withdrawal_b",
                  "name": "D0 支付提款",
                  "widget": "slider",
                  "min": 0,
                  "max": 79,
                  "step": 1,
                  "default": 40,
                  "unit": "十亿美元",
                  "affects": [
                    "s1_funding_mix",
                    "s1_targets",
                    "s1_cashflow_matrix"
                  ],
                  "formula": {
                    "gap_b": "Math.max(0, d0_withdrawal_b - cash_b - confirmed_funding_b)",
                    "available_b": "cash_b + confirmed_funding_b",
                    "funding_stack_base_b": "[deposit_interest_bearing_b, deposit_noninterest_b - d0_withdrawal_b, short_debt_b, book_equity_b]",
                    "funding_stack_withdrawn_b": "[0, d0_withdrawal_b, 0, 0]",
                    "deposit_noninterest_after_b": "deposit_noninterest_b - d0_withdrawal_b",
                    "deposit_total_after_b": "deposit_interest_bearing_b + deposit_noninterest_b - d0_withdrawal_b",
                    "post_withdrawal_assets_b": "asset_total_b - d0_withdrawal_b",
                    "principal_net_b": "50 - d0_withdrawal_b - 19"
                  }
                },
                {
                  "key": "rate_shock_bp",
                  "name": "利率变化幅度",
                  "widget": "slider",
                  "min": -200,
                  "max": 300,
                  "step": 25,
                  "default": 200,
                  "unit": "bp",
                  "affects": [
                    "s1_repricing_gap",
                    "s1_targets",
                    "s1_cashflow_matrix"
                  ],
                  "formula": {
                    "nii_asset_b": "asset_repricing_b * rate_shock_bp / 10000",
                    "nii_liab_b": "liab_repricing_b * rate_shock_bp / 10000",
                    "nii_first_order_b": "(asset_repricing_b - liab_repricing_b) * rate_shock_bp / 10000",
                    "repricing_net_gap_b": "asset_repricing_b - liab_repricing_b"
                  }
                },
                {
                  "key": "l_float_pct",
                  "name": "季初浮动利率 L",
                  "widget": "slider",
                  "min": 1.5,
                  "max": 8,
                  "step": 0.25,
                  "default": 3,
                  "unit": "%",
                  "affects": [
                    "s1_cashflow_matrix"
                  ],
                  "formula": {
                    "a_q": "13.75 * (l_float_pct / 100 + 0.01)",
                    "b_m": "8 * (l_float_pct / 100 - 0.01)",
                    "c_q": "4.75 * l_float_pct / 100",
                    "float_net_q": "0.3775 - 15 * l_float_pct / 100",
                    "l_shock_pct": "l_float_pct + rate_shock_bp / 100",
                    "float_net_q_shock": "0.3775 - 15 * (l_float_pct + rate_shock_bp / 100) / 100",
                    "float_net_y_shock": "4 * (0.3775 - 15 * (l_float_pct + rate_shock_bp / 100) / 100)",
                    "float_delta_q": "-15 * rate_shock_bp / 10000",
                    "float_delta_y": "-60 * rate_shock_bp / 10000"
                  }
                },
                {
                  "key": "confirmed_funding_b",
                  "name": "已落实 T+0 融资",
                  "widget": "slider",
                  "min": 0,
                  "max": 40,
                  "step": 5,
                  "default": 0,
                  "unit": "十亿美元",
                  "affects": [
                    "s1_targets"
                  ],
                  "formula": {
                    "gap_b": "Math.max(0, d0_withdrawal_b - cash_b - confirmed_funding_b)",
                    "available_b": "cash_b + confirmed_funding_b"
                  }
                },
                {
                  "key": "cash_b",
                  "name": "期初可动用现金",
                  "widget": "slider",
                  "min": 0,
                  "max": 30,
                  "step": 5,
                  "default": 15,
                  "unit": "十亿美元",
                  "affects": [
                    "s1_targets"
                  ],
                  "formula": {
                    "gap_b": "Math.max(0, d0_withdrawal_b - cash_b - confirmed_funding_b)",
                    "available_b": "cash_b + confirmed_funding_b"
                  }
                }
              ]
            },
            {
              "type": "table",
              "id": "s1_asset_terms",
              "title": "4｜资产端明细（D0 提款前，十亿美元）",
              "bind": "common",
              "wide": false,
              "columns": [
                {
                  "key": "item",
                  "name": "资产项目"
                },
                {
                  "key": "amount_b",
                  "name": "金额"
                },
                {
                  "key": "yield_text",
                  "name": "收益与付息"
                },
                {
                  "key": "principal_text",
                  "name": "本金回收或变现"
                }
              ],
              "rowKey": "item",
              "rowsField": "asset_terms",
              "interactions": [
                "highlight",
                "drill"
              ]
            },
            {
              "type": "chart",
              "id": "s1_asset_mix",
              "title": "5｜资产端构成（十亿美元）",
              "widget": "bar",
              "wide": false,
              "bind": "common",
              "x": [
                "现金",
                "长期固定证券",
                "较短期证券",
                "固定贷款",
                "浮动贷款"
              ],
              "sub": [
                "可用于 D0 付款",
                "D2520 到期",
                "D360 到期|T+1 变现",
                "D360 到期",
                "D1080 到期"
              ],
              "series": [
                {
                  "name": "账面金额",
                  "field": "asset_amount_b",
                  "color": "#3a4a6a"
                }
              ],
              "interactions": [
                "type-switch",
                "drill"
              ]
            },
            {
              "type": "table",
              "id": "s1_funding_terms",
              "title": "6｜负债、权益与提款安排（D0 提款前，十亿美元）",
              "bind": "common",
              "wide": false,
              "columns": [
                {
                  "key": "item",
                  "name": "项目"
                },
                {
                  "key": "amount_b",
                  "name": "金额"
                },
                {
                  "key": "rate_text",
                  "name": "利率及付息安排"
                },
                {
                  "key": "principal_text",
                  "name": "本金与支付条件"
                }
              ],
              "rowKey": "item",
              "rowsField": "funding_terms",
              "interactions": [
                "highlight",
                "drill"
              ]
            },
            {
              "type": "chart",
              "id": "s1_funding_mix",
              "title": "7｜D0 提款后负债权益构成（十亿美元）",
              "widget": "bar",
              "wide": false,
              "bind": "common",
              "stack": true,
              "x": [
                "有息企业存款",
                "无息企业存款",
                "浮动短债",
                "账面权益"
              ],
              "sub": [
                "Li−1%|季初定息",
                "提款前 79",
                "Li|D360 到期",
                "会计余额|非 EVE"
              ],
              "note": "无息存款柱＝提款后留存 {{deposit_noninterest_after_b}} ＋ D0 已提款 {{d0_withdrawal_b}} ＝ 提款前 {{deposit_noninterest_b}}\n提款后：存款 {{deposit_total_after_b}}（96＋{{deposit_noninterest_after_b}}）＋短债 19＋权益 16＝资产 {{post_withdrawal_assets_b}}",
              "series": [
                {
                  "name": "提款后留存",
                  "field": "funding_stack_base_b",
                  "color": "#3a4a6a"
                },
                {
                  "name": "D0 已提款",
                  "field": "funding_stack_withdrawn_b",
                  "color": "#c9a44c"
                }
              ],
              "interactions": []
            },
            {
              "type": "chart",
              "id": "s1_repricing_gap",
              "title": "8｜重定价敞口：资产 55 对负债 115，净缺口 −60（D0 提款前，十亿美元）",
              "widget": "bar",
              "wide": true,
              "bind": "common",
              "stack": true,
              "x": [
                "重定价资产",
                "不重定价资产",
                "重定价负债",
                "不重定价负债"
              ],
              "sub": [
                "浮动贷款 55|季初定息",
                "长期证券 90|较短期 30＋固定 20",
                "短债 19＋有息存款 96|季初定息",
                "无息存款 79|不重定价"
              ],
              "note": "重定价负债 ＝ 浮动短债 {{liab_repricing_debt_b}} ＋ 有息存款 {{liab_repricing_deposit_b}} ＝ {{liab_repricing_b}}；重定价资产 ＝ 浮动贷款 {{asset_repricing_b}}\n净缺口 {{repricing_net_gap_b}}（55−115）；{{rate_shock_bp}} bp 下资产利息变动 {{nii_asset_b}}、负债利息变动 {{nii_liab_b}}，一阶 NII 影响 {{nii_first_order_b}}（十亿美元／年，仅作方向与量级指示） 上述为年化敏感度。若 Q1 已定息、冲击从 Q2 起生效，年内三季的浮息净额变动合计为 3 ×（{{float_delta_q}}）。",
              "series": [
                {
                  "name": "浮动贷款（季重设）",
                  "field": "repricing_asset_float_b",
                  "color": "#3a4a6a"
                },
                {
                  "name": "固定利率资产（不重设）",
                  "field": "repricing_asset_fixed_b",
                  "color": "#6b7898"
                },
                {
                  "name": "浮动短债（季重设）",
                  "field": "repricing_liab_debt_b",
                  "color": "#c9a44c"
                },
                {
                  "name": "有息存款（季重设）",
                  "field": "repricing_liab_deposit_b",
                  "color": "#4a5878"
                },
                {
                  "name": "无息存款（不重设）",
                  "field": "repricing_liab_nib_b",
                  "color": "#9aa3bd"
                }
              ],
              "interactions": []
            },
            {
              "type": "matrix",
              "id": "s1_cashflow_matrix",
              "title": "9｜未来一年固定与浮动现金流（+ 收入／− 支出，十亿美元）",
              "bind": "common",
              "wide": true,
              "labelName": "现金流项目",
              "subTitle": "D0—D360，按 30/360 列示付款时点。D0 本金支出随提款参数更新，浮动利息按 Aᵢ、Bᵢ、Cᵢ 列示。",
              "colGroups": [
                {
                  "name": "期初",
                  "span": 1
                },
                {
                  "name": "第一季度",
                  "span": 3
                },
                {
                  "name": "第二季度",
                  "span": 3
                },
                {
                  "name": "第三季度",
                  "span": 3
                },
                {
                  "name": "第四季度",
                  "span": 3
                }
              ],
              "cols": [
                "D0",
                "D30",
                "D60",
                "D90",
                "D120",
                "D150",
                "D180",
                "D210",
                "D240",
                "D270",
                "D300",
                "D330",
                "D360"
              ],
              "rows": [
                {
                  "group": "固定金额",
                  "label": "本金收入",
                  "hint": "到期回收：证券 30＋贷款 20",
                  "cells": [
                    "",
                    "",
                    "",
                    "",
                    "",
                    "",
                    "",
                    "",
                    "",
                    "",
                    "",
                    "",
                    "+50"
                  ]
                },
                {
                  "group": "固定金额",
                  "label": "本金支出",
                  "hint": "D0 提款｜D360 短债 19",
                  "cells": [
                    "−{{d0_withdrawal_b}}",
                    "",
                    "",
                    "",
                    "",
                    "",
                    "",
                    "",
                    "",
                    "",
                    "",
                    "",
                    "−19"
                  ]
                },
                {
                  "group": "固定金额",
                  "label": "长期证券票息",
                  "hint": "90 × 2% ÷ 12",
                  "cells": [
                    "",
                    "+0.15",
                    "+0.15",
                    "+0.15",
                    "+0.15",
                    "+0.15",
                    "+0.15",
                    "+0.15",
                    "+0.15",
                    "+0.15",
                    "+0.15",
                    "+0.15",
                    "+0.15"
                  ]
                },
                {
                  "group": "固定金额",
                  "label": "较短期证券票息",
                  "hint": "30 × 2% ÷ 2",
                  "cells": [
                    "",
                    "",
                    "",
                    "",
                    "",
                    "",
                    "+0.30",
                    "",
                    "",
                    "",
                    "",
                    "",
                    "+0.30"
                  ]
                },
                {
                  "group": "固定金额",
                  "label": "固定贷款利息",
                  "hint": "20 × 3% ÷ 4",
                  "cells": [
                    "",
                    "",
                    "",
                    "+0.15",
                    "",
                    "",
                    "+0.15",
                    "",
                    "",
                    "+0.15",
                    "",
                    "",
                    "+0.15"
                  ]
                },
                {
                  "group": "浮动利息",
                  "label": "浮动贷款：Aᵢ",
                  "hint": "Aᵢ ＝ 13.75(Lᵢ＋1%)，季末收",
                  "cells": [
                    "",
                    "",
                    "",
                    "+A₁",
                    "",
                    "",
                    "+A₂",
                    "",
                    "",
                    "+A₃",
                    "",
                    "",
                    "+A₄"
                  ]
                },
                {
                  "group": "浮动利息",
                  "label": "有息存款：Bᵢ",
                  "hint": "Bᵢ ＝ 8(Lᵢ−1%)，按月付",
                  "cells": [
                    "",
                    "−B₁",
                    "−B₁",
                    "−B₁",
                    "−B₂",
                    "−B₂",
                    "−B₂",
                    "−B₃",
                    "−B₃",
                    "−B₃",
                    "−B₄",
                    "−B₄",
                    "−B₄"
                  ]
                },
                {
                  "group": "浮动利息",
                  "label": "浮动短债：Cᵢ",
                  "hint": "Cᵢ ＝ 4.75Lᵢ，季末付",
                  "cells": [
                    "",
                    "",
                    "",
                    "−C₁",
                    "",
                    "",
                    "−C₂",
                    "",
                    "",
                    "−C₃",
                    "",
                    "",
                    "−C₄"
                  ]
                }
              ],
              "note": "1. 本金变动（十亿美元）｜D0 支付无息企业存款提款 {{d0_withdrawal_b}}。D360 收回较短期证券 30 和固定贷款 20，偿还浮动短债 19，当日净流入 31。\n2. 每季度浮动利息净额（十亿美元）｜Aᵢ − 3Bᵢ − Cᵢ = 13.75(Lᵢ + 1%) − 3 × 8(Lᵢ − 1%) − 4.75Lᵢ = 0.3775 − 15Lᵢ（Lᵢ 按小数代入）。当前 Lᵢ = {{l_float_pct}}%，四个季度各为 {{float_net_q}}。 S2 的加息情景从 Q2 季初生效，Q1 仍使用已锁定的基准利率。"
            },
            {
              "type": "table",
              "id": "s1_mismatch",
              "title": "10｜四类错配清单（含金额）",
              "bind": "common",
              "wide": true,
              "columns": [
                {
                  "key": "type",
                  "name": "错配类型"
                },
                {
                  "key": "desc",
                  "name": "表现"
                },
                {
                  "key": "items",
                  "name": "涉及科目"
                },
                {
                  "key": "source",
                  "name": "来源"
                }
              ],
              "rowKey": "type",
              "rowsField": "mismatch",
              "interactions": [
                "highlight",
                "drill"
              ]
            },
            {
              "type": "table",
              "id": "s1_pending",
              "title": "11｜待人工确认事项（高影响置顶）",
              "bind": "common",
              "wide": true,
              "columns": [
                {
                  "key": "no",
                  "name": "#"
                },
                {
                  "key": "item",
                  "name": "待确认事项"
                },
                {
                  "key": "tag",
                  "name": "类型"
                },
                {
                  "key": "impact",
                  "name": "影响（若与假设不符）"
                },
                {
                  "key": "action",
                  "name": "确认方式／责任人"
                }
              ],
              "rowKey": "no",
              "rowsField": "pending",
              "interactions": [
                "highlight"
              ]
            }
          ],
          "data": {
            "common": {
              "caseName": "场景2·ALM 问题与目标界定（口径＋账簿＋交互参数）",
              "unit": "十亿美元",
              "calendar": "30/360：每月 30 天、每季 90 天，暂不调整节假日",
              "asset_total_b": 210,
              "liab_total_b": 194,
              "book_equity_b": 16,
              "funding_total_b": 210,
              "post_withdrawal_assets_b": 170,
              "cash_b": 15,
              "d0_withdrawal_b": 40,
              "confirmed_funding_b": 0,
              "available_b": 15,
              "gap_b": 25,
              "deposit_interest_bearing_b": 96,
              "deposit_noninterest_b": 79,
              "deposit_noninterest_after_b": 39,
              "deposit_total_after_b": 135,
              "short_debt_b": 19,
              "rate_shock_bp": 200,
              "l_float_pct": 3,
              "a_q": 0.55,
              "b_m": 0.16,
              "c_q": 0.1425,
              "float_net_q": -0.0725,
              "l_shock_pct": 5,
              "float_net_q_shock": -0.3725,
              "float_net_y_shock": -1.49,
              "float_delta_q": -0.3,
              "float_delta_y": -1.2,
              "principal_net_b": -9,
              "asset_repricing_b": 55,
              "liab_repricing_b": 115,
              "liab_repricing_debt_b": 19,
              "liab_repricing_deposit_b": 96,
              "repricing_net_gap_b": -60,
              "nii_asset_b": 1.1,
              "nii_liab_b": 2.3,
              "nii_first_order_b": -1.2,
              "nii_limit_b": 2,
              "eve_limit_b": 8,
              "asset_amount_b": [
                15,
                90,
                30,
                20,
                55
              ],
              "asset_amount_b_detail": {
                "现金": {
                  "可动用现金 15，不计息、扣除费用与受限资金后可付": 15
                },
                "长期固定证券": {
                  "年票息 2%、每月收息 0.15，D2520 到期": 90
                },
                "较短期证券": {
                  "年票息 2%、D180 与 D360 各收息 0.30，D360 到期": 30
                },
                "固定贷款": {
                  "年利率 3%、每季收息 0.15，D360 到期": 20
                },
                "浮动贷款": {
                  "Li+1%、季初定息、季末收息，D1080 到期": 55
                }
              },
              "funding_stack_base_b": [
                96,
                39,
                19,
                16
              ],
              "funding_stack_withdrawn_b": [
                0,
                40,
                0,
                0
              ],
              "repricing_asset_float_b": [
                55,
                0,
                0,
                0
              ],
              "repricing_asset_fixed_b": [
                0,
                140,
                0,
                0
              ],
              "repricing_liab_debt_b": [
                0,
                0,
                19,
                0
              ],
              "repricing_liab_deposit_b": [
                0,
                0,
                96,
                0
              ],
              "repricing_liab_nib_b": [
                0,
                0,
                0,
                79
              ],
              "targets": [
                {
                  "indicator": "付款安全",
                  "definition": "D0 支付提款；后续各付款截止时点实际可用现金不得为负",
                  "threshold": "可用现金 ≥ 0",
                  "base_status": "突破",
                  "live": "可用 {{available_b}}｜缺口 {{gap_b}}",
                  "source": "〔T〕",
                  "detail": {
                    "当天可用资源": "现金 15 ＋ 已落实融资 0",
                    "D0 提款": "40（滑块可调）",
                    "缺口算式": "max(0, 提款 − 可用资源)",
                    "处置": "T+0 融资或资产置换；卖券 T+1 不计入当天"
                  }
                },
                {
                  "indicator": "一年 NII",
                  "definition": "利息收入 − 利息支出，1 年（30/360），较同一方案基准情景",
                  "threshold": "降幅 ≤ 2",
                  "base_status": "待确认",
                  "live": "一阶 {{nii_first_order_b}}（{{rate_shock_bp}} bp）",
                  "source": "〔T〕",
                  "detail": {
                    "一阶算式": "（重定价资产 − 重定价负债）× 冲击 ÷ 10000 ＝ （55−115）×2%",
                    "剩余缓冲": "0.8（阈值 2 − 影响 1.2）",
                    "未含简化项": "季度重设时点错位、30/360 分摊、提款后资产置换",
                    "判定权": "留待 s3 定价测算"
                  }
                },
                {
                  "indicator": "EVE",
                  "definition": "资产与负债（含工具价值）未来现金流按适用估值假设折现的净经济价值，较同一方案基准情景",
                  "threshold": "降幅 ≤ 8",
                  "base_status": "待确认",
                  "live": "待 s3 测算（缺曲线与行为期限）",
                  "source": "〔T〕",
                  "detail": {
                    "关键假设": "存款行为期限、曲线插值（须覆盖 7 年与每月）",
                    "现状": "曲线与折现假设尚未给定",
                    "与账面权益区别": "16 为会计余额，不是折现净值"
                  }
                }
              ],
              "conventions": [
                {
                  "conv": "计息日历",
                  "text": "30/360：每月 30 天、每季 90 天，暂不调整节假日",
                  "impact": "季息 0.15×4＝0.60、半年 0.30×2＝0.60，可按年化 2% 校验"
                },
                {
                  "conv": "现金",
                  "text": "现金不计息",
                  "impact": "现金 15 只进支付能力，不产生 NII"
                },
                {
                  "conv": "成本与资金",
                  "text": "利息、保费、手续费、卖券损益分别列示，不重复使用资金",
                  "impact": "卖券所得不得同时充当保费与缺口补足"
                },
                {
                  "conv": "排除项",
                  "text": "暂不计税费、衍生品保证金、信用估值调整；卖出期权的支付义务仍须计入",
                  "impact": "后续引入 Cap／Floor 须单独计权利金与行权支付"
                }
              ],
              "asset_terms": [
                {
                  "item": "现金",
                  "amount_b": 15,
                  "yield_text": "不计息",
                  "principal_text": "扣除受限资金后可付 D0",
                  "detail": {
                    "年化收益": "0",
                    "对 NII 贡献": "无",
                    "对 EVE 贡献": "折现后即面值 15"
                  }
                },
                {
                  "item": "长期固定证券",
                  "amount_b": 90,
                  "yield_text": "2% 固定，每月 0.15",
                  "principal_text": "D2520 到期，本年无本金回流",
                  "detail": {
                    "年化利息": "1.8（0.15×12）",
                    "剩余期限": "7 年",
                    "变现": "未约定提前出售"
                  }
                },
                {
                  "item": "较短期证券",
                  "amount_b": 30,
                  "yield_text": "2% 固定，D180／D360 各 0.30",
                  "principal_text": "D360 到期；提前卖 T+1",
                  "detail": {
                    "年化利息": "0.6（0.30×2）",
                    "剩余期限": "1 年",
                    "变现时效": "T+1，不可用于 D0 支付"
                  }
                },
                {
                  "item": "固定贷款",
                  "amount_b": 20,
                  "yield_text": "3% 固定，每季 0.15",
                  "principal_text": "D360 到期 20",
                  "detail": {
                    "年化利息": "0.6（0.15×4）",
                    "剩余期限": "1 年",
                    "变现": "未约定提前收回"
                  }
                },
                {
                  "item": "浮动贷款",
                  "amount_b": 55,
                  "yield_text": "Li＋1%，季初定息",
                  "principal_text": "D1080 到期，不提前偿还",
                  "detail": {
                    "年化利息": "按 Li+1% 逐季计",
                    "剩余期限": "3 年",
                    "关键约束": "不因提款提前偿还，缺口只能靠融资或卖券"
                  }
                }
              ],
              "funding_terms": [
                {
                  "item": "有息企业存款",
                  "amount_b": 96,
                  "rate_text": "Li−1%，季初定息，按月付息",
                  "principal_text": "可随时提款；行为期限待定",
                  "detail": {
                    "重定价": "季初随 Li 调整，契约上满额传导",
                    "现金影响": "利息按月流出行内",
                    "待确认": "行为期限与沉淀率"
                  }
                },
                {
                  "item": "无息企业存款",
                  "amount_b": 79,
                  "rate_text": "不计息",
                  "principal_text": "D0 提款 {{d0_withdrawal_b}}，余 {{deposit_noninterest_after_b}}",
                  "detail": {
                    "D0 提款": "40（滑块可调）",
                    "提款后余额": "39",
                    "重定价": "不重定价，加息不增加付息"
                  }
                },
                {
                  "item": "浮动短债",
                  "amount_b": 19,
                  "rate_text": "Li，季初定息，季末付息",
                  "principal_text": "D360 偿还 19",
                  "detail": {
                    "重定价": "季初满额重设",
                    "到期": "D360（1 年内）",
                    "再融资风险": "加息后滚动成本上升"
                  }
                },
                {
                  "item": "账面权益",
                  "amount_b": 16,
                  "rate_text": "不按债务计息",
                  "principal_text": "非到期偿还本金",
                  "detail": {
                    "口径": "会计余额，非 EVE",
                    "对 NII": "无利息成本",
                    "对支付": "不可用于 D0 付款"
                  }
                }
              ],
              "mismatch": [
                {
                  "type": "D0 流动性错配",
                  "desc": "基准情景 D0 要支付无息存款提款 40，只有现金 15、已落实 T+0 融资 0，当日缺口 25。较短期证券最快 T+1 变现，赶不上 D0 付款。",
                  "items": "无息企业存款、可动用现金、较短期证券",
                  "source": "〔I〕",
                  "detail": {
                    "当前情景": "提款 {{d0_withdrawal_b}}，现金 {{cash_b}}，已落实 T+0 融资 {{confirmed_funding_b}}，当日缺口 {{gap_b}}。"
                  }
                },
                {
                  "type": "浮动利息收付错配",
                  "desc": "浮息资产本金 55，浮息负债本金 115，相差 60。有息存款每月付息，浮动贷款到季末才收息，浮动短债也在季末付息。基准利率下季度净额虽接近零，季内仍要先支付前两个月的存款利息。",
                  "items": "浮动贷款 55、有息企业存款 96、浮动短债 19",
                  "source": "〔I〕",
                  "detail": {
                    "季度净额（十亿美元）": "Aᵢ − 3Bᵢ − Cᵢ。当前 L = {{l_float_pct}}%，每季度净额 {{float_net_q}}。",
                    "季内时点": "D30、D60 先付存款利息，D90 才收到第一笔浮动贷款利息。"
                  }
                },
                {
                  "type": "重定价错配",
                  "desc": "每季初随利率重设的资产为 55，负债为 115，净重定价缺口 −60。若双方按合同口径同步、等幅重设，加息 200 bp 时负债利息年化增加 2.3，高于资产利息增加的 1.1，一年 NII 的一阶影响为 −1.2。",
                  "items": "季初重设的浮动贷款 55、有息企业存款 96、浮动短债 19",
                  "source": "〔I〕",
                  "detail": {
                    "当前冲击": "利率变化 {{rate_shock_bp}} bp，一年 NII 的一阶影响为 {{nii_first_order_b}} 十亿美元。",
                    "关键假设": "有息存款和浮动短债按合同口径传导，实际存款利率传导幅度有待验证。"
                  }
                },
                {
                  "type": "本金期限错配",
                  "desc": "存款 175 可随时提款，短债 19 在 D360 到期。资产中长期固定证券 90 到 D2520、浮动贷款 55 到 D1080 才收回本金，一年内合同约定的本金回收仅 50，且集中在 D360。",
                  "items": "存款 175、浮动短债 19、长期固定证券 90、浮动贷款 55、较短期证券 30、固定贷款 20",
                  "source": "〔I〕",
                  "detail": {
                    "D360 本金收付": "收回较短期证券 30 和固定贷款 20，偿还浮动短债 19，当日净流入 31。",
                    "待验证": "存款实际留存期限及短债到期续作能力。"
                  }
                }
              ],
              "pending": [
                {
                  "no": 1,
                  "item": "EVE 的存款行为期限与估值假设（曲线插值、折现口径、工具价值范围）",
                  "tag": "〔T〕",
                  "impact": "存款久期短于资产久期时加息下 EVE 降幅扩大，可能突破 ≤8；假设不同则结论不可比",
                  "action": "向 ALCO／风险计量索取 EVE 模型假设与曲线"
                },
                {
                  "no": 2,
                  "item": "D0 缺口 25 的补足方式：T+0 融资是否可得、条件与到账时效",
                  "tag": "〔T〕",
                  "impact": "无 T+0 融资则付款安全即时突破；有足额 T+0 融资则流动性结论反转",
                  "action": "索取融资候选清单（额度／利率／初始费／抵押）"
                },
                {
                  "no": 3,
                  "item": "证券市价、变现折价与结算时效（较短期 30 可提前出售）",
                  "tag": "〔T〕",
                  "impact": "折价出售使缺口扩大、生息资产下降，NII 同步走低",
                  "action": "索取估值表与交易结算规则"
                },
                {
                  "no": 4,
                  "item": "一年 NII 的「同一方案基准情景」是否含 D0 提款后的资产置换",
                  "tag": "〔I〕",
                  "impact": "基准不含置换则降幅被低估，≤2 的达标判定失真",
                  "action": "与 ALCO 确认基准口径书面化"
                },
                {
                  "no": 5,
                  "item": "D0 现金流曲线构造：须同时覆盖 7 年期限与每月付息频率",
                  "tag": "〔T〕",
                  "impact": "曲线未覆盖 7 年或按月节点，EVE 折现与 NII 分摊均不可靠",
                  "action": "索取 D0 曲线、节点与插值方法"
                },
                {
                  "no": 6,
                  "item": "有息存款 Li−1% 的执行刚性（季初定息是否足额传导）",
                  "tag": "〔I〕",
                  "impact": "若传导不足，重定价负债小于 115，NII 降幅收窄甚至转正",
                  "action": "查存款定价条款与历史执行数据"
                },
                {
                  "no": 7,
                  "item": "季初浮动利率 L 的各季差异（现假设四季同值 {{l_float_pct}}%）",
                  "tag": "〔I〕",
                  "impact": "各季 L 不同会使浮动净额在季度间摆动，全年数不完全等于 4×单季",
                  "action": "索取 D0 基准曲线与各季定息日"
                },
                {
                  "no": 8,
                  "item": "排除项是否进入：税费、衍生品保证金、CVA、卖出期权支付义务",
                  "tag": "〔T〕",
                  "impact": "一旦引入卖出期权，行权支付须计入现金流，改变缺口与 EVE",
                  "action": "确认后续阶段工具清单与计费规则"
                }
              ]
            },
            "schemes": {}
          }
        }
      ]
    }
  ]
};
