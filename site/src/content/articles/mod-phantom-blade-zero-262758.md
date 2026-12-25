---
title: "【转载】影之刃零 解除低矮杂物卡脚并提高跨步高度"
deck: "解除木板、岩石、栖木、花盆、梯子等低矮地面物件的隐形碰撞卡脚问题，并将角色跨步高度从 50cm 提高到 80cm、可行走坡度从 55° 提高到 60°。不会改动悬崖、深水和场景边界屏障。"
desk: 'mods'
kicker: '模组'
byline: ['yuangames-mods']
date: '2026-12-15'
hero: '../../assets/mods/mod-phantom-blade-zero-262758/cover.webp'
heroAlt: "影之刃零模组《【转载】影之刃零 解除低矮杂物卡脚并提高跨步高度》封面图"
heroCredit: "封面来源：3DM MOD站"
heroFocus: 'center'
format: 'brief'
featured: false
game: "game-phantom-blade-zero"
steamAppid: 4115450
modAuthor: "FengYeLy"
sourceName: "3DM MOD站"
sourceUrl: "https://mod.3dmgame.com/mod/262758"
modVersion: "1.1"
sourceUpdatedAt: "2026-12-12"
downloadLinks: [{"type":"page","label":"No Stuck Feet.zip","url":"https://dmod.3dmgame.com/static/upload/resource2/202612/33137245_c23b44fc3506b405a2d272fb6a5d2cb1.zip","size":"0.01MB","version":"1.1"},{"type":"netdisk","label":"网盘","url":"https://pan.xunlei.com/s/VP8e-JbIEMuxliX9yQa6pc-GA1","code":"hgx3","size":"0.01MB","version":"1.1"}]
descriptionParagraphs: ["模组介绍","游戏中玩家角色的默认跨步高度约为 50cm，而自动翻越通常要到约 0.75m 才会触发，因此约 50～75cm 高的障碍物处于既不能跨过、又不会触发自动翻越的空白区间。半埋岩石、低矮路缘、台阶边缘和装饰杂物都可能阻挡角色。官方 1.0304629（11 月 28 日）补丁虽然改善了小石头、低矮台阶和缓坡上的移动，但这一限制仍然存在。","另一个问题来自地面物件自身过大的隐形碰撞体积。木板、栖木、花盆、梯子主体和小型静态网格体的碰撞范围可能大于可见模型；当角色胶囊体进入其中后，水平移动会从重叠状态开始，导致引擎拒绝移动。跳跃或闪避能够脱困，是因为它们改变了角色的起始位置，仅调整跨步参数无法解决此类碰撞问题。","功能特点","将玩家跨步高度从 50cm 提高到 80cm，使角色能够直接越过原本会卡住脚步的低矮障碍。","将可行走坡度从 55° 提高到 60°；60°也是游戏为 NPC 使用的坡度值，可减少缓坡阻挡移动的情况。","跨步高度和可行走坡度均采用“只升不降”的设置方式：如果游戏或其他 MOD 已设定更高数值，本模组不会将其降低。","在角色胶囊体周围进行 12 条短距离检测。当某个碰撞体积包围角色脚部或膝部、但未延伸到胸部时，将其识别为低矮地面碰撞并解除其对移动的阻挡。","被识别的低矮碰撞体积只会忽略 Pawn 通道，其他碰撞通道保持不变。解除状态持续到当前关卡结束，首次接触并解除后，后续经过该位置即可顺畅移动。","限制与保留内容","本模组不会修改以下对象：","BP_SplineWall 和 BP_DeepWaterBarrier，即悬崖与深水区域使用的官方场景边界墙。","PBZPlayableZoneVolume、PBZTeleportBlockVolume 和 PBZForceLedgeCheckVolume。","会包围角色至胸部高度的碰撞体积，例如真正的墙壁。","任何角色或怪物的胶囊碰撞，以及玩家自身的组件。","Pawn 以外的任何碰撞通道。","因此，悬崖、深水和场景边界处的空气墙仍会正常阻挡玩家，本模组不会解除这些安全边界。","安装方法","安装影之刃零专用 UE4SS。","将 PBZ_NoStuckFeet 文件夹解压到：","\\platform\\steam\\ue4ss\\Mods\\","安装完成后应存在以下文件：","...\\Mods\\PBZ_NoStuckFeet\\enabled.txt","...\\Mods\\PBZ_NoStuckFeet\\Scripts\\main.lua","启动游戏即可生效。本模组没有按键绑定，也没有游戏内菜单。","卸载方法","删除 PBZ_NoStuckFeet 文件夹即可。本模组不会写入存档，也不会修改游戏文件。"]
descriptionSourceUrl: "https://mod.3dmgame.com/mod/262758"
images: {"screenshots":["../../assets/mods/mod-phantom-blade-zero-262758/shot-1.webp"],"screenshotAlts":["影之刃零模组《【转载】影之刃零 解除低矮杂物卡脚并提高跨步高度》截图 1"]}
---
