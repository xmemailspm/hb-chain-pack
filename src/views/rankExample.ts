/** 20 组公开素材与 15 个后缀组合成 300 个带标记的展示资料，不绑定真实用户。 */
const prefixes = '星河 云端 月光 晨雾 薄荷 橘子 蓝莓 海盐 落日 青柠 极光 南风 松林 冰川 夏夜 桃花 琥珀 可可 晴空 雪山'.split(' ')
const suffixes = '小熊 白兔 狐狸 小鹿 企鹅 鲸鱼 海豹 浣熊 水獭 龙猫 羊驼 松鼠 柴犬 熊猫 小虎'.split(' ')
const photos = [65,129,177,203,338,342,433,453,660,883,27,37,40,57,77,82,101,102]
const avatars = photos.map(id => 'https://picsum.photos/id/' + id + '/96/96')
  .concat(['1f98a', '1f43c'].map(code => 'https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/72x72/' + code + '.png'))

/** 不放回抽取三个素材，保证同屏头像和昵称均不重复。 */
export function sampleProfiles() {
  const pool = avatars.map((avatar, index) => ({ avatar, prefix: prefixes[index] }))
  return Array.from({ length: 3 }, () => {
    const [item] = pool.splice(Math.floor(Math.random() * pool.length), 1)
    return { name: '测试·' + item.prefix + suffixes[Math.floor(Math.random() * suffixes.length)], avatar: item.avatar }
  })
}

/** 仅拆分固定示例总数（分或次），整数余数按名次分配，避免小数累加偏差。 */
export function splitExample(total: number) {
  return [0, 1, 2].map(index => Math.floor((total + 2 - index) / 3))
}
