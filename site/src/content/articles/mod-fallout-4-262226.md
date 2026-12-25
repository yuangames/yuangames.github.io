---
title: "喷气背包防坠制动器"
deck: "下落时发射喷气背包，它会平稳制挡坠落，然后像起飞后一样继续飞行：轻柔着陆、悬停或再次爬升，具体取决于喷气背包。普通装甲的动力装甲或喷气背包改装。还修复了缓慢下坠导致喷气背包跳起和刹车后坠落伤害的问题。F4SE 插件，无 ESP。1.10.163、1.10.980+ 和 1.11.x。"
desk: 'mods'
kicker: '模组'
byline: ['yuangames-mods']
date: '2026-12-07'
hero: '../../assets/mods/mod-fallout-4-262226/cover.webp'
heroAlt: "辐射4模组《喷气背包防坠制动器》封面图"
heroCredit: "封面来源：3DM MOD站"
heroFocus: 'center'
format: 'brief'
featured: false
game: "game-fallout-4"
steamAppid: 377160
modAuthor: "Quoteproxy"
sourceName: "3DM MOD站"
sourceUrl: "https://mod.3dmgame.com/mod/262226"
modVersion: "v1.1.0"
sourceUpdatedAt: "2026-12-03"
downloadLinks: [{"type":"page","label":"本地下载","url":"https://dmod.3dmgame.com/static/upload/resource2/202612/1225643_507097a74d618021ee0c45d76de06c08.7z","size":"165.33KB","version":"v1.1.0"}]
descriptionParagraphs: ["更新日志： 版本 1.1.0 支持《辐射4》1.10.163和1.10.980+版本。1.11.x 版本没有任何变化，所以没必要更新。","作者语： Jetpack Fall Brake F4SE 插件。没有ESP，存档里也没有任何记录。随时添加或删除它。","它的作用 在原版中，在坠落时发射喷气背包并不会减缓坠落速度。你会以同样的速度不断下坠，直到撞到地面。这既适用于动力装甲喷气背包，也适用于普通装甲的喷气背包改装。","使用这个插件时，在下落时发射喷气背包可以平稳地制止坠落。刹车后，喷气背包会像起飞后一样继续飞行。起飞、爬升以及喷气背包的推力设置都没有改变。","哪一个是我的？ 每个喷气背包的刹车都一样。之后会发生什么取决于你的喷气背包。正常起飞后握住它，看看它会有什么反应： 你最终会沉下去（默认设置为原版，Better Jetpack Type 1，长期使用喷气背包）：它先刹车，然后慢慢沉下去。再轻点一次以再次刹车。 你只能停留在一个高度（更好的喷气背包类型2和3）：坠落停止，你悬停。 你继续爬升（飞行喷气背包、改良喷气背包飞行模型、无限喷气背包）：它刹车，然后爬升回来。 在游戏中测试过飞行喷气背包、动力装甲喷气背包以及普通装甲喷气背包（Armorsmith Extended、MS-06F喷气背包）。其他例子是根据每个模组的默认设置和插件自身的代码计算出来的。","它解决了什么 在空中射击只会保持速度。强初始点射每次起飞仅发射一次。之后，喷气背包的推力只能抵消或更少的重力（原版和大多数喷气背包模组），所以你会一直下坠。插件会添加平滑的刹车，缓慢进入正常起飞速度，然后将喷气背包交还给游戏。 缓慢的坠落则被忽略。游戏只会在超过10米/秒时，把你的真实坠落速度传给喷气背包。再慢一点，喷气背包会从0或你放开时的速度重新开始，然后你会直接跳起来。插件能通过任何坠落速度，所以每次坠落都以同样平滑的方式制止。 刹车并不会让着陆变得更软。坠落损伤计入从起点起的整个落差，即使你踩刹车到平稳着陆后也是如此。用插件时，它会跟着你的着陆速度，所以软着陆是安全的选择。动力装甲本身就不受坠落伤害;这对普通装甲的喷气背包改装很重要。","可选文件：第一人称，空中不落地。 第一人称视角下落动画会在大约2.3秒后自行落地。长时间的喷气背包飞行和长时间的坠落在空中时到达了它：镜头俯冲，你听到着陆声。","可选文件只移除了三个第一人称行为文件中的自动落地（MTBehavior.hkx、GunBehavior.hkx、MeleeBehavior.hkx，各一个字节）。真实着陆和以前一样。有插件或不带插件都能正常运行。这三个文件在 1.10.163、1.10.984 和 1.11.240 中是相同的，因此它都能兼容。 如果有其他模组替换了这三个文件中的任一个（你的模组管理器显示文件冲突），就跳过它。 像所有松散文件一样，它需要归档失效（bInvalidateOlderFiles=1 和 sResourceDataDirsFinal= 在 Fallout4Custom.ini 中的 [Archive] 下）。大多数模组设置已经有这个功能，Vortex和MO2也能帮你设置。","配置 ：设置在 Data\\F4SE\\Plugins\\JetpackFallBrake.ini 中，游戏启动时读取：","需求 [General] bEnabled=1 ; 0 = vanilla (nothing installed) bRealFallSpeed=1 ; 1 = every fall starts from the real fall speed, 0 = the game's 10 m/s rule fClimbSpeed=-1 ; speed the brake eases into (units/s), -1 = the speed of a takeoff fBrakeAccel=3000 ; strongest acceleration against a fast fall (units/s^2, gravity is about 687) fEaseSpeed=1500 ; larger = a gentler, longer transition fThrustRampTime=0.1 ; how fast the push builds up (s) bFallDamageFromSpeed=1 ; 1 = fall damage follows the landing speed, 0 = the game's rule","《辐射4》1.10.163（次世代更新之前）、1.10.980+ 或 1.11.x 你的游戏版本使用 F4SE：1.10.163 为 0.6.23,1.10.980+ 和 1.11.x 为 0.7.x","兼容性 在游戏中测试版本为 1.11.240（F4SE 0.7.9）、1.10.984（F4SE 0.7.2）和 1.10.163（F4SE 0.6.23）。 其他版本：每个补丁都会先查找它预期的游戏代码，日志里会显示应用了什么代码。 改变喷气背包设置的喷气背包模组是有效的：插件会从游戏中读取它们。 如果其他插件已经修改了同样的代码，那部分会被跳过，日志也会显示这一点。","安装/卸载 使用你的模组管理器安装。随时卸载。","日志写入 Documents\\MyGames\\Fallout4\\F4SE\\JetpackFallBrake.log。","制作人员 F4SE团队，为F4SE而设。 上述喷气背包模组的作者，他们的设定被用于示例。"]
descriptionSourceUrl: "https://mod.3dmgame.com/mod/262226"
images: {"screenshots":["../../assets/mods/mod-fallout-4-262226/shot-1.webp","../../assets/mods/mod-fallout-4-262226/shot-2.webp","../../assets/mods/mod-fallout-4-262226/shot-3.webp"],"screenshotAlts":["辐射4模组《喷气背包防坠制动器》截图 1","辐射4模组《喷气背包防坠制动器》截图 2","辐射4模组《喷气背包防坠制动器》截图 3"]}
---
