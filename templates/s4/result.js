window.FINANCE_CASE_RESULT = {
  id:'s4', module:{tabLabel:'风险扫描与监测预警'},
  case:{title:'场景2-澄明银行资产负债管理',industry:'银行资产负债管理',period:'D0—D360 · 30/360'},
  dependsOn:['s1','s2','s3'],
  sections:[['overview','三项目标总览'],['sensitivity','NII 与 EVE 敏感度'],['stress','情景与压力测试'],['cash','提款融资与现金流'],['monitor','监测预警与应对']]
    .map(([id,title])=>({id,title,blocks:[{type:'risk'}]}))
};
