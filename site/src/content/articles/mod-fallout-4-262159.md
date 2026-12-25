---
title: "头部与身体颜色匹配"
deck: "将每个NPC身体和手的肤色与他们的脸匹配。烘焙的FaceGen脸部和游戏染色的机身颜色常常不同;这个 F4SE 插件通过游戏中测量的带状物色，针对女性、男性和玩家进行校正。仅限颜色：不加贴图、网格或 ESP，不计帧费用。可从其 ini 开始即刻变奏。"
desk: 'mods'
kicker: '模组'
byline: ['yuangames-mods']
date: '2026-12-07'
hero: '../../assets/mods/mod-fallout-4-262159/cover.webp'
heroAlt: "辐射4模组《头部与身体颜色匹配》封面图"
heroCredit: "封面来源：3DM MOD站"
heroFocus: 'center'
format: 'brief'
featured: false
game: "game-fallout-4"
steamAppid: 377160
modAuthor: "mrtony"
sourceName: "3DM MOD站"
sourceUrl: "https://mod.3dmgame.com/mod/262159"
modVersion: "1.1.2"
sourceUpdatedAt: "2026-12-02"
downloadLinks: [{"type":"page","label":"本地下载","url":"https://dmod.3dmgame.com/static/upload/resource2/202612/22944021_378d86b094a9e9537b8a90b86fd333f2.zip","size":"342.24KB","version":"1.1.2"}]
descriptionParagraphs: ["前置：","Address Library for F4SE Plugins：https://www.nexusmods.com/fallout4/mods/47327?source_placement=requirements Fallout 4 Script Extender (F4SE)：https://www.nexusmods.com/fallout4/mods/42147?source_placement=requirements","头部与身体颜色匹配在","原版《辐射4》中，大多数NPC的脸和身体颜色并不相同：脸部是烘焙的面部生成纹理，身体是游戏实时染色的，两者很少一致。肤色较深的人更容易出现，比如皮肤苍白或灰色，脸色较暖。","这个 F4SE 插件会在源头修复这种颜色差异。它会根据游戏中在整个肤色范围内测量的校正带，校正每个NPC身体和手部的肤色，使其颜色与脸部匹配，适用于男性和女性。玩家会拥有自己的乐队，因为玩家的头像是现场制作的，而不是像NPC那样被烘焙出来的。","要求","你的游戏版本为 F4SE（1.10.163 版本：F4SE 0.6.23） F4SE插件地址库，包含你游戏版本的文件 游戏版本：一个DLL分别用于1.10.163（旧世代及降级游戏）、1.10.984（次世代）以及1.11.191或更高版本（周年纪念版）。1.1.2 版本在游戏中测试了 1.10.163 版本，运行在 F4SE 0.6.23 上;1.10.984 和 1.11.x 未在游戏中使用它进行测试（1.0.0 版本是在 1.11.240 上测试的）。","它的作用","每个NPC的身体和手都会根据肤色进行颜色校正，使其颜色与脸部一致。 男女分成的分区，在几十张脸上量度，从最深的色调到最苍白的。 玩家也有自己的戒指，这些戒指在你在角色菜单中更改外貌时也会套用。 头后（后颈）也遵循同样的校正，所以颜色在周围完全一致。 对原版的身体和贴图有效。没有纹理，没有网格，没有插件文件：没有任何东西被覆盖。 它只修复颜色。颈部的法线贴图、镜面或几何形状的差异不是它的职责，保持原样。","性能","：每帧工作仅限一次空检查。这个插件只做实际工作： 一次是在游戏数据加载时（整个NPC列表大约2毫秒）; 当NPC的3D被连接（进入单元格，NPC生成）; 当你按下重新装填键时，如果你把它打开。","配置","所有内容都位于 Data\\F4SE\\Plugins\\HeadBodyColorMatch.ini 中，每行都有注释： bEnabled：开启或关闭该插件。 fStrength：每次调整都进行调整（1.0 = 实际测量，0.0 = 原版）。 bIncludePlayer：也纠正玩家，或者让玩家单独行动。 ToneBand / ToneBandMale / ToneBandPlayer / ToneBandPlayerMale：按肤色范围进行的校正，适用于女性、男性和玩家。 Override.=R，G，B：针对单个NPC的手工调校修正，能击败带状物。 iReloadKey：默认关闭。把它设成一个键（121 = F10）进行实时调校：游戏运行时编辑 ini，按下键，周围的 NPC 会同步更新。","安装","使用你的模组管理器安装，或者将 F4SE 文件夹复制到 Data 文件夹中。卸载：卸载后，下次加载时原版颜色会恢复。游戏过程中创建的NPC（存储在你的存档中）会保留他们保存时的校正颜色。","可选文件：男性颈部镜面 一种为男性设计的纹理，与插件分开：将颈部身体的高光映射映射到面部，因此后颈和颈后不会比脸部更亮。它取代了原版的BaseMaleBody_s.dds，作为一个松散的锉刀;身体的其他部分保持原味。插件不需要它。如果已经有其他模组替换了男性身体贴图，那就跳过它。","兼容性","它能校正游戏的皮肤色调，所以应该适用于任何使用它的身体;它在原版机身上进行了测试。这些带子是在原版纹理上测量的：使用皮肤纹理替换器后，结果可能需要重新调音，而 ini 是可以现场调音的。 兼容任何在运行时不会改变身体肤色的系统。 自 1.1.1 版本起，它与其他挂钩相同游戏功能的 F4SE 插件并行运行;日志会先列出它发现的任何一个。 已知的原版问题：在角色菜单里快速滚动肤色可能会导致游戏崩溃。没有插件也会出现这种情况。 故障排除 该插件会向 Documents\\My Games\\Fallout4\\F4SE\\HeadBodyColorMatch.log 写入简短日志：版本、运行的游戏版本、读取的设置以及是否安装了挂钩。请将其附上任何错误报告。","制作人员","F4SE团队 meh321，用于地址库 CommonLibF4 作者"]
descriptionSourceUrl: "https://mod.3dmgame.com/mod/262159"
images: {"screenshots":["../../assets/mods/mod-fallout-4-262159/shot-1.webp"],"screenshotAlts":["辐射4模组《头部与身体颜色匹配》截图 1"]}
---
