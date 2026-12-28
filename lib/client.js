/* 群星小挂件：问群星“各位成员还剩多少”，只把结果归成四种状态告诉挂件，让她们说对应的台词。
 * 余额和密钥都由群星自己的“协作”功能管，这里看不到密钥，也不把数字显示出来。查询不调用模型。 */
window.__ModuleLoader__.load({ id: 'st3llari-star-widget', factory: () => {
  const ROLES = [['star_claude', /claude|克劳德/i], ['star_gpt', /gpt|codex|openai/i], ['star_gemini', /gemini|双子|谷歌/i], ['star_deepseek', /deepseek|深度求索/i], ['star_kimi', /kimi|moonshot|月之暗面/i], ['star_qwen', /qwen|千问|通义/i], ['star_glm', /glm|智谱|zhipu/i]]
  const LOOK = 60000, ASK = 30 * 60000

  /** out 用完，low 快没了，ok 充足，off 没登录或密钥不对，null 不知道 */
  function moodOf({ state, cause, allowances, balance }) {
    if (state === 'auth' || state === 'missing') return 'off'
    if (state === 'resting' && cause === 'quota') return 'out'
    const moods = allowances.map(({ left }) => left <= 0 ? 'out' : left < 0.3 ? 'low' : 'ok')
    // 有几种货币时，只要有一种够用就算够用；人民币低于 10 元、美元低于 1.5 就算快没了
    if (balance?.length) { const each = balance.map(({ currency, amount }) => amount <= 0 ? 'out' : amount < (currency === 'CNY' ? 10 : 1.5) ? 'low' : 'ok'); moods.push(['ok', 'low', 'out'].find(mood => each.includes(mood))) }
    return ['out', 'low', 'ok'].find(mood => moods.includes(mood)) ?? null
  }

  return {
    inject: [],
    apply(ctx) {
      // 放上角色；停用、卸载时收走
      ctx.effect(() => {
        const script = document.createElement('script'); script.src = '/dsh-whale/widget.js'; document.head.append(script)
        return () => { script.remove(); window.__starWidgetStop?.(); delete window.StarCharacters }
      }, 'star-widget: character')
      ctx.inject(['remote', 'remote:collab'], scope => moods(scope))
    },
  }

  function moods(ctx) {
      let asked = 0, stopped = false
      const read = async (fresh) => {
        try {
          if (fresh) asked = Date.now()
          const [states, lineup] = await Promise.all([fresh ? ctx.remote.collab.refreshMembers() : ctx.remote.collab.memberStates(), ctx.remote.collab.lineups()])
          if (stopped || !states.ok || !lineup.ok) return
          const labels = Object.fromEntries(lineup.value.members.map(({ id, label }) => [id, label])), moods = {}, seen = []
          for (const member of states.value) {
            const label = labels[member.id] ?? member.id, role = ROLES.find(([, name]) => name.test(member.id)) ?? ROLES.find(([, name]) => name.test(label)), mood = moodOf(member)
            if (mood !== null) seen.push({ mood, name: label })
            if (role !== undefined && mood !== null) moods[role[0]] = { mood }
          }
          // 星枢娘替大家报信：有人用完先说用完的，再说快没了的
          for (const mood of ['out', 'low', 'off', 'ok']) { const names = seen.filter(one => one.mood === mood).map(({ name }) => name); if (names.length > 0) { moods.default = { mood, names }; break } }
          window.StarMoods = moods
        } catch { /* 读不到就当不知道，照常说平时的话 */ }
      }
      ctx.effect(() => {
        read(false)
        const first = setTimeout(() => read(true), 10000), timer = setInterval(() => { if (!document.hidden) read(Date.now() - asked >= ASK) }, LOOK)
        return () => { stopped = true; clearTimeout(first); clearInterval(timer); delete window.StarMoods }
      }, 'star-widget: moods')
  }
} })
