---
title: "Tint Fix （更新）"
deck: "一个模组，当引擎在 FaceGen 生成时拒绝问题文件，因为纹理数组中的文件大小、BC 格式和 mipmap 不同，会将其转换大小、BC 格式和 mipmap 的 MIPMAP。"
desk: 'mods'
kicker: '模组'
byline: ['yuangames-mods']
date: '2026-12-07'
hero: '../../assets/mods/mod-fallout-4-257807/cover.webp'
heroAlt: "辐射4模组《Tint Fix （更新）》封面图"
heroCredit: "封面来源：3DM MOD站"
heroFocus: 'center'
format: 'brief'
featured: false
game: "game-fallout-4"
steamAppid: 377160
modAuthor: "MasterShrew"
sourceName: "3DM MOD站"
sourceUrl: "https://mod.3dmgame.com/mod/257807"
modVersion: "1.6"
sourceUpdatedAt: "2026-12-07"
downloadLinks: [{"type":"page","label":"本地下载","url":"https://dmod.3dmgame.com/static/upload/resource2/202612/22944021_1da831017473f89f621634547273f31f.zip","size":"424.51KB","version":"1.6"},{"type":"page","label":"本地下载","url":"https://dmod.3dmgame.com/static/upload/resource2/202609/_20260908110913_27299.zip","size":"419.70KB","version":"1.5"},{"type":"page","label":"本地下载","url":"https://dmod.3dmgame.com/static/upload/resource2/202608/_20260831105607_47959.zip","size":"418.71KB","version":"1.4"},{"type":"page","label":"本地下载","url":"https://dmod.3dmgame.com/static/upload/resource2/202608/_20260827110726_28224.zip","size":"417.43KB","version":"1.2"}]
descriptionParagraphs: ["11月22号更新： 版本 1.6 BC1-BC5 人脸数组：不匹配的纹理现在在同一个 FaceGen 通道内转换，因此脸部立即正确，无需刷新。 BC6H/BC7 面阵列：转换仍在后台运行，随后自动刷新一次播放器。 松散纹理：在检查兼容性时只读取 DDS 头部，而不是整个文件。 缓存：损坏的缓存文件现在会在删除和重建之前关闭。 内部代码清理，行为无变化。","9月7号更新： 版本 1.5 添加对AE 1.11.221的支持","8月30号更新： 版本 1.4 添加对AE 1.11.240的支持（未测试）","版本 1.3 修复了打开和读取BA2文件时出现的CTD","描述","Tint Fix 修复了一种特定的纹理兼容性问题，可能导致： 1.面部色泽不显现 2.纹身或化妆消失 3.棕色或深色脸（锈色脸）《","辐射4》用四种纹理阵列构建脸部：","遮罩","2.扩散 3.普通4 。镜面/光滑","这四个阵列可能使用不同的大小和格式。然而，每个单独数组内的纹理必须匹配该数组的大小、BC压缩格式和内部标志。纹理还必须有足够的MIP级别来满足数组。","例如，如果一个漫反射阵列是2048×2048 BC7，但纹身使用的是1024×1024 BC3的漫反射纹理，《辐射4》可能会拒绝纹身，纹身可能会消失，或者脸部可能会生锈。","Tint Fix 会监控 FaceGen 过程并检测不兼容的纹理。它读取游戏从松散文件或BA2归档中选择的源DDS，创建兼容的缓存副本，并将该副本提供给引擎。","需要转换时，它会在后台运行。当所有缓存文件准备好后，Tint Fix 通过引擎的原生 Reset3D 路径重建玩家的 3D。接下来的FaceGen流程使用修复后的纹理。如果 LooksMenu 打开，刷新会等到菜单关闭后才进行。","生成的纹理会缓存，重启游戏后可以重复使用。 缓存位置：Data\\Textures\\TintFixCache\\v1","Tint Fix 还纠正了玩家在加载存档时出现的罕见玩家 FaceGen 时序问题。","从主菜单加载存档时，没有现有的玩家3D。《辐射4》在构建初始玩家3D和FaceGen之前，会恢复玩家的存档外观数据。","在游戏过程中加载存档时，当前玩家的3D会导致游戏调用Reset3D，而保存的“charGenRace”、色调阵列和颜色尚未完全恢复。由于Head/Face工作是异步处理的，FaceGen可能会在修复完成前读取旧的或不完整的外观数据。这似乎是游戏内存档加载后罕见出现生锈脸部的原因之一。","Tint Fix 保留了最初的模型、皮肤和比例刷新阶段，但会延迟 Head/Face 刷新，直到玩家保存的外观数据恢复。引擎随后运行恢复后的画面FaceGen。","NPC使用不同的加载路径，且不共享一个安全的外观恢复点。因此，Tint Fix 提供了 tff 控制台命令，该命令请求选定的 NPC 只针对面部的 Reset3D。","如果NPC的脸部破损或变色，打开控制台，选择该NPC，输入：","'tff'","此请求为所选NPC进行仅面部的Reset3D。如果需要纹理修复，Tint Fix 会等待必要的缓存完成后，自动刷新该 NPC 的脸部。","所以......Tint Fix 和其他 Rusty Face Fix 模组有什么不同？ Tint Fix 采用三种针对性方法，而不是自动重建g每个角色：","它防止玩家的FaceGen在游戏内存档加载时使用不完整的外观数据。","它会自动将不兼容的 FaceGen 纹理转换为引擎所需的大小、格式、标志和 MIP 计数。","如果某个NPC的脸仍然破损或变色，在控制台中选择该NPC并输入“tff”，只刷新该NPC的脸。","“tff”命令直接内置在DLL中。它不需要其他任何模组。","安装说明","使用模组管理器安装 Tint Fix，或将 DLL 文件和 INI 文件放入 Data\\F4SE\\Plugins","主要功能","1.修复四个 FaceGen 纹理数组中的大小、BC 格式、纹理标志和 mip-count 不匹配。","支持安全类型BC1–BC7转换和DX10 DDS头部，包括BC6H和BC7。","兼容松散纹理和BA2档案，同时保留遮罩、颜色、法线和镜面数据。","使用有限制的后台工作者，自动限制 CPU 和内存，并可选覆盖 INI。","在所有所需缓存准备好后，自动通过引擎的 Reset3D 路径刷新玩家。NPC可以在后续的FaceGen更新中使用已完成的缓存。","Fallout 4 版本 1.10.163.0 F4SE 用于 Fallout 4 1.10.163 F4SE 插件地址库"]
descriptionSourceUrl: "https://mod.3dmgame.com/mod/257807"
images: {"screenshots":[],"screenshotAlts":[]}
---
