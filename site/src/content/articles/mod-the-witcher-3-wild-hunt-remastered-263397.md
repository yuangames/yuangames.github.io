---
title: "【转载】巫师3：狂猎 智能威胁识别自动涂剑油"
deck: "为《巫师3》次世代 4.04+及重制版 5.0打造的独立自动涂剑油模组。通过实时威胁扫描、锁定目标与首领优先级判断敌人类别，并根据当前拔出的钢剑或银剑自动选择、替换正确剑油，绕过游戏内置自动涂油功能的判断故障。"
desk: 'mods'
kicker: '模组'
byline: ['yuangames-mods']
date: '2026-12-22'
hero: '../../assets/mods/mod-the-witcher-3-wild-hunt-remastered-263397/cover.webp'
heroAlt: "巫师3：狂猎 — 重制版模组《【转载】巫师3：狂猎 智能威胁识别自动涂剑油》封面图"
heroCredit: "封面来源：3DM MOD站"
heroFocus: 'center'
format: 'brief'
featured: false
game: "game-the-witcher-3-wild-hunt-remastered"
steamAppid: 292030
modAuthor: "ares0027"
sourceName: "3DM MOD站"
sourceUrl: "https://mod.3dmgame.com/mod/263397"
modVersion: "1.0.14"
sourceUpdatedAt: "2026-12-21"
downloadLinks: [{"type":"page","label":"Auto Apply Oils Reborn.zip","url":"https://dmod.3dmgame.com/static/upload/resource2/202612/33137245_c7c37c2948187b59b0f79e5f30896668.zip","size":"0.08MB","version":"1.0.14"},{"type":"netdisk","label":"网盘","url":"https://pan.xunlei.com/s/VP9N2o0efTOqMAzNLmXmflqyA1","code":"43mk","size":"0.08MB","version":"1.0.14"}]
descriptionParagraphs: ["模组介绍","Auto Apply Oils Reborn 是经典自动涂剑油模组的独立重制版本，面向《巫师3：狂猎》重制版 Update 5.0+与次世代版 Patch 4.04+。它不会依赖 CDPR 在玩法/辅助功能设置中提供的原生“自动涂油”选项，而是通过基于 @wrapMethod 的独立脚本系统工作。","原生选项可能出现未能涂油、遭遇多个敌人时判断混乱、拔出武器后没有响应，以及受内部状态标记异常影响等问题。本模组会以高频威胁雷达实时评估敌对实体、计算威胁密度，并结合锁定目标、首领和当前武器，在战斗开始时为正确的剑涂上相应剑油。","功能特点","动态威胁扫描：战斗期间每秒扫描一次指定范围内的敌人；默认半径为 30 米，可在菜单中调整为 15～50 米。","锁定目标优先：软锁定或硬锁定某个敌人时，立即优先采用该目标的怪物类别，不再优先考虑周围普通敌人。","首领优先判断：首领和小首领可以覆盖常规敌群的数量统计，避免大量杂兵干扰剑油选择；此功能可单独开关。","混合敌群判断：同时遭遇多个类别的敌人时，为数量占多数的主要威胁选择剑油；数量相同时，以敌人与杰洛特的距离决定优先级。","银剑分类识别：拔出银剑时，只判断食腐生物、妖灵、残物、吸血鬼、元素生物、龙兽、诅咒生物、类虫生物、食人魔和混合兽等怪物类别。","钢剑分类识别：拔出钢剑时，只判断人类/非人类和野兽；前者使用吊死鬼之毒，狼、熊、黑豹等野兽使用野兽油。","避免涂错武器：不会把吊死鬼之毒涂到银剑上，也不会把怪物类剑油涂到钢剑上。","自动替换现有剑油：启用后，例如从水鬼战斗转入恶魔战斗时，会把食腐生物油自动更换为残物油。关闭后会保留剑上已有的油，只有当前剑油次数耗尽、武器恢复为无涂层状态后才会涂上新油。","独立设置菜单：可在 Options → Gameplay → Mods → Auto Apply Oils Reborn 中调整全部选项。","HUD 通知：可开启或关闭屏幕提示，并把显示时长设为 1～8 秒。","无原版脚本覆盖：不修改 r4Player.ws、playerWitcher.ws 或其他核心文件，通常不需要 Script Merger，即使安装了大量模组也不例外。","性能控制：扫描采用受限频率的脉冲计时器与提前退出判断，以避免持续执行不必要的检查。","设置说明","在 Options → Gameplay → Mods → Auto Apply Oils Reborn 中提供以下选项：","Enable Auto Apply Oils：自动涂剑油总开关，可设为 ON 或 OFF。","Auto-Replace Existing Oil：是否允许替换当前生效的剑油，可设为 ON 或 OFF。","Prioritize Boss Enemies：是否让首领覆盖常规敌群判断，可设为 ON 或 OFF。","Hostile Scan Range：敌对目标扫描半径，可在 15～50 米之间调整，默认 30 米。","Show HUD Toast Notifications：是否显示 HUD 屏幕提示，可设为 ON 或 OFF。","Notification Duration：HUD 提示持续时间，可在 1～8 秒之间调整。","控制台命令","打开调试控制台并按 ~，可以使用以下命令：","aao_testoils：立即向杰洛特的物品栏加入全部 36 种剑油，包括普通、强化和高等版本，用于测试。","aao_clearoils：清除银剑与钢剑上的现有剑油涂层，并移除对应的剑油状态增益。","aao_status：在控制台输出当前威胁雷达诊断信息，包括已扫描的敌人、已装备武器和锁定目标。","兼容性与限制","完整支持并已测试《巫师3：狂猎》重制版 Update 5.0+。","完整支持《巫师3：狂猎》次世代版 Patch 4.04+。","与炼金技能树中的“固定配方”技能兼容，包括该技能提供的永久剑油涂层效果。","与 Unlimited Oil Charges 等无限剑油次数模组兼容。","不兼容旧世代 Classic 1.31/1.32，因为模组需要次世代脚本注解。","模组完全绕过 CDPR 的原生自动涂油选项，不依赖其内部状态标记。","安装说明","使用 Vortex Mod Manager","通过 Mod Manager Download 按钮下载模组。","在 Vortex 中启用模组并执行部署。","手动安装","下载并解压 zip 压缩包。","将压缩包中的 mods 和 bin 文件夹直接复制到游戏根目录 The Witcher 3/，安装后应存在以下目录和文件：","The Witcher 3/mods/modAutoApplyOils/","The Witcher 3/bin/config/r4game/user_config_matrix/pc/modAutoApplyOils.xml","The Witcher 3/bin/config/base/modAutoApplyOils.ini","次世代版 4.04+与重制版 5.0 会自动识别 XML 菜单，无需编辑 filelist。","启动游戏，进入 Options → Gameplay → Mods → Auto Apply Oils Reborn 配置所需选项。"]
descriptionSourceUrl: "https://mod.3dmgame.com/mod/263397"
images: {"screenshots":["../../assets/mods/mod-the-witcher-3-wild-hunt-remastered-263397/shot-1.webp"],"screenshotAlts":["巫师3：狂猎 — 重制版模组《【转载】巫师3：狂猎 智能威胁识别自动涂剑油》截图 1"]}
---
