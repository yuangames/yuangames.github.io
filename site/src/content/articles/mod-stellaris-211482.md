---
title: "群星自用BGM包模板，支持一键添加BGM，附Python一键执行程序"
deck: "蠢驴的群星自带BGM听腻了怎么办？自己整一个，自带一键转换/添加程序"
desk: 'mods'
kicker: '模组'
byline: ['yuangames-mods']
date: '2026-12-07'
hero: '../../assets/mods/mod-stellaris-211482/cover.webp'
heroAlt: "群星模组《群星自用BGM包模板，支持一键添加BGM，附Python一键执行程序》封面图"
heroCredit: "封面来源：3DM MOD站"
heroFocus: 'center'
format: 'brief'
featured: false
game: "game-stellaris"
steamAppid: 281990
modAuthor: "jxb12306"
sourceName: "3DM MOD站"
sourceUrl: "https://mod.3dmgame.com/mod/211482"
modVersion: "1.5"
sourceUpdatedAt: "2026-09-13"
downloadLinks: [{"type":"page","label":"本地下载","url":"https://dmod.3dmgame.com/static/upload/resource2/202609/_20260913104723_27465.7z","size":"12.21MB","version":"1.5"},{"type":"page","label":"本地下载","url":"https://dmod.3dmgame.com/static/upload/resource2/202411/8890736_20241127210026_81044.7z","size":"13.48MB","version":"1.3"},{"type":"page","label":"本地下载","url":"https://dmod.3dmgame.com/static/upload/resource2/202505/8890736_20250506224814_79994.7z","size":"13.48MB","version":"1.4"}]
descriptionParagraphs: ["IMPORTANT NOTE：","转载声明/Reprint Statement：","本帖谢绝转载！仅发布于3DM MOD站。 This post is forbidden to be reproduced without authorization.","使用须知/Instructions for Use：","折腾群星的MOD也要求有一定的基础知识，请自行利用搜索引擎，AI等方式了解。 Editing mods for Stellaris also requires a certain level of basic knowledge. Please use search engines, AI, and other methods to understand on your own.","更新历史/Update history：","2026年9月13日 10:40:00 Update1.5: 新增自动管理资产文件的功能，现在程序可以自动识别mod路径下的ogg音乐文件，并自动同步资产文件，简单来说，现在可以自由删除不想听的音乐啦!!! 2024年5月6日 22:45:00 Update1.4: 移除descriptor.mod与ugc_mysoundtrack.mod文件中对游戏版本的判定，没想到群星都到4.0大版本了哈哈哈，这改的也太多了...... 2024年11月27日 20:56:00 Update1.3: 新增对AudioTrans.ini配置错误的异常处理(改代码5分钟，配环境半小时，OLED真的不适合看代码......) 2024年7月27日 22:48:00 Update1.2: 修复启动器报该MOD仅在另一版本游戏中可用的警告 2024年7月15日 23:28:00 Update1.1: 移除Python配置章节，理论上--onefile编译后的不需要运行环境，需要的话再说...... 2024年7月14日 16:50:00 Update1.0: 初版。突然又空虚了，想起最近沉迷群星，折腾了一段时间BGM包，觉得写个教程也是很不错的。偷懒是第一生产力，之前都是拿CMD敲命令，然后去编辑资产文件，终于在某一天，受不了了怒搓代码完成自动化......","主要功能/Main function：","调用ffmpeg对目录下所有的mp3与flac文件进行ogg转换","自动写入群星BGM的资产文件","配置后，执行程序即可完成一键添加，无需额外操作","正经的教程部分","1、前期准备-依赖软件安装","为了折腾群星的BGM，请事先准备好以下的软件：","①FFmpeg： 简介：FFmpeg全称为Fast Forward Moving Picture Experts Group，于2000年诞生，是一款免费，开源的音视频编解码工具及开发套件。 下载地址：https://github.com/BtbN/FFmpeg-Builds/releases","简要步骤：","进入下载页面，Windows选择ffmpeg-master-latest-win64-gpl.zip","FFmpeg_Download","将压缩包解压到本地路径（啥？解压是什么，我也不知道呢哈哈哈），记住这个路径，路径下应该有ffmpeg.exe","图片","好了，现在无敌的FFmpeg已经准备就绪了","②Python3：（不需要配置Python3了，编译后的PY不需要运行环境）","2、MOD初始化","找到群星的MOD文件夹，一般是C:\\Users\\\\Documents\\Paradox Interactive\\Stellaris\\mod，将本MOD模板解压到此路径下，包含MySoundTrack文件夹以及ugc_mysoundtrack.mod文件","使用任意文本编辑器打开ugc_mysoundtrack.mod文件，将里面的path和picture路径中的替换成你自己电脑中的实际用户名。 图片","不知道是啥的话，点开资源管理器的地址栏，你就知道了，就是打了码的那里 图片","备注： picture路径不管怎么设定，启动器里面都显示不了缩略图，我也没再研究了，不影响使用","（5月6日更新 supported_version全匹配！！！） supported_version用于告诉启动器当前MOD支持的版本，但是，蠢驴很NB，他们竟然认为3.\\*.\\* != 3.12.5，好好好，这么处理通配符是吧。所以不要管启动器瞎说该MOD仅在另一版本中可用，就一个BGM根本就不挑版本啊！ 25年5月6日，在群星更新4.0大版本之际，全通配之术，发动！","修改完ugc_mysoundtrack.mod后，MOD应该可以在启动器中被识别到了。 图片","3、一键程序初始化","进入MySoundTrack\\music文件夹中，使用任意文本编辑器打开AudioTrans.ini文件，将第一行，d:/Tools/ffmpeg/bin/ffmpeg.exe替换成你电脑中实际的路径，就是之前解压FFmpeg的路径。务必确保ini文件中填入正确的路径！ 图片","好了，该配置的都配置完了","4、执行一键程序","首先，将要添加到MOD中的音乐下载下来，目前程序支持对mp3与flac的处理，足够了，然后把它们扔到MySoundTrack\\music路径下 图片","根据电脑性能和要处理的数量，大概一首也就十几秒，可以先去喝个咖啡...... 显示Process Successful!后，即可关掉此程序，转换已完成。程序会在转换完成后自己去删除源文件，所以你要是还想在其他地方听的话，做好备份 图片","之后，你就可以在游戏内部播放器里面找到它们了~ 图片","5、开爽吧","豆浆白倒！！！"]
descriptionSourceUrl: "https://mod.3dmgame.com/mod/211482"
images: {"screenshots":["../../assets/mods/mod-stellaris-211482/shot-1.webp","../../assets/mods/mod-stellaris-211482/shot-2.webp","../../assets/mods/mod-stellaris-211482/shot-3.webp"],"screenshotAlts":["群星模组《群星自用BGM包模板，支持一键添加BGM，附Python一键执行程序》截图 1","群星模组《群星自用BGM包模板，支持一键添加BGM，附Python一键执行程序》截图 2","群星模组《群星自用BGM包模板，支持一键添加BGM，附Python一键执行程序》截图 3"]}
---
