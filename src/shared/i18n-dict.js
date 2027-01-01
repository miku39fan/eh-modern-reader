// 界面静态汉化词表 + 内置高频标签词典（离线立即可用，支持与 EhTagTranslation 完整词库合并）

export const UI_TEXT_MAP = {
  // 顶部导航
  'Front Page': '首页',
  'Watched': '关注',
  'Popular': '热门',
  'Torrents': '种子',
  'Favorites': '收藏夹',
  'Settings': '原站设置',
  'My Uploads': '我的上传',
  'My Galleries': '我的画廊',
  'Toplists': '排行榜',
  'Bounties': '悬赏',
  'News': '公告',
  'Forums': '论坛',
  'Wiki': '维基',
  'Home': '个人主页',

  // 分类名称
  'Doujinshi': '同人志',
  'Manga': '漫画',
  'Artist CG': '画师CG',
  'Game CG': '游戏CG',
  'Western': '西方',
  'Non-H': '非H',
  'Image Set': '图集',
  'Cosplay': 'Cosplay',
  'Asian Porn': '亚洲',
  'Misc': '杂项',

  // 搜索与筛选
  'Search': '搜索',
  'Clear': '清空',
  'Apply Filter': '应用筛选',
  'Clear Filter': '清除筛选',
  'Show Advanced Options': '显示高级选项',
  'Hide Advanced Options': '隐藏高级选项',
  'Show File Search': '显示以图搜图',
  'Hide File Search': '隐藏以图搜图',
  'Search Keywords': '输入搜索关键词或中文标签...',
  'Minimal': '极简',
  'Minimal+': '极简+',
  'Compact': '紧凑',
  'Extended': '扩展',
  'Thumbnail': '缩略图',

  // 画廊详情页元数据
  'Posted:': '发布时间:',
  'Parent:': '父画廊:',
  'Visible:': '可见性:',
  'Language:': '语言:',
  'File Size:': '文件大小:',
  'Length:': '总页数:',
  'Favorited:': '收藏次数:',
  'Rating:': '评分:',
  'Average:': '平均分:',
  'Yes': '是',
  'No': '否',
  'None': '无',
  'Add to Favorites': '加入收藏',
  'Manage Favorites': '管理收藏',
  'Report Gallery': '举报画廊',
  'Archive Download': '归档下载',
  'Torrent Download': '种子下载',
  'Petition to Expunge': '申请删除',
  'Petition to Rename': '申请重命名',
  'Show Gallery Stats': '画廊统计',
  'Multi-Page Viewer': '官方多页阅读器',
  'Post New Comment': '发表评论',
  'Vote+': '赞成',
  'Vote-': '反对',

  // 列表表头
  'Published': '发布时间',
  'Title': '标题',
  'Uploader': '上传者'
};

export const NAMESPACE_MAP = {
  reclass: '重分类',
  language: '语言',
  parody: '原作',
  character: '角色',
  group: '社团',
  artist: '画师',
  cosplayer: 'Coser',
  male: '男性',
  female: '女性',
  mixed: '混合',
  other: '其他',
  temp: '临时',
  misc: '杂项'
};

// 内置高频常用标签（未联网同步完整词库前也能直接汉化与中文搜索）
export const BUILTIN_TAGS = {
  language: {
    chinese: ['中文', '中文语言作品或汉化版'],
    translated: ['翻译版', '经由翻译的非原语言版本'],
    japanese: ['日语', '日语原版'],
    english: ['英语', '英语语言或英化版'],
    korean: ['韩语', '韩语语言'],
    textless: ['无字', '无对白文本'],
    speechless: ['无对白', '无对话框'],
    rewrite: ['改图/重嵌', '重新改写对白的版本']
  },
  other: {
    'full color': ['全彩', '全篇彩色绘制'],
    uncensored: ['无修正', '画面未经打码修正'],
    mosaic: ['马赛克', '含马赛克修正'],
    'mosaic censorship': ['马赛克修正', '采用马赛克遮挡'],
    'decensored': ['去码', '经由后期技术去码'],
    'multi-work series': ['多作合集', '包含多个短篇的合集'],
    'story arc': ['连续剧情', '长篇连续故事'],
    anthology: ['合志/选集', '多位作者联合创作'],
    artbook: ['画集', '插画或设定集'],
    digital: ['电子版', '数字发售版本'],
    'webtoon': ['条漫', '竖屏长条漫画'],
    'tankoubon': ['单行本', '商业出版单行本'],
    'rough translation': ['机翻/粗翻', '翻译质量较粗糙'],
    'incomplete': ['未完/残缺', '画廊内容不完整'],
    'ai generated': ['AI生成', '使用人工智能生成的图像'],
    'sample': ['试阅/预览', '仅包含部分试阅页'],
    '3d': ['3D渲染', '三维建模渲染作品'],
    'cg set': ['CG图包', '成套CG插画']
  },
  parody: {
    original: ['原创', '非二次创作的原创作品'],
    'touhou project': ['东方Project', '上海爱丽丝幻乐团系列'],
    'fate grand order': ['Fate/Grand Order', 'FGO'],
    'blue archive': ['蔚蓝档案', 'Blue Archive'],
    'genshin impact': ['原神', '米哈游开放世界RPG'],
    'honkai star rail': ['崩坏：星穹铁道', '米哈游回合制RPG'],
    'azur lane': ['碧蓝航线', '舰船拟人手游'],
    'arknights': ['明日方舟', '塔防策略手游'],
    'kantai collection': ['舰队Collection', '舰C'],
    'hololive': ['Hololive', '虚拟主播团体'],
    'pokemon': ['宝可梦', '精灵宝可梦系列'],
    'idolmaster': ['偶像大师', 'THE iDOLM@STER'],
    'love live': ['Love Live!', '学园偶像企划'],
    'bocchi the rock': ['孤独摇滚！', '芳文社漫画动画'],
    'chainsaw man': ['电锯人', '藤本树作品'],
    'spy x family': ['间谍过家家', '远藤达哉作品'],
    'neon genesis evangelion': ['新世纪福音战士', 'EVA']
  },
  female: {
    'sole female': ['单女主', '仅有一名女性主要角色'],
    'schoolgirl uniform': ['女学生制服', '水手服或西式校服'],
    'stockings': ['长筒袜', '过膝袜/丝袜'],
    'pantyhose': ['连裤袜', '黑丝/连裤袜'],
    'glasses': ['眼镜', '佩戴眼镜'],
    'twintails': ['双马尾', '双马尾发型'],
    'ponytail': ['马尾辫', '马尾发型'],
    'maid': ['女仆装', '女仆服饰'],
    'kimono': ['和服', '传统日式和服'],
    'swimsuit': ['泳装', '泳衣造型'],
    'bikini': ['比基尼', '分体式泳装'],
    'bunny girl': ['兔女郎', '兔耳与兔女郎服饰'],
    'catgirl': ['猫娘', '猫耳特征'],
    'fox girl': ['狐娘', '狐耳与狐尾'],
    'elf': ['精灵', '尖耳精灵族'],
    'kemonomimi': ['兽耳', '动物耳朵特征'],
    'wings': ['翅膀', '天使/恶魔等羽翼'],
    'halo': ['光环', '头顶光环特征'],
    'big breasts': ['巨乳', '丰满体型'],
    'small breasts': ['贫乳', '纤细体型'],
    'yuri': ['百合', '女性之间恋爱情感']
  },
  male: {
    'sole male': ['单男主', '仅有一名男性主要角色'],
    'glasses': ['眼镜', '佩戴眼镜'],
    'schoolboy uniform': ['男学生制服', '学生校服'],
    'tall man': ['高大男性', '身材高大']
  },
  mixed: {
    'vanilla': ['纯爱', '温馨甜蜜恋爱向'],
    'comedy': ['喜剧', '轻松搞笑风格'],
    'romance': ['恋爱', '浪漫感情线'],
    'slice of life': ['日常', '轻松日常生活'],
    'fantasy': ['奇幻', '魔法与幻想世界'],
    'sci-fi': ['科幻', '未来科技题材'],
    'horror': ['恐怖', '惊悚悬疑氛围']
  }
};

export const EHTAG_DB_KEY = 'ehmr_ehtag_db';
export const EHTAG_META_KEY = 'ehmr_ehtag_meta';
