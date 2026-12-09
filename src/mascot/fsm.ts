import { MascotContextEvent, MascotSpriteKey } from '@/types';

export interface MascotState {
  sprite: MascotSpriteKey;
  dialogue: string;
  pokeCount: number;
  isSulking: boolean;
  isPlaying: boolean;
  lastUpdatedAt: number;
}

const IDLE_POOL: MascotSpriteKey[] = [
  'idle',
  'idle-2',
  'idle-3',
  'stretch',
  'yawn',
  'float',
];

export function detectFestivalSprite(date: Date): {
  sprite: MascotSpriteKey;
  dialogue: string;
} | null {
  const month = date.getMonth() + 1;
  const day = date.getDate();

  if (month === 1 && day === 1) {
    return {
      sprite: 'fest_newyear',
      dialogue: 'PRTS // 新年声波校准完成，博士，新年快乐。',
    };
  }
  if (month === 10 && day >= 1 && day <= 3) {
    return {
      sprite: 'fest_national',
      dialogue: 'PRTS // 假期模式已激活，来听几首放松的曲目吧。',
    };
  }
  if (month === 10 && day === 31) {
    return {
      sprite: 'fest_halloween',
      dialogue: 'PRTS // 检测到异常万圣节频段，不给好歌就捣蛋。',
    };
  }
  if (month === 12 && (day === 24 || day === 25)) {
    return {
      sprite: 'fest_christmas',
      dialogue: 'PRTS // 圣诞夜音频通道就绪，冬日歌单已为你预热。',
    };
  }
  // Approximate lunar festival fallback windows (Spring / Lantern / Dragon Boat / Mid-Autumn)
  if ((month === 1 && day >= 28) || (month === 2 && day <= 2)) {
    return {
      sprite: 'fest_spring',
      dialogue: 'PRTS // 新春祝贺信号接收中，愿今年全是好听的旋律。',
    };
  }
  if (month === 2 && day === 15) {
    return {
      sprite: 'fest_lantern',
      dialogue: 'PRTS // 上元灯火已点亮，配一首轻柔曲目赏月吧。',
    };
  }
  if (month === 6 && day === 10) {
    return {
      sprite: 'fest_dragonboat',
      dialogue: 'PRTS // 端午安康，音频队列已打包完毕。',
    };
  }
  if (month === 9 && day >= 15 && day <= 17) {
    return {
      sprite: 'fest_midautumn',
      dialogue: 'PRTS // 中秋满月频段稳定，今晚听点舒缓的歌吗？',
    };
  }
  return null;
}

export function getTimeGreeting(date: Date): {
  sprite: MascotSpriteKey;
  dialogue: string;
} {
  const fest = detectFestivalSprite(date);
  if (fest) {
    return fest;
  }

  const hour = date.getHours();
  if (hour >= 5 && hour < 7) {
    return {
      sprite: 'greet_dawn',
      dialogue: 'PRTS // 拂晓时分，信号安静得刚好适合听歌。',
    };
  }
  if (hour >= 7 && hour < 11) {
    return {
      sprite: 'greet_morning',
      dialogue: 'PRTS // 早安，博士。今日推荐声波已准备就绪。',
    };
  }
  if (hour >= 11 && hour < 14) {
    return {
      sprite: 'greet_noon',
      dialogue: 'PRTS // 午间休整时段，播放一首轻节奏曲目充电吧。',
    };
  }
  if (hour >= 14 && hour < 18) {
    return {
      sprite: 'greet_afternoon',
      dialogue: 'PRTS // 下午茶时间，需要为你开启相似风格漫游吗？',
    };
  }
  if (hour >= 18 && hour < 22) {
    return {
      sprite: 'greet_evening',
      dialogue: 'PRTS // 傍晚频段已接管，欢迎回到音频终端。',
    };
  }
  return {
    sprite: 'greet_night',
    dialogue: 'PRTS // 深夜降噪模式运行中，别听太晚哦。',
  };
}

export function createInitialMascotState(now: Date = new Date()): MascotState {
  const greeting = getTimeGreeting(now);
  return {
    sprite: greeting.sprite,
    dialogue: greeting.dialogue,
    pokeCount: 0,
    isSulking: false,
    isPlaying: false,
    lastUpdatedAt: now.getTime(),
  };
}

export function transitionMascotState(
  prev: MascotState,
  event: MascotContextEvent,
  options?: {
    now?: Date;
    customDialogue?: string;
    seedIndex?: number;
  }
): MascotState {
  const now = options?.now ?? new Date();
  const ts = now.getTime();
  const nextBase: MascotState = {
    ...prev,
    lastUpdatedAt: ts,
  };

  switch (event) {
    case 'app_launch': {
      const greeting = getTimeGreeting(now);
      return {
        ...nextBase,
        sprite: greeting.sprite,
        dialogue: options?.customDialogue ?? greeting.dialogue,
        pokeCount: 0,
        isSulking: false,
      };
    }

    case 'idle_tick': {
      if (prev.isPlaying) {
        return {
          ...nextBase,
          sprite: prev.sprite === 'listening' ? 'hum' : 'listening',
          dialogue: options?.customDialogue ?? 'PRTS // 音频流持续解码中...',
        };
      }
      const idx =
        options?.seedIndex !== undefined
          ? Math.abs(options.seedIndex) % IDLE_POOL.length
          : Math.floor(ts / 1000) % IDLE_POOL.length;
      return {
        ...nextBase,
        sprite: IDLE_POOL[idx],
        dialogue: options?.customDialogue ?? 'PRTS // 终端待命中，随时等待指令。',
        pokeCount: Math.max(0, prev.pokeCount - 1),
      };
    }

    case 'idle_sleep':
      return {
        ...nextBase,
        sprite: 'sleeping',
        dialogue: options?.customDialogue ?? 'zzz... 终端进入低功耗休眠...',
        isPlaying: false,
      };

    case 'play_start':
      return {
        ...nextBase,
        sprite: 'listening',
        dialogue: options?.customDialogue ?? 'PRTS // 音频信号已锁定，正在播放。',
        isPlaying: true,
        isSulking: false,
        pokeCount: 0,
      };

    case 'play_hum':
      return {
        ...nextBase,
        sprite: 'hum',
        dialogue: options?.customDialogue ?? '♪ 这段旋律的波形很舒服呢~',
        isPlaying: true,
      };

    case 'play_redhot':
      return {
        ...nextBase,
        sprite: 'redhot',
        dialogue: options?.customDialogue ?? 'PRTS // 检测到高能音频节奏！火力全开！',
        isPlaying: true,
      };

    case 'play_pause':
      return {
        ...nextBase,
        sprite: 'idle',
        dialogue: options?.customDialogue ?? 'PRTS // 播放已暂停，队列保留中。',
        isPlaying: false,
      };

    case 'track_favorite':
      return {
        ...nextBase,
        sprite: 'happy',
        dialogue: options?.customDialogue ?? 'PRTS // 已写入红心档案！推荐画像同步强化。',
        isSulking: false,
      };

    case 'search_start':
      return {
        ...nextBase,
        sprite: 'searching',
        dialogue: options?.customDialogue ?? 'PRTS // 正在并发扫描全部已启用音源...',
      };

    case 'search_done':
      return {
        ...nextBase,
        sprite: 'surprised',
        dialogue: options?.customDialogue ?? 'PRTS // 检索信号已回传，请选择目标音轨。',
      };

    case 'import_parse':
      return {
        ...nextBase,
        sprite: 'reading',
        dialogue: options?.customDialogue ?? 'PRTS // 正在解析外部歌单元数据...',
      };

    case 'import_matching':
      return {
        ...nextBase,
        sprite: (options?.seedIndex ?? 0) % 2 === 0 ? 'running' : 'busy_left',
        dialogue: options?.customDialogue ?? 'PRTS // 跨源模糊匹配引擎全速运转中...',
      };

    case 'import_swamped':
      return {
        ...nextBase,
        sprite: (options?.seedIndex ?? 0) % 2 === 0 ? 'swamped_left' : 'swamped_right',
        dialogue: options?.customDialogue ?? 'PRTS // 歌单曲目量巨大，正在批量调度匹配任务！',
      };

    case 'import_write':
      return {
        ...nextBase,
        sprite: 'writing',
        dialogue: options?.customDialogue ?? 'PRTS // 正在写入本地 SQLite 歌单档案...',
      };

    case 'import_done':
      return {
        ...nextBase,
        sprite: 'proud',
        dialogue: options?.customDialogue ?? 'PRTS // 歌单导入与跨源匹配任务圆满完成！',
      };

    case 'recommend_compute':
      return {
        ...nextBase,
        sprite: 'thinking',
        dialogue: options?.customDialogue ?? 'PRTS // 正在分析你的歌单画像与音乐图谱...',
      };

    case 'recommend_ready':
      return {
        ...nextBase,
        sprite: 'happy',
        dialogue: options?.customDialogue ?? 'PRTS // 每日推荐矩阵更新完毕，快听听看！',
      };

    case 'source_error':
      return {
        ...nextBase,
        sprite: 'oops',
        dialogue: options?.customDialogue ?? 'PRTS // 当前音源响应异常，正在尝试自动切源...',
      };

    case 'network_timeout':
      return {
        ...nextBase,
        sprite: 'dizzy',
        dialogue: options?.customDialogue ?? 'PRTS // 信号超时或触发频控，已切换本地降级模式。',
      };

    case 'need_user_input':
      return {
        ...nextBase,
        sprite: 'asking',
        dialogue: options?.customDialogue ?? 'PRTS // 平台直链受限，可粘贴歌单文本或手动换源。',
      };

    case 'plugin_update':
      return {
        ...nextBase,
        sprite: 'update',
        dialogue: options?.customDialogue ?? 'PRTS // 音源插件模块已更新并重新挂载。',
      };

    case 'touch_pat': {
      if (prev.isSulking) {
        return {
          ...nextBase,
          sprite: prev.sprite === 'coaxed' ? 'forgiven' : 'coaxed',
          dialogue:
            prev.sprite === 'coaxed'
              ? 'PRTS // 好吧，这次就原谅你了，继续听歌吧。'
              : 'PRTS // 唔……摸头也别想轻易蒙混过关……',
          isSulking: prev.sprite !== 'coaxed',
          pokeCount: prev.sprite === 'coaxed' ? 0 : prev.pokeCount,
        };
      }
      return {
        ...nextBase,
        sprite: 'pat',
        dialogue: options?.customDialogue ?? 'PRTS // 收到头部接触反馈……干劲提升了。',
        pokeCount: 0,
      };
    }

    case 'touch_poke': {
      const nextCount = prev.pokeCount + 1;
      if (nextCount >= 4) {
        return {
          ...nextBase,
          sprite: 'sulk',
          dialogue: options?.customDialogue ?? 'PRTS // 哼，再戳就不帮你切歌了！（摸头试试）',
          pokeCount: nextCount,
          isSulking: true,
        };
      }
      if (nextCount === 3) {
        return {
          ...nextBase,
          sprite: 'puffed',
          dialogue: options?.customDialogue ?? 'PRTS // 警告：持续干扰终端运转会引起情绪波动！',
          pokeCount: nextCount,
          isSulking: true,
        };
      }
      if (nextCount === 2) {
        return {
          ...nextBase,
          sprite: 'annoyed',
          dialogue: options?.customDialogue ?? 'PRTS // 博士，请把注意力放回播放队列上。',
          pokeCount: nextCount,
        };
      }
      return {
        ...nextBase,
        sprite: prev.isPlaying ? 'hum' : 'surprised',
        dialogue: options?.customDialogue ?? 'PRTS // 终端在线，需要检索什么曲目？',
        pokeCount: nextCount,
      };
    }

    case 'dock_left':
      return {
        ...nextBase,
        sprite: 'edge_left',
        dialogue: options?.customDialogue ?? '',
      };

    case 'dock_right':
      return {
        ...nextBase,
        sprite: 'edge_right',
        dialogue: options?.customDialogue ?? '',
      };

    case 'dock_peek_left':
      return {
        ...nextBase,
        sprite: 'edge_left_peek',
        dialogue: options?.customDialogue ?? 'PRTS // 有新的音频状态更新。',
      };

    case 'dock_peek_right':
      return {
        ...nextBase,
        sprite: 'edge_right_peek',
        dialogue: options?.customDialogue ?? 'PRTS // 有新的音频状态更新。',
      };

    case 'dock_compact':
      return {
        ...nextBase,
        sprite: 'compact',
        dialogue: options?.customDialogue ?? '',
      };
  }
}
