---
title: "凭虚御风——往来如风，来去自如，将闪避替换为移形"
deck: "本 MOD 将 Grim Dawn 默认的闪避技能替换为勋章增幅技能\"移形\"。替换后玩家开局即拥有强力瞬移能力（Teleport），无需装备勋章，无需练级，按默认闪避键位即可触发。"
desk: 'mods'
kicker: '模组'
byline: ['yuangames-mods']
date: '2026-11-29'
hero: '../../assets/mods/mod-grim-dawn-256670/cover.webp'
heroAlt: "邪恶黎明模组《凭虚御风——往来如风，来去自如，将闪避替换为移形》封面图"
heroCredit: "封面来源：3DM MOD站"
heroFocus: 'center'
format: 'brief'
featured: false
game: "game-grim-dawn"
steamAppid: 219990
modAuthor: "箬玉"
sourceName: "3DM MOD站"
sourceUrl: "https://mod.3dmgame.com/mod/256670"
modVersion: "1.0.0"
sourceUpdatedAt: "2026-07-25"
downloadLinks: [{"type":"page","label":"本地下载","url":"https://dmod.3dmgame.com/static/upload/resource2/202607/_20260725203343_10769.zip","size":"7.42KB","version":"1.0.0"}]
descriptionParagraphs: ["【MOD 简介】 本 MOD 将 Grim Dawn 默认的闪避技能（Evade，1.2 版本加入的滑步闪避） 替换为勋章增幅技能\"移形\"（Displacement，原 Ashes of Malmouth DLC 传奇勋章 Rune of Displacement 专属技能）。 替换后玩家开局即拥有强力瞬移能力（Teleport），无需装备勋章，无需练级， 按默认闪避键位（Default Evade Hotkey，通常为空格键）即可触发。","【MOD 参数】","技能名称：移形（Displacement）","位移距离（Wave Distance）：30 米","原版 Evade：10 米","原版 Displacement：17 米","冷却时间（Skill Cooldown Time）：5.0 秒","原版 Evade：3.0 秒","原版 Displacement：3.2 秒","能量消耗（Skill Mana Cost）：0","原版 Evade：0","原版 Displacement：120","传送动画（Skill Special Animation）：Teleport（瞬移，替代原版滑步）","HUD 图标：Displacement 圆形符文图标（Round Bitmap）","【替换原理】 采用\"内容替换法\"（Content Replacement）： 保留原版 defaultevade.dbr 文件名与路径（引擎硬编码 Evade 键位指向该路径）， 将文件内容完整替换为 teleport_d212.dbr（Displacement 技能原始数据）。 按键触发时，引擎自动加载新内容，实现技能替换。 HUD 按钮视觉保持原位（仍显示 Evade 按钮位置），但加载 Displacement 的 圆形符文图标，按键直接触发瞬移。","【DLC 依赖】","Ashes of Malmouth DLC（Displacement 技能数据来源）","Forgotten Gods DLC（rune 物品系统依赖）","【安装方法】 ———————————————————————————————— 方式一：主线剧情模式（Main Game Mode，推荐） ————————————————————————————————","将 displacement-replace-evade.arz 重命名为 database.arz","放置到游戏目录的 mods 文件夹下：","完整路径（路径示例，请按你的 Steam 安装位置调整）： Steam\\steamapps\\common\\Grim Dawn\\mods\\database.arz","Steam 库 → 右键 Grim Dawn → 属性 → 启动选项（Launch Options）","添加启动参数（Launch Parameter）：","/basemods","启动游戏，进入主线剧情即生效","———————————————————————————————— 方式二：自定义游戏模式（Custom Game Mode） ————————————————————————————————","将 displacement-replace-evade 文件夹完整复制到 mods 目录下：","完整路径： Steam\\steamapps\\common\\Grim Dawn\\mods\\displacement-replace-evade\\database\\displacement-replace-evade.arz","启动游戏 → 主菜单 → 自定义游戏（Custom Game）→ MOD 选项中勾选启用","创建自定义游戏角色即可使用","【卸载方法】 -主线剧情模式： ·删除mods\\database.arz文件 ·移除Steam启动选项中的/basemods参数 ·重启游戏即恢复原版Evade -自定义游戏模式： ·MOD选项中取消勾选即可 ·或直接删除mods\\displacement-replace-evade\\文件夹","【兼容性】 -不修改原版database.arz（完全可逆，Steam验证完整性不受影响） -与其他MOD共存时，需合并打包到同一database.arz （/basemods机制只加载一个database.arz，路径硬编码）","【联机说明（Multiplayer）】 -主机（Host）装本MOD：生效，客机（Client）可看到瞬移效果 -客机不装本MOD强行连接：需在options.txt设置： skipCompatibilityChecks=true -推荐所有玩家均部署本MOD以获得最佳体验","【致谢】 -CrateEntertainment：GrimDawn游戏本体 -GrimDawn社区：MOD制作经验与工具支持 -arzedit-GUI：第三方打包工具","【反馈与支持】 如遇问题或建议，请在发布渠道留言。"]
descriptionSourceUrl: "https://mod.3dmgame.com/mod/256670"
images: {"screenshots":[],"screenshotAlts":[]}
---
